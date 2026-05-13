import "dotenv/config";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import { AiClient } from "./Clients/AiClient.js";
import { SessionRepo } from "./Repos/SessionRepo.js";
import { ProjectRepo } from "./Repos/ProjectRepo.js";
import { ProjectService } from "./Services/ProjectService.js";
import { ChatService } from "./Services/ChatService.js";

const PROJECT_NAME_REGEX = /^[0-9a-zA-Z_-]+$/;

function readRequiredEnv(name: string): string {
    const value = process.env[name];
    if (!value) throw new Error(`Missing required environment variable: ${name}`);
    return value;
}

async function main(): Promise<void> {
    const port = Number(readRequiredEnv("PORT"));
    const agentPath = readRequiredEnv("AGENT_PATH");
    const apiKey = readRequiredEnv("API_KEY");
    const baseUrl = readRequiredEnv("BASE_URL");
    const model = readRequiredEnv("MODEL");

    const aiClient = new AiClient(agentPath, apiKey, baseUrl, model);
    const sessionRepo = new SessionRepo(agentPath);
    const projectRepo = new ProjectRepo(agentPath);

    const projectService = new ProjectService(projectRepo, sessionRepo, agentPath);
    const chatService = new ChatService(sessionRepo, aiClient);

    const app = express();
    app.use(express.json());
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    app.use(express.static(path.join(__dirname, "public")));

    app.post("/api/projects/:projectName", async (req, res) => {
        const { projectName } = req.params;
        if (!PROJECT_NAME_REGEX.test(projectName)) {
            res.status(400).json({ error: "Invalid project name" });
            return;
        }
        try {
            await projectService.createProjectAsync(projectName);
            res.status(201).json({ projectName });
        } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
            res.status(statusCode).json({ error: (err as Error).message });
        }
    });

    app.get("/api/projects", async (_req, res) => {
        try {
            const projects = await projectService.listProjectsAsync();
            res.json({ projects });
        } catch (err: unknown) {
            res.status(500).json({ error: (err as Error).message });
        }
    });

    app.get("/api/projects/:projectName/sessions", async (req, res) => {
        const { projectName } = req.params;
        try {
            const sessions = await projectService.listSessionsAsync(projectName);
            res.json({ sessions });
        } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
            res.status(statusCode).json({ error: (err as Error).message });
        }
    });

    app.post("/api/projects/:projectName/sessions", async (req, res) => {
        const { projectName } = req.params;
        const { mode, msg } = req.body as { mode: string; msg: string };
        try {
            const resp = await chatService.chatNewAsync(projectName, mode, msg);
            res.json(resp);
        } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
            res.status(statusCode).json({ error: (err as Error).message });
        }
    });

    app.post("/api/projects/:projectName/sessions/:sessionId/chats", async (req, res) => {
        const { projectName, sessionId } = req.params;
        const { mode, msg } = req.body as { mode: string; msg: string };

        if (mode !== "agent" && mode !== "ask") {
            res.status(400).json({ error: "mode must be agent or ask" });
            return;
        }
        if (!msg || msg.trim() === "") {
            res.status(400).json({ error: "msg must be a non-empty string" });
            return;
        }

        try {
            const resp = await chatService.chatAsync(projectName, sessionId, mode, msg);
            res.json(resp);
        } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
            res.status(statusCode).json({ error: (err as Error).message });
        }
    });

    app.get("/api/projects/:projectName/sessions/:sessionId", async (req, res) => {
        const { projectName, sessionId } = req.params;
        try {
            const messages = await projectService.getMessagesAsync(projectName, sessionId);
            res.json({ messages });
        } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
            res.status(statusCode).json({ error: (err as Error).message });
        }
    });

    app.delete("/api/projects/:projectName/sessions/:sessionId", async (req, res) => {
        const { projectName, sessionId } = req.params;
        try {
            await projectService.deleteSessionAsync(projectName, sessionId);
            res.status(204).send();
        } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
            res.status(statusCode).json({ error: (err as Error).message });
        }
    });

    app.listen(port, () => {
        console.log(`server running on http://localhost:${port}, agentPath: ${agentPath}`);
    });
}

main();



//npm run dev



