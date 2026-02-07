



export class WebService {
    constructor(dbRepo, aiRepo, pmHandle, fileRepo, qaHandle, pgHandle) {
        this._dbRepo = dbRepo;
        this._aiRepo = aiRepo;
        this._pmHandle = pmHandle;
        this._fileRepo = fileRepo;
        this._qaHandle = qaHandle;
        this._pgHandle = pgHandle;

    }

    _validateProjectName(projectName) {
        const regex = /^[a-zA-Z0-9_-]+$/;
        if (!regex.test(projectName)) {
            throw new Error("Invalid project name. Only alphanumeric, dash and underscore are allowed.");
        }
    }

    async selectProjectsAsync() {
        return await this._dbRepo.selectProjectsAsync();
    }

    async getProjectDetailsAsync(projectName, geUnix, ltUnix) {
        this._validateProjectName(projectName);
        return await this._dbRepo.getProjectDetailsAsync(projectName, geUnix, ltUnix);
    }

    async handleRequestAsync(projectName, messages) {
        this._validateProjectName(projectName);

        try {
            if (!await this._dbRepo.hasProjectAsync(projectName)) {
                await this._pmHandle.createProjectFolderAsync(
                    { fileRepo: this._fileRepo },
                    projectName
                );
                await this._dbRepo.insertProjectAsync(projectName);
            }

            const check = await this._pmHandle.checkRequestAsync(
                { aiRepo: this._aiRepo },
                messages
            );

            if (check.isChecked) {
                const newMessages = [
                    ...messages,
                    { role: "assistant", content: check.message },
                    { role: "system", content: "已建立request" },
                ];
                await this._dbRepo.insertRequestAsync(projectName, newMessages);

                return { newMessages };
            } else {
                const newMessages = [
                    ...messages,
                    { role: "assistant", content: check.message }
                ];
                return { newMessages };
            }


        } catch (e) {
            const { message, stack } = e;
            await this._dbRepo.errorAsync("handleRequestAsync failed", { message, stack });
            const newMessages = [...messages, { role: "system", content: message }];
            return { newMessages };
        }
    }

    async convertRequestsToSprintsAsync() {
        try {
            const reqs = await this._dbRepo.selectUnHandledRequestsAsync();

            if (reqs.length === 0) return;

            const projectReqsMap = new Map();
            for (const req of reqs) {
                if (!req.projectId) continue;

                if (!projectReqsMap.has(req.projectId)) {
                    projectReqsMap.set(req.projectId, []);
                }
                projectReqsMap.get(req.projectId).push(req);
            }

            for (const [projectId, projectReqs] of projectReqsMap) {
                const messages = projectReqs.flatMap(r => r.messages);

                const { summary, backlogs } = await this._pmHandle.convertToBacklogsAsync(
                    { aiRepo: this._aiRepo },
                    messages,
                    this._pgHandle.funcs,
                    this._qaHandle.funcs
                );

                if (backlogs && backlogs.length > 0) {
                    const sprintId = await this._dbRepo.addSprintAsync(projectId, summary, backlogs);

                    for (const req of projectReqs) {
                        await this._dbRepo.updateRequestSprintAsync(req.id, sprintId);
                    }

                    await this._dbRepo.logAsync("Sprint created", { projectId, sprintId, backlogCount: backlogs.length });
                }
            }
        } catch (e) {
            const { message, stack } = e;
            await this._dbRepo.errorAsync("convertRequestsToSprintsAsync failed", { message, stack });
        }
    }

    async handleProjectSprintsAsync() {
        try {
            const projectSprintBacklogs = await this._dbRepo.selectProjectSprintBacklogsAsync();

            const promises = [];

            for (const backlogs of projectSprintBacklogs) {
                if (backlogs.length === 0) continue;

                const sprintId = backlogs[0].sprintId;
                const sprintStatus = backlogs[0].sprintStatus;

                if (sprintStatus === "new") {
                    await this._dbRepo.updateSprintStatusAsync(sprintId, "processing");
                }

                const processingBacklogs = backlogs.filter(bg => bg.status === "processing");
                for (const bg of processingBacklogs) {
                    if (bg.updatedAt < Date.now() - 10 * 60 * 1000) {
                        await this._dbRepo.endBacklogAsync(bg.backlogId, `Backlog auto-ended due to timeout after 10 minutes. Last result: ${bg.result || "N/A"}`);
                    }
                }

                const newBacklogs = backlogs.filter(bg => bg.status === "new");
                for (const bg of newBacklogs) {
                    const handleParams = {
                        aiRepo: this._aiRepo,
                        dbRepo: this._dbRepo
                    };

                    const backlogData = {
                        projectName: bg.projectName,
                        backlogId: bg.backlogId,
                        backlogContent: bg.content
                    };

                    switch (bg.type) {
                        case "PG":
                            promises.push(this._pgHandle.handleAsync(handleParams, backlogData));
                            break;
                        case "QA":
                            promises.push(this._qaHandle.handleAsync(handleParams, backlogData));
                            break;
                        default:
                            promises.push(this._dbRepo.errorAsync("Unknown backlog type", { backlog: bg }));
                            break;
                    }
                }
            }
            await Promise.all(promises);
        } catch (e) {
            const { message, stack } = e;
            await this._dbRepo.errorAsync("handleProjectSprintsAsync failed", { message, stack });
        }
    }

    async checkSprintsAsync() {
        try {
            const projectSprintBacklogs = await this._dbRepo.selectProjectSprintBacklogsAsync();

            for (const backlogs of projectSprintBacklogs) {
                if (backlogs.length === 0) continue;

                const sprintId = backlogs[0].sprintId;

                const allCompleted = backlogs.every(bg => bg.status === "end");

                if (allCompleted) {
                    await this._pmHandle.checkBacklogAsync(
                        { aiRepo: this._aiRepo, dbRepo: this._dbRepo },
                        sprintId,
                        backlogs
                    );
                }
            }
        } catch (e) {
            const { message, stack } = e;
            await this._dbRepo.errorAsync("checkSprintsAsync failed", { message, stack });
        }
    }
}