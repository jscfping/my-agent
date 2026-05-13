import fs from "fs/promises";
import path from "path";

export class ProjectRepo {
    constructor(private agentPath: string) {}

    async createDirAsync(projectName: string): Promise<void> {
        await fs.mkdir(path.join(this.agentPath, projectName), { recursive: true });
    }

    async isExistAsync(projectName: string): Promise<boolean> {
        try {
            await fs.access(path.join(this.agentPath, projectName));
            return true;
        } catch {
            return false;
        }
    }

    async listAsync(): Promise<string[]> {
        await fs.mkdir(this.agentPath, { recursive: true });
        const entries = await fs.readdir(this.agentPath, { withFileTypes: true });
        return entries.filter((e) => e.isDirectory()).map((e) => e.name);
    }
}
