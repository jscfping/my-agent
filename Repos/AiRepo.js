import OpenAI from "openai";

export class AiRepo {
    constructor(baseUrl, apiKey, model) {
        this._baseUrl = baseUrl;
        this._apiKey = apiKey;
        this._model = model;
        this._client = new OpenAI({
            baseURL: baseUrl,
            apiKey: apiKey
        });
    }

    async getJsonAsync(resSchema, messages) {
        const response = await this._client.chat.completions.create({
            model: this._model,
            messages: messages,
            response_format: { 
                type: "json_schema",
                json_schema: {
                    name: "response",
                    schema: resSchema,
                    strict: true
                }
            }
        });

        const content = response.choices[0].message.content;
        return JSON.parse(content);
    }

    async getFuncsAsync(funcs, content) {
        const response = await this._client.chat.completions.create({
            model: this._model,
            messages: [ { role: "system", content: content } ],
            tools: funcs,
            tool_choice: "auto"
        });

        const message = response.choices[0].message;
        const isEnd = !message.tool_calls || message.tool_calls.length === 0;

        const executedFuncs = message.tool_calls 
            ? message.tool_calls.map(call => ({
                name: call.function.name,
                args: JSON.parse(call.function.arguments)
            }))
            : [];

        return {
            isEnd: isEnd,
            res: message.content || "",
            funcs: executedFuncs
        };
    }
}


