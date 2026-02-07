

import { TestProject } from "../Funcs/TestProject.js";




export class QAHandle {
    constructor(funcMap) {
        this._funcMap = funcMap;
        this.funcs = [
            TestProject.name
        ].map(f => funcMap.get(f).toOpenAIParas());
    }

    async handleAsync({ aiRepo, dbRepo }, { projectName, backlogId, backlogContent }) {
        await dbRepo.processBacklogAsync(backlogId);

        let content = `projectName: ${projectName}
backlogContent: ${backlogContent}

You are a QA. Complete the backlog

如果所需的能力functionCall沒有提及、就在回應描述哪裡做不到、並且專注在能做到的部分
`;

        for (let tryCounts = 0; tryCounts < 10; tryCounts++) {
            const { isEnd, res, funcs: executedFuncs } = await aiRepo.getFuncsAsync(this.funcs, content);

            if (isEnd && executedFuncs.length === 0) {
                await dbRepo.endBacklogAsync(backlogId, res);
                await dbRepo.logAsync("QA backlog completed", { backlogId, result: res });
                return;
            }

            for (let i = 0; i < executedFuncs.length; i++) {
                const func = executedFuncs[i];
                if (!this._funcMap.has(func.name)) {
                    await dbRepo.errorAsync("Unknown function", { functionName: func.name });
                } else {
                    try {
                        const execResult = await this._funcMap.get(func.name).executeAsync(func.args);
                        content += `\nfunction ${func.name} executed, result: ${execResult}`;
                        await dbRepo.logAsync("Function executed", { functionName: func.name, result: execResult });
                    } catch (e) {
                        const errorMsg = `Error: ${e.message}`;
                        content += `\nfunction ${func.name} failed: ${errorMsg}`;
                        await dbRepo.errorAsync("Function execution failed", { functionName: func.name, error: e.message });
                    }
                }
            }

            if (res) {
                content += `\nAI response: ${res}`;
            }
        }

        const finalResult = `Max iterations reached. Task may not be fully completed.
${content}`;
        await dbRepo.endBacklogAsync(backlogId, finalResult);
        await dbRepo.logAsync("QA backlog ended with max iterations", { backlogId });
    }
}




