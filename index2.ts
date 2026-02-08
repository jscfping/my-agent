



import express, { Request, Response } from "express";
import OpenAI from "openai";
import "dotenv/config";
import { readdir, readFile, writeFile, mkdir, access } from "fs/promises";
import { join } from "path";
import archiver from "archiver";


const PROJS_DIR = ".projs";


const requiredEnvVars = {
    AI_BASE_URL: process.env.AI_BASE_URL as string,
    AI_API_KEY: process.env.AI_API_KEY as string,
    AI_MODEL: process.env.AI_MODEL as string,
    PORT: process.env.PORT as string,
    HOST: process.env.HOST as string
};

const missingVars = Object.entries(requiredEnvVars)
    .filter(([_, value]) => !value)
    .map(([key]) => key);

if (missingVars.length > 0) {
    console.error("Error: Required environment variables are missing:");
    missingVars.forEach(varName => console.error(`  - ${varName}`));
    console.error("Please create .env file and set all required variables");
    process.exit(1);
}


const {
    AI_BASE_URL,
    AI_API_KEY,
    AI_MODEL,
    HOST
} = requiredEnvVars;

const PORT = parseInt(requiredEnvVars.PORT);



enum MsgRole {
    user = "user",
    assistant = "assistant",
    system = "system"
}


class OpenAIFunc {
    name: string;
    description: string;
    parameters: any;
    _executor: (args: any) => Promise<any>;

    constructor(name: string, description: string, parameters: any, executor: (args: any) => Promise<any>) {
        this.name = name;
        this.description = description;
        this.parameters = parameters;
        this._executor = executor;
    }

    async executeAsync(args: any): Promise<any> {
        return await this._executor(args);
    }

    toOpenAIFormat(): any {
        return {
            name: this.name,
            description: this.description,
            parameters: this.parameters
        };
    }
}


class FuncToCall {
    funcName: string;
    argObj: any;
    constructor(funcName: string, argObj: any = {}) {
        this.funcName = funcName;
        this.argObj = argObj;
    }
}

class Msg {
    role: MsgRole;
    content: string;
    funcs: FuncToCall[] = [];

    constructor(role: MsgRole, content: string, funcs: FuncToCall[] = []) {
        this.role = role;
        this.content = content;
        this.funcs = funcs;
    }
}

interface IFileDesc {
    fileUrl: string;
    fileDesc: string;
}

class AFile implements IFileDesc {
    fileUrl: string;
    fileDesc: string;
    fileContent: string;

    constructor(fileUrl: string, fileDesc: string, fileContent: string) {
        this.fileUrl = fileUrl;
        this.fileDesc = fileDesc;
        this.fileContent = fileContent;
    }

    display(): string {
        return `
File: ${this.fileUrl}
Content:
${this.fileContent}`;
    }
}


class App {
    _funcs: OpenAIFunc[];
    _funcsOpenAI: any[];
    _client: OpenAI;
    _model: string;

    constructor() {
        this._client = new OpenAI({
            baseURL: AI_BASE_URL,
            apiKey: AI_API_KEY
        });
        this._model = AI_MODEL;
        this._funcs = [
            new OpenAIFunc("getAllFilesAsync", "Read all files and their summaries in the project", {
                type: "object",
                properties: {
                    projName: { type: "string", description: "Project name" }
                },
                required: ["projName"]
            }, async (args: any) => {
                return await this.getAllFilesAsync(args.projName);
            }),
            new OpenAIFunc("_readFileAsync", "Read file content in the project", {
                type: "object",
                properties: {
                    projName: { type: "string", description: "Project name" },
                    fileUrl: { type: "string", description: "File path" }
                },
                required: ["projName", "fileUrl"]
            }, async (args: any) => {
                return await this._readFileAsync(args.projName, args.fileUrl);
            }),
            new OpenAIFunc("_upsertFileAsync", "Upsert a file", {
                type: "object",
                properties: {
                    projName: { type: "string", description: "Project name" },
                    fileUrl: { type: "string", description: "File path" },
                    fileDesc: { type: "string", description: "File summary" },
                    fileContent: { type: "string", description: "File content" }
                },
                required: ["projName", "fileUrl", "fileDesc", "fileContent"]
            }, async (args: any) => {
                return await this._upsertFileAsync(args.projName, args.fileUrl, args.fileDesc, args.fileContent);
            }),
            new OpenAIFunc("_deleteFileAsync", "Delete a file", {
                type: "object",
                properties: {
                    projName: { type: "string", description: "Project name" },
                    fileUrl: { type: "string", description: "File path" }
                },
                required: ["projName", "fileUrl"]
            }, async (args: any) => {
                return await this._deleteFileAsync(args.projName, args.fileUrl);
            })
        ];

        this._funcsOpenAI = this._funcs.map(f => ({
            type: "function" as const,
            function: f.toOpenAIFormat()
        }));
    }


    async getProjectsAsync(): Promise<string[]> {
        if (!await this._existsAsync(PROJS_DIR)) return [];
        const entries = await readdir(PROJS_DIR, { withFileTypes: true });
        return entries.filter(e => e.isDirectory()).map(e => e.name);
    }

    async createProjectAsync(projName: string): Promise<void> {
        if (!this._isProjectValid(projName)) {
            throw new Error("Invalid project name");
        }
        const dir = this._projDir(projName);
        if (await this._existsAsync(dir)) {
            throw new Error("Project already exists");
        }
        await this._ensureDirAsync(dir);
        await this._ensureDirAsync(this._chatsDir(projName));
        await this._writeFileJsonAsync(projName, {});
    }

    async getAllFilesAsync(projName: string): Promise<IFileDesc[]> {
        const files = await this._readFileJsonAsync(projName);
        return Object.values(files).map(f => ({ fileUrl: f.fileUrl, fileDesc: f.fileDesc }));
    }

    async getAllFilesZipAsync(projName: string): Promise<any> {
        const files = await this._readFileJsonAsync(projName);

        const archive = archiver("zip", { zlib: { level: 9 } });

        for (const file of Object.values(files)) {
            archive.append(file.fileContent, { name: file.fileUrl });
        }

        return archive;
    }

    async getChatsAsync(projName: string): Promise<number[]> {
        const dir = this._chatsDir(projName);
        if (!await this._existsAsync(dir)) return [];
        const entries = await readdir(dir);
        return entries
            .filter(e => e.endsWith(".json"))
            .map(e => parseInt(e.replace(".json", "")))
            .filter(n => !isNaN(n))
            .sort((a, b) => b - a);
    }

    async getChatAsync(projName: string, chatId: number): Promise<Msg[]> {
        const filePath = join(this._chatsDir(projName), `${chatId}.json`);
        const content = await readFile(filePath, "utf-8");
        return JSON.parse(content);
    }

    async chatAsync(projName: string, msgs: Msg[]): Promise<Msg[]> {
        const response = await this._client.chat.completions.create({
            model: this._model,
            messages: [
                {
                    role: MsgRole.system, content: `
已知projName為：${projName}
` },
                ...msgs.map(m => ({ role: m.role, content: m.content }))
            ],
            tools: this._funcsOpenAI,
            tool_choice: "auto"
        });

        const choice = response.choices[0].message;
        const result = [] as Msg[];

        if (choice.content) {
            result.push(new Msg(MsgRole.assistant, choice.content || ""));
        }

        if (choice.tool_calls && choice.tool_calls.length > 0) {
            const executedFuncs: FuncToCall[] = [];
            const resultParts: string[] = [];

            for (const call of choice.tool_calls as any[]) {
                const funcName = call.function.name;
                executedFuncs.push(new FuncToCall(funcName, call.function.arguments));

                const argObj = JSON.parse(call.function.arguments);
                const func = this._funcs.find(f => f.name === funcName);

                if (!func) {
                    resultParts.push(`[${funcName}] Error: function not found`);
                    continue;
                }

                try {
                    const executeResult = await func.executeAsync(argObj);
                    resultParts.push(`[${funcName}] Result:\n${JSON.stringify(executeResult, null, 2)}`);
                } catch (err: any) {
                    console.error(`Tool ${funcName} failed:`, err);
                    resultParts.push(`[${funcName}] Error: ${err.message}`);
                }
            }

            result.push(new Msg(MsgRole.system, resultParts.join("\n\n"), executedFuncs));
        }

        const chatId = new Date().getTime();
        const chatPath = join(this._chatsDir(projName), `${chatId}.json`);
        await this._ensureDirAsync(this._chatsDir(projName));
        const allMsgs = [...msgs, ...result];
        await writeFile(chatPath, JSON.stringify(allMsgs, null, 2), "utf-8");

        return result;
    }


    private _isProjectValid(projName: string): boolean {
        return /^[a-zA-Z]([a-zA-Z0-9_-]*[a-zA-Z0-9])?$/.test(projName);
    }

    private _projDir(projName: string): string {
        return join(PROJS_DIR, projName);
    }

    private _chatsDir(projName: string): string {
        return join(this._projDir(projName), "chats");
    }

    private _fileJsonPath(projName: string): string {
        return join(this._projDir(projName), "file.json");
    }

    private async _existsAsync(path: string): Promise<boolean> {
        try {
            await access(path);
            return true;
        } catch {
            return false;
        }
    }

    private async _ensureDirAsync(dir: string): Promise<void> {
        await mkdir(dir, { recursive: true });
    }

    private async _readFileJsonAsync(projName: string): Promise<Record<string, AFile>> {
        const path = this._fileJsonPath(projName);
        if (!await this._existsAsync(path)) return {};
        const content = await readFile(path, "utf-8");
        return JSON.parse(content);
    }

    private async _writeFileJsonAsync(projName: string, data: Record<string, AFile>): Promise<void> {
        await writeFile(this._fileJsonPath(projName), JSON.stringify(data, null, 2), "utf-8");
    }

    private async _readFileAsync(projName: string, fileUrl: string): Promise<string> {
        const files = await this._readFileJsonAsync(projName);
        const file = files[fileUrl];
        if (!file) return `File not found: ${fileUrl}`;
        const aFile = new AFile(file.fileUrl, file.fileDesc, file.fileContent);
        return aFile.display();
    }

    private async _upsertFileAsync(projName: string, fileUrl: string, fileDesc: string, fileContent: string): Promise<string> {
        const files = await this._readFileJsonAsync(projName);
        files[fileUrl] = new AFile(fileUrl, fileDesc, fileContent);
        await this._writeFileJsonAsync(projName, files);
        return `File upserted: ${fileUrl}`;
    }

    private async _deleteFileAsync(projName: string, fileUrl: string): Promise<string> {
        const files = await this._readFileJsonAsync(projName);
        if (!files[fileUrl]) return `File not found: ${fileUrl}`;
        delete files[fileUrl];
        await this._writeFileJsonAsync(projName, files);
        return `File deleted: ${fileUrl}`;
    }
}


// Express API

const app = new App();
const server = express();
server.use(express.json());
server.use(express.static("public"));

// CORS middleware
server.use((_req: Request, res: Response, next: any) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    next();
});

server.get("/projects", async (_req: Request, res: Response) => {
    try {
        res.json(await app.getProjectsAsync());
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

server.post("/projects", async (req: Request, res: Response) => {
    try {
        const { projName } = req.body;
        await app.createProjectAsync(projName);
        res.status(201).json({ projName });
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

server.get("/projects/:projName/files", async (req: Request, res: Response) => {
    try {
        const { projName } = req.params as { projName: string };
        res.json(await app.getAllFilesAsync(projName));
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

server.get("/projects/:projName/files/zip", async (req: Request, res: Response) => {
    try {
        const { projName } = req.params as { projName: string };
        const archive = await app.getAllFilesZipAsync(projName);

        const timestamp = Math.floor(Date.now() / 1000);
        const fileName = `${projName}_${timestamp}.zip`;

        res.setHeader("Content-Type", "application/zip");
        res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

        archive.pipe(res);
        await archive.finalize();
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

server.get("/projects/:projName/chats", async (req: Request, res: Response) => {
    try {
        const { projName } = req.params as { projName: string };
        res.json(await app.getChatsAsync(projName));
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

server.get("/projects/:projName/chats/:chatId", async (req: Request, res: Response) => {
    try {
        const { projName, chatId } = req.params as { projName: string; chatId: string };
        res.json(await app.getChatAsync(projName, parseInt(chatId)));
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

server.post("/projects/:projName/chats", async (req: Request, res: Response) => {
    try {
        const { projName } = req.params as { projName: string };
        const { msgs } = req.body;
        res.json(await app.chatAsync(projName, msgs));
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});


server.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
});






















