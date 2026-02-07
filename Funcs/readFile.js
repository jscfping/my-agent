import { IFunc } from "./IFunc.js";

export class ReadFile extends IFunc {
    static name = "readFile";
    constructor(fileRepo) {
        super(
            ReadFile.name,
            "Read content from a file in the project.",
            {
                type: "object",
                properties: {
                    projectName: {
                        type: "string",
                        description: "The project name"
                    },
                    filePath: {
                        type: "string",
                        description: "The file path relative to project root"
                    }
                },
                required: ["projectName", "filePath"]
            }
        );
        this._fileRepo = fileRepo;
    }

    async executeAsync(args) {
        const { projectName, filePath } = args;
        const content = await this._fileRepo.readFileAsync(projectName, filePath);
        return content;
    }
}
