import { IFunc } from "./IFunc.js";

export class TestProject extends IFunc {
    static name = "testProject";
    constructor() {
        super(
            TestProject.name,
            "Test project function.",
            {
                type: "object",
                properties: {
                    projectName: {
                        type: "string",
                        description: "The project name"
                    }
                },
                required: ["projectName"]
            }
        );
    }

    async executeAsync(args) {
        const { projectName } = args;
        return `${projectName} test success`;
    }
}


