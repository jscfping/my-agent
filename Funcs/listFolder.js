import { IFunc } from "./IFunc.js";

export class ListFolder extends IFunc {
    static name = "listFolder";
    constructor(fileRepo) {
        super(
            ListFolder.name,
            "List all files in a folder recursively.",
            {
                type: "object",
                properties: {
                    projectName: {
                        type: "string",
                        description: "The project name"
                    },
                    folderPath: {
                        type: "string",
                        description: "The folder path relative to project root (empty string for root)",
                        default: ""
                    }
                },
                required: ["projectName"]
            }
        );
        this._fileRepo = fileRepo;
    }

    async executeAsync(args) {
        const { projectName, folderPath = "" } = args;
        const files = await this._fileRepo.listFilesAsync(projectName, folderPath);
        return JSON.stringify(files);
    }
}
