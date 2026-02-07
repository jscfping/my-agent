export class IFunc {
    constructor(name, description, parameters) {
        this.name = name;
        this.description = description;
        this.parameters = parameters;
    }

    async executeAsync(args) {
        throw new Error("executeAsync must be implemented by subclass");
    }

    toOpenAIParas() {
        return {
            type: "function",
            function: {
                name: this.name,
                description: this.description,
                parameters: this.parameters
            }
        };
    }
}





