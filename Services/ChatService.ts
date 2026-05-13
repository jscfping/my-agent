import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";
import { ISessionData, SessionRepo } from "../Repos/SessionRepo.js";
import { AiClient } from "../Clients/AiClient.js";



export class ChatService {

    constructor(
        private sessionRepo: SessionRepo,
        private aiClient: AiClient
    ) { }


    async chatNewAsync(
        projectName: string,
        mode: string,
        msg: string
    ): Promise<ISessionData> {
        const sessionId = Date.now().toString();

        const messages: MessageParam[] = [{ role: "user", content: msg }];

        if (mode === "agent") {
            const res = await this.aiClient.runAgentAsync(messages)

            const title = await this.aiClient.runAskAsync([
                ...messages,
                ...res,
                { role: "user", content: "Please summarize this conversation with a concise title that captures the main topic." }
            ]);

            const sessionData = { title: title.content.toString(), messages: [...messages, ...res] };

            await this.sessionRepo.upsertAsync(projectName, sessionId, sessionData);

            return sessionData;

        } else {
            const res = await this.aiClient.runAskAsync(messages);
            const title = await this.aiClient.runAskAsync([
                ...messages,
                res,
                { role: "user", content: "Please summarize this conversation with a concise title that captures the main topic." }
            ]);

            const sessionData = { title: title.content.toString(), messages: [...messages, res] };
            await this.sessionRepo.upsertAsync(projectName, sessionId, sessionData);
            return sessionData;
        }
    }


    async chatAsync(
        projectName: string,
        sessionId: string,
        mode: string,
        msg: string
    ): Promise<ISessionData> {
        const message: MessageParam = { role: "user", content: msg };
        const oldSession = await this.sessionRepo.getAsync(projectName, sessionId);

        if (mode === "agent") {
            const res = await this.aiClient.runAgentAsync([
                ...oldSession.messages,
                message
            ]);
            const sessionData = { title: oldSession.title, messages: [...oldSession.messages, message, ...res] };
            await this.sessionRepo.upsertAsync(projectName, sessionId, sessionData);
            return sessionData;

        } else {
            const res = await this.aiClient.runAskAsync([
                ...oldSession.messages,
                message
            ]);

            const sessionData = { title: oldSession.title, messages: [...oldSession.messages, message, res] };
            await this.sessionRepo.upsertAsync(projectName, sessionId, sessionData);
            return sessionData;
        }
    }
}
