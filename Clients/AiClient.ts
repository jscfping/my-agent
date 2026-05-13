import fs from "fs/promises";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam, TextBlock } from "@anthropic-ai/sdk/resources/messages.js";
import type { Tool } from "@anthropic-ai/sdk/resources/messages.js";



const FILE_TOOL_DEFINITIONS: Tool[] = [
    {
        name: "read_file",
        description: "Read the contents of a file within the project",
        input_schema: {
            type: "object" as const,
            properties: { path: { type: "string", description: "Relative path to the file" } },
            required: ["path"],
        },
    },
    {
        name: "write_file",
        description: "Write content to a file within the project, creating it if it does not exist",
        input_schema: {
            type: "object" as const,
            properties: {
                path: { type: "string", description: "Relative path to the file" },
                content: { type: "string", description: "Content to write" },
            },
            required: ["path", "content"],
        },
    },
    {
        name: "grep",
        description: "Search for a regex pattern within a file",
        input_schema: {
            type: "object" as const,
            properties: {
                pattern: { type: "string", description: "Regex pattern to search" },
                path: { type: "string", description: "Relative path to the file" },
            },
            required: ["pattern", "path"],
        },
    },
    {
        name: "glob",
        description: "List files matching a glob pattern within the project",
        input_schema: {
            type: "object" as const,
            properties: { pattern: { type: "string", description: "Glob pattern, e.g. **/*.ts" } },
            required: ["pattern"],
        },
    },
];

class Tools {
    constructor(private allowedPath: string) { }

    async dispatchAsync(name: string, input: Record<string, unknown>): Promise<string> {
        switch (name) {
            case "read_file": return this.readFileAsync(input.path as string);
            case "write_file": return this.writeFileAsync(input.path as string, input.content as string);
            case "grep": return this.grepAsync(input.pattern as string, input.path as string);
            case "glob": return this.globAsync(input.pattern as string);
            default: throw new Error(`Unknown tool: ${name}`);
        }
    }

    private async readFileAsync(filePath: string): Promise<string> {
        this.validatePath(filePath);
        return fs.readFile(this.resolvePath(filePath), "utf-8");
    }

    private async writeFileAsync(filePath: string, content: string): Promise<string> {
        this.validatePath(filePath);
        const resolved = this.resolvePath(filePath);
        await fs.mkdir(path.dirname(resolved), { recursive: true });
        await fs.writeFile(resolved, content, "utf-8");
        return "";
    }

    private async grepAsync(pattern: string, filePath: string): Promise<string> {
        this.validatePath(filePath);
        const content = await fs.readFile(this.resolvePath(filePath), "utf-8");
        const regex = new RegExp(pattern, "gm");
        const matches = content.match(regex);
        return matches ? matches.join("\n") : "";
    }

    private async globAsync(pattern: string): Promise<string> {
        const files = await this.collectFilesAsync(this.allowedPath, pattern);
        return files.join("\n");
    }

    private async collectFilesAsync(dir: string, pattern: string): Promise<string[]> {
        const results: string[] = [];
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(dir, entry.name);
            const relativePath = path.relative(this.allowedPath, fullPath);
            if (entry.isDirectory()) {
                results.push(...await this.collectFilesAsync(fullPath, pattern));
            } else if (this.matchGlob(relativePath, pattern)) {
                results.push(relativePath);
            }
        }
        return results;
    }

    private matchGlob(filePath: string, pattern: string): boolean {
        const regex = pattern
            .replace(/[.+^${}()|[\]\\]/g, "\\$&")
            .replace(/\*\*/g, ".*")
            .replace(/\*/g, "[^/]*")
            .replace(/\?/g, "[^/]");
        return new RegExp(`^${regex}$`).test(filePath);
    }

    private resolvePath(filePath: string): string {
        return path.resolve(this.allowedPath, filePath);
    }

    private validatePath(filePath: string): void {
        const base = path.resolve(this.allowedPath);
        const resolved = path.resolve(this.allowedPath, filePath);
        if (resolved !== base && !resolved.startsWith(base + path.sep)) {
            throw new Error(`Path not allowed: ${filePath}`);
        }
    }
}

















const MAX_TOKENS = 8096;

const WEB_SERVER_TOOLS = [
    { type: "web_search_20250305", name: "web_search" },
    { type: "web_fetch_20250910", name: "web_fetch" },
];

const FILE_TOOL_NAMES = new Set(FILE_TOOL_DEFINITIONS.map((t) => t.name));

export class AiClient {
    private client: Anthropic;
    private model: string;
    private tools: Tools;

    constructor(agentPath: string, apiKey: string, baseUrl: string, model: string) {
        this.client = new Anthropic({ apiKey, baseURL: baseUrl });
        this.model = model;
        this.tools = new Tools(agentPath);
    }

    async runAgentAsync(messages: MessageParam[]): Promise<MessageParam[]> {

        const result: MessageParam[] = [];

        while (true) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const response = await (this.client.beta.messages as any).create({
                model: this.model,
                max_tokens: MAX_TOKENS,
                system: `
You are a helpful AI agent.
You can read and write files in the project,
search file contents with grep, list files with glob patterns,
and browse the web. Use these tools to
complete tasks accurately and efficiently.`,
                messages: messages,
                tools: [...FILE_TOOL_DEFINITIONS,
                    //  ...WEB_SERVER_TOOLS
                    ],
               // betas: ["web-search-2025-03-05"],
            });

            result.push({ role: "assistant", content: response.content });

            if (response.stop_reason === "end_turn") break;

            const fileToolUseBlocks = response.content.filter(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                (b: any) => b.type === "tool_use" && FILE_TOOL_NAMES.has(b.name)
            );

            if (fileToolUseBlocks.length === 0) break;

            const toolResults = await Promise.all(
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                fileToolUseBlocks.map(async (block: any) => ({
                    type: "tool_result" as const,
                    tool_use_id: block.id,
                    content: await this.tools.dispatchAsync(block.name, block.input),
                }))
            );

            result.push({ role: "user", content: toolResults });
        }

        return result;
    }

    async runAskAsync(messages: MessageParam[]): Promise<MessageParam> {
        const response = await this.client.messages.create({
            model: this.model,
            max_tokens: MAX_TOKENS,
            messages: messages,
        });
        return { role: "assistant", content: response.content };
    }

    extractReplyText(messages: MessageParam[]): string {
        const last = messages.at(-1);
        if (!last || last.role !== "assistant") return "";
        const content = Array.isArray(last.content) ? last.content : [last.content];
        return content
            .filter((b): b is TextBlock => typeof b === "object" && b !== null && "type" in b && b.type === "text")
            .map((b) => b.text)
            .join("");
    }
}
