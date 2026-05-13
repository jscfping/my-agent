import fs from "fs/promises";
import path from "path";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";

export interface ISessionData {
    title: string,
    messages: MessageParam[];
}

export class SessionRepo {

    constructor(private agentPath: string) {}

    _getFileName(projectPath: string, sessionId: string): string {
        return path.join(this.agentPath, `${projectPath}.${sessionId}.json`);
    }

    async listAsync(projectName: string): Promise<string[]> {
        try {
            const entries = await fs.readdir(this.agentPath);
            const prefix = `${projectName}.`;
            return entries.filter(name => name.startsWith(prefix) && name.endsWith(".json"));
        } catch {
            return [];
        }
    }

    async upsertAsync(projectPath: string, sessionId: string, data: ISessionData): Promise<void> {
        const filePath = this._getFileName(projectPath, sessionId);
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
    }

    async getAsync(projectPath: string, sessionId: string): Promise<ISessionData> {
        const content = await fs.readFile(this._getFileName(projectPath, sessionId), "utf-8");
        return JSON.parse(content) as ISessionData;
    }

    async removeAsync(projectPath: string, sessionId: string): Promise<void> {
        const filePath = this._getFileName(projectPath, sessionId);
        const archivedPath = path.join(path.dirname(filePath), path.basename(filePath) + "_");
        await fs.rename(filePath, archivedPath);
    }
}
