import { IFunc } from "./IFunc.js";

export class WriteFile extends IFunc {
    static name = "writeFile";
    constructor(fileRepo) {
        super(
            WriteFile.name,
            "Write content to a file in the project. Creates directories if needed.",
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
                    },
                    content: {
                        type: "string",
                        description: "The content to write to the file"
                    }
                },
                required: ["projectName", "filePath", "content"]
            }
        );
        this._fileRepo = fileRepo;
    }

    async executeAsync(args) {
        const { projectName, filePath, content } = args;
        await this._fileRepo.writeFileAsync(projectName, filePath, content);
        return `File written successfully: ${filePath}`;
    }
}


