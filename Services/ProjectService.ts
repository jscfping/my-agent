import path from "path";
import { ProjectRepo } from "../Repos/ProjectRepo.js";
import { SessionRepo } from "../Repos/SessionRepo.js";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";

export class ProjectService {
    constructor(
        private projectRepo: ProjectRepo,
        private sessionRepo: SessionRepo,
        private agentPath: string
    ) { }

    async createProjectAsync(projectName: string): Promise<void> {

        if (await this.projectRepo.isExistAsync(projectName)) {
            throw Object.assign(new Error("Project already exists"), { statusCode: 409 });
        }
        await this.projectRepo.createDirAsync(projectName);
    }

    async listProjectsAsync(): Promise<string[]> {
        return this.projectRepo.listAsync();
    }


    async listSessionsAsync(projectName: string): Promise<string[]> {
        const files = await this.sessionRepo.listAsync(projectName);
        return files.map(name => name.split(".")[1]);
    }

    async getMessagesAsync(projectPath: string, sessionId: string): Promise<MessageParam[]> {
        const sessionData = await this.sessionRepo.getAsync(projectPath, sessionId);
        return sessionData.messages;
    }

    async deleteSessionAsync(projectPath: string, sessionId: string): Promise<void> {
        await this.sessionRepo.removeAsync(projectPath, sessionId);
    }
}
