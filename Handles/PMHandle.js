import { execSync } from "child_process";
import { copyFileSync } from "fs";
import { join } from "path";

export class PMHandle {
    constructor() { }

    _validateProjectName(projectName) {
        const regex = /^[a-zA-Z0-9_-]+$/;
        if (!regex.test(projectName)) {
            throw new Error("Invalid project name. Only alphanumeric, dash and underscore are allowed.");
        }
    }

    async createProjectFolderAsync({ fileRepo }, projectName) {
        this._validateProjectName(projectName);

        const projectFolder = fileRepo.createProjectFolder(projectName);

        try {
            const currentDir = process.cwd();
            const gitattributes = join(currentDir, ".gitattributes");
            const gitignore = join(currentDir, ".gitignore");

            try {
                copyFileSync(gitattributes, join(projectFolder, ".gitattributes"));
            } catch (e) { }

            try {
                copyFileSync(gitignore, join(projectFolder, ".gitignore"));
            } catch (e) { }
        } catch (e) {
            console.warn("Failed to copy git files:", e.message);
        }

        try {
            const gitCommands = [
                "git init",
                "git config user.name \"pm\"",
                `git config user.email \"pm@${projectName}\"`,
                "git add .",
                "git commit -m \"init commit\""
            ];

            for (const cmd of gitCommands) {
                execSync(cmd, { cwd: projectFolder, stdio: "ignore" });
            }
        } catch (e) {
            console.warn("Git initialization failed:", e.message);
        }
    }

    async checkRequestAsync({ aiRepo }, messages) {
        const res = await aiRepo.getJsonAsync(
            {
                type: "object",
                properties: {
                    isChecked: { type: "boolean" },
                    message: { type: "string" }
                },
                required: ["isChecked", "message"],
                additionalProperties: false
            },
            [
                {
                    role: "system",
                    content: `
You are a project manager.
Check if the user's request is reasonable and can be implemented as a software project.
If yes, set isChecked to true and provide an encouraging message.
If no, set isChecked to false and explain why.`
                },
                ...messages
            ]
        );

        return res;
    }

    async convertToBacklogsAsync({ aiRepo }, messages, pgFuncs, qaFuncs) {
        const { summary, backlogs } = await aiRepo.getJsonAsync(
            {
                type: "object",
                properties: {
                    summary: { type: "string" },
                    backlogs: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                type: { type: "string", enum: ["PG", "QA"] },
                                content: { type: "string" }
                            },
                            required: ["type", "content"],
                            additionalProperties: false
                        }
                    }
                },
                required: ["summary", "backlogs"],
                additionalProperties: false
            },
            [
                {
                    role: "system",
                    content: `
你是一名軟體公司的PM，你一句現在的情況在這個sprint展開各個backlog
一旦您建立了backlog、就會有專職的PG和QA馬上執行他
所以盡可能地描述好backlog的內容，讓PG和QA能夠順利地執行
並且backlog會有平行執行的問題、所以各backlog應該都是可以獨立進行的
不需要擔心backlog開不夠、因為你可以在下個sprint繼續開新的backlog、所以專注在這個sprint可以最大平行化完成什麼就好
Backlogs format: [{type: "PG" or "QA", content: "task description"}]
PG is for programming tasks, QA is for testing tasks.

PG僅有的能力
${pgFuncs}
不要強求他做不到的事、例如他沒有說他會寫文件、或是他沒有說他會部署、就不要讓他做這些事、專注在他會的事情上

QA僅有的能力
${qaFuncs}
同樣地、不要強求他做不到的事、專注在他會的事情上


`
                },
                ...messages
            ]
        );
        return { summary, backlogs };
    }

    async checkBacklogAsync({ aiRepo, dbRepo }, sprintId, backlogs) {
        const backlogContents = backlogs.map(bg => bg.content).join("\n\n");

        const { needMoreBacklogs, newBacklogs } = await aiRepo.getJsonAsync(
            {
                type: "object",
                properties: {
                    needMoreBacklogs: { type: "boolean" },
                    newBacklogs: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                type: { type: "string", enum: ["PG", "QA"] },
                                content: { type: "string" }
                            },
                            required: ["type", "content"],
                            additionalProperties: false
                        }
                    }
                },
                required: ["needMoreBacklogs", "newBacklogs"],
                additionalProperties: false
            },
            [
                {
                    role: "system",
                    content: `You are a project manager. Review the following backlogs and determine if more tasks are needed. 
If all backlogs are completed and no more tasks are needed, set needMoreBacklogs to false and newBacklogs to empty array.
If more tasks are needed, set needMoreBacklogs to true and provide new backlogs in format: [{type: "PG" or "QA", content: "task description"}]`
                },
                {
                    role: "user",
                    content: `Current backlogs:\n${backlogContents}`
                }
            ]
        );

        if (needMoreBacklogs && newBacklogs.length > 0) {
            await dbRepo.insertBacklogsAsync(sprintId, newBacklogs);
        } else {
            await dbRepo.updateSprintStatusAsync(sprintId, "end");
        }
    }
}