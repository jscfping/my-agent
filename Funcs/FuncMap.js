import { WriteFile } from "./WriteFile.js";
import { ReadFile } from "./ReadFile.js";
import { ListFolder } from "./ListFolder.js";
import { TestProject } from "./TestProject.js";




export function createFuncMap(fileRepo) {
    return new Map([
        [WriteFile.name, new WriteFile(fileRepo)],
        [ReadFile.name, new ReadFile(fileRepo)],
        [ListFolder.name, new ListFolder(fileRepo)],
        [TestProject.name, new TestProject()]
    ]);
}





