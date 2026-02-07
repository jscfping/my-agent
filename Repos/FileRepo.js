import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "fs";
import { join, dirname, resolve } from "path";
import { homedir } from "os";

export class FileRepo {
    constructor(projectBasePath) {
        this._basePath = projectBasePath.startsWith("~")
            ? join(homedir(), projectBasePath.slice(1))
            : resolve(projectBasePath);
    }

    _getProjectFolder(projectName) {
        return join(this._basePath, projectName);
    }

    createProjectFolder(projectName) {
        const projectFolder = this._getProjectFolder(projectName);
        mkdirSync(projectFolder, { recursive: true });
        return projectFolder;
    }

    async listFilesAsync(projectName, folderPath = "") {
        const projectFolder = this._getProjectFolder(projectName);
        const targetPath = join(projectFolder, folderPath);

        if (!existsSync(targetPath)) {
            return [];
        }

        const files = [];
        const readDirRecursive = (dir, relativePath = "") => {
            const items = readdirSync(dir, { withFileTypes: true });
            for (const item of items) {
                if (item.name.startsWith(".")) {
                    continue;
                }
                const itemRelativePath = join(relativePath, item.name);
                if (item.isDirectory()) {
                    readDirRecursive(join(dir, item.name), itemRelativePath);
                } else {
                    files.push(itemRelativePath);
                }
            }
        };

        readDirRecursive(targetPath);
        return files;
    }

    async readFileAsync(projectName, filePath) {
        const projectFolder = this._getProjectFolder(projectName);
        const fullPath = join(projectFolder, filePath);

        if (!existsSync(fullPath)) {
            throw new Error(`File not found: ${filePath}`);
        }

        return readFileSync(fullPath, "utf-8");
    }

    async writeFileAsync(projectName, filePath, content) {
        const projectFolder = this._getProjectFolder(projectName);
        const fullPath = join(projectFolder, filePath);

        const dir = dirname(fullPath);
        if (!existsSync(dir)) {
            mkdirSync(dir, { recursive: true });
        }

        writeFileSync(fullPath, content, "utf-8");
        return fullPath;
    }
}