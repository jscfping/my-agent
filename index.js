import express from "express";
import "dotenv/config";

import { DBRepo } from "./Repos/DBRepo.js";
import { AiRepo } from "./Repos/AiRepo.js";
import { FileRepo } from "./Repos/FileRepo.js";
import { PMHandle } from "./Handles/PMHandle.js";
import { PGHandle } from "./Handles/PGHandle.js";
import { QAHandle } from "./Handles/QAHandle.js";
import { WebService } from "./Services/WebService.js";
import { createFuncMap } from "./Funcs/FuncMap.js";

const requiredEnvVars = {
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_API_KEY: process.env.AI_API_KEY,
    AI_MODEL: process.env.AI_MODEL,
    PROJECT_BASE_PATH: process.env.PROJECT_BASE_PATH,
    PORT: process.env.PORT,
    HOST: process.env.HOST
};

const missingVars = Object.entries(requiredEnvVars)
    .filter(([key, value]) => !value)
    .map(([key]) => key);

if (missingVars.length > 0) {
    console.error("Error: Required environment variables are missing:");
    missingVars.forEach(varName => console.error(`  - ${varName}`));
    console.error("Please create .env file and set all required variables");
    process.exit(1);
}

const AI_BASE_URL = requiredEnvVars.AI_BASE_URL;
const AI_API_KEY = requiredEnvVars.AI_API_KEY;
const AI_MODEL = requiredEnvVars.AI_MODEL;
const PROJECT_BASE_PATH = requiredEnvVars.PROJECT_BASE_PATH;
const PORT = requiredEnvVars.PORT;
const HOST = requiredEnvVars.HOST;
const SQLITE_DB_PATH = "./.db";

const dbRepo = new DBRepo(SQLITE_DB_PATH);
const aiRepo = new AiRepo(AI_BASE_URL, AI_API_KEY, AI_MODEL);
const fileRepo = new FileRepo(PROJECT_BASE_PATH);
const funcMap = createFuncMap(fileRepo);
const pmHandle = new PMHandle();
const pgHandle = new PGHandle(funcMap);
const qaHandle = new QAHandle(funcMap);
const webService = new WebService(dbRepo, aiRepo, pmHandle, fileRepo, qaHandle, pgHandle);


await dbRepo.initAsync();

console.log("Database initialized");

const app = express();
app.use(express.json());
app.use(express.static("public"));

app.get("/projects", async (req, res) => {
    try {
        const projects = await webService.selectProjectsAsync();
        res.json({ success: true, data: projects });
    } catch (e) {
        await dbRepo.errorAsync("GET /projects failed", { error: e.message });
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get("/projects/:projectName", async (req, res) => {
    try {
        const { projectName } = req.params;
        const geUnix = parseInt(req.query.geUnix) || 0;
        const ltUnix = parseInt(req.query.ltUnix) || Date.now();

        const project = await webService.getProjectDetailsAsync(projectName, geUnix, ltUnix);
        
        if (!project) {
            return res.status(404).json({ success: false, error: "Project not found" });
        }

        res.json({ success: true, data: project });
    } catch (e) {
        await dbRepo.errorAsync("GET /projects/:projectName failed", { error: e.message });
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post("/projects/:projectName/requests", async (req, res) => {
    try {
        const { projectName } = req.params;
        const { messages } = req.body;

        if (!Array.isArray(messages) || messages.length === 0) {
            return res.status(400).json({ 
                success: false, 
                error: "messages must be a non-empty array" 
            });
        }

        const { newMessages } = await webService.handleRequestAsync(projectName, messages);
        res.json({ success: true, newMessages });
    } catch (e) {
        await dbRepo.errorAsync("POST /projects/:projectName/requests failed", { error: e.message });
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get("/logs", async (req, res) => {
    try {
        const level = req.query.level || null;
        const limit = parseInt(req.query.limit) || 100;
        
        const logs = await dbRepo.selectLogsAsync(level, limit);
        res.json({ success: true, data: logs });
    } catch (e) {
        console.error("GET /logs failed:", e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post("/convertRequestsToSprints", async (req, res) => {
    try {
        await webService.convertRequestsToSprintsAsync();
        res.json({ success: true });
    } catch (e) {
        console.error("POST /convertRequestsToSprints failed:", e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post("/handleProjectSprints", async (req, res) => {
    try {
        await webService.handleProjectSprintsAsync();
        res.json({ success: true });
    } catch (e) {
        console.error("POST /handleProjectSprints failed:", e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post("/checkSprints", async (req, res) => {
    try {
        await webService.checkSprintsAsync();
        res.json({ success: true });
    } catch (e) {
        console.error("POST /checkSprints failed:", e.message);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
    console.log(`Project path: ${PROJECT_BASE_PATH}`);
    console.log(`Database path: ${SQLITE_DB_PATH}`);
    console.log(`AI model: ${AI_MODEL}`);
});

// const task = cron.schedule("*/10 * * * * *", () => {
//     console.log("Scheduler triggered");
//     schedulerService.runAsync();
// }, {
//     scheduled: true
// });

console.log("Scheduler started (runs every 10 seconds)");

process.on("SIGINT", () => {
    console.log("\nShutting down server...");
    // task.stop();
    dbRepo.close();
    process.exit(0);
});

process.on("SIGTERM", () => {
    console.log("\nShutting down server...");
    task.stop();
    dbRepo.close();
    process.exit(0);
});

























