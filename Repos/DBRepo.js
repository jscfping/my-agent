import sqlite3 from "sqlite3";
import { mkdirSync, existsSync } from "fs";
import { dirname } from "path";




export class DBRepo {
    constructor(dbPath) {
        this._dbPath = dbPath;
        this._db = null;
    }

    async _queryAsync(sql, params = []) {
        return new Promise((resolve, reject) => {
            this._db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    }

    async _execAsync(sql, params = []) {
        return new Promise((resolve, reject) => {
            this._db.run(sql, params, function(err) {
                if (err) reject(err);
                else resolve({ lastID: this.lastID, changes: this.changes });
            });
        });
    }

    close() {
        if (this._db) {
            this._db.close((err) => {
                if (err) console.error("Error closing database:", err);
            });
            this._db = null;
        }
    }

    async initAsync() {
        this._db = await new Promise((resolve, reject) => {
            const db = new sqlite3.Database(this._dbPath, (err) => {
                if (err) reject(err);
                else resolve(db);
            });
        });

        await this._execAsync("PRAGMA journal_mode = WAL");
        await this._execAsync(`
            CREATE TABLE IF NOT EXISTS projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )
        `);
        await this._execAsync(`
            CREATE TABLE IF NOT EXISTS requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER,
                sprint_id INTEGER,
                messages TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                FOREIGN KEY (project_id) REFERENCES projects(id),
                FOREIGN KEY (sprint_id) REFERENCES sprints(id)
            )
        `);
        await this._execAsync(`
            CREATE TABLE IF NOT EXISTS sprints (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                summary TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT "new",
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY (project_id) REFERENCES projects(id)
            )
        `);
        await this._execAsync(`
            CREATE TABLE IF NOT EXISTS backlogs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sprint_id INTEGER NOT NULL,
                type TEXT NOT NULL,
                content TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT "new",
                result TEXT,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY (sprint_id) REFERENCES sprints(id)
            )
        `);
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_requests_project ON requests(project_id)");
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_requests_sprint ON requests(sprint_id)");
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_sprints_project ON sprints(project_id)");
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_sprints_status ON sprints(status)");
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_backlogs_sprint ON backlogs(sprint_id)");
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_backlogs_status ON backlogs(status)");
        await this._execAsync(`
            CREATE TABLE IF NOT EXISTS logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                level TEXT NOT NULL,
                message TEXT NOT NULL,
                details TEXT,
                created_at INTEGER NOT NULL
            )
        `);
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at)");
        await this._execAsync("CREATE INDEX IF NOT EXISTS idx_logs_level ON logs(level)");
    }

    async selectUnHandledRequestsAsync() {
        const rows = await this._queryAsync(`
            SELECT id, project_id as projectId, sprint_id as sprintId, messages, created_at as createdAt
            FROM requests
            WHERE sprint_id IS NULL
            ORDER BY created_at ASC
        `);
        return rows.map(row => ({
            ...row,
            messages: JSON.parse(row.messages)
        }));
    }

    async hasProjectAsync(projectName) {
        const rows = await this._queryAsync("SELECT id FROM projects WHERE name = ?", [projectName]);
        return rows.length > 0;
    }

    async insertRequestAsync(projectName, messages) {
        const projects = await this._queryAsync("SELECT id FROM projects WHERE name = ?", [projectName]);
        if (projects.length === 0) {
            throw new Error(`Project ${projectName} not found`);
        }
        const now = Date.now();
        const result = await this._execAsync(
            "INSERT INTO requests (project_id, messages, created_at) VALUES (?, ?, ?)",
            [projects[0].id, JSON.stringify(messages), now]
        );
        return result.lastID;
    }

    async selectProjectsAsync() {
        return await this._queryAsync(`
            SELECT id, name, created_at as createdAt, updated_at as updatedAt
            FROM projects
            ORDER BY created_at DESC
        `);
    }

    async getProjectDetailsAsync(projectName, geUnix, ltUnix) {
        const projects = await this._queryAsync("SELECT * FROM projects WHERE name = ?", [projectName]);
        if (projects.length === 0) {
            return null;
        }
        const project = projects[0];
        const sprints = await this._queryAsync(`
            SELECT id, summary, status, created_at as createdAt, updated_at as updatedAt
            FROM sprints
            WHERE project_id = ? AND created_at >= ? AND created_at < ?
            ORDER BY created_at DESC
            LIMIT 3
        `, [project.id, geUnix, ltUnix]);

        for (const sprint of sprints) {
            sprint.backlogs = await this._queryAsync(`
                SELECT id, type, content, status, result, created_at as createdAt, updated_at as updatedAt
                FROM backlogs
                WHERE sprint_id = ?
                ORDER BY created_at ASC
            `, [sprint.id]);
        }

        return {
            ...project,
            createdAt: project.created_at,
            updatedAt: project.updated_at,
            sprints
        };
    }

    async insertProjectAsync(projectName) {
        const now = Date.now();
        const result = await this._execAsync(
            "INSERT INTO projects (name, created_at, updated_at) VALUES (?, ?, ?)",
            [projectName, now, now]
        );
        return result.lastID;
    }

    async addSprintAsync(projectId, summary, backlogs) {
        const now = Date.now();
        const result = await this._execAsync(
            "INSERT INTO sprints (project_id, summary, status, created_at, updated_at) VALUES (?, ?, \"new\", ?, ?)",
            [projectId, summary, now, now]
        );
        const sprintId = result.lastID;
        await this.insertBacklogsAsync(sprintId, backlogs);
        return sprintId;
    }

    async insertBacklogsAsync(sprintId, backlogs) {
        const now = Date.now();
        for (const backlog of backlogs) {
            await this._execAsync(
                "INSERT INTO backlogs (sprint_id, type, content, status, created_at, updated_at) VALUES (?, ?, ?, \"new\", ?, ?)",
                [sprintId, backlog.type, backlog.content, now, now]
            );
        }
    }

    async selectProjectSprintBacklogsAsync() {
        const rows = await this._queryAsync(`
            SELECT 
                p.id as projectId,
                p.name as projectName,
                s.id as sprintId,
                s.summary as sprintSummary,
                s.status as sprintStatus,
                b.id as backlogId,
                b.type as backlogType,
                b.content as backlogContent,
                b.status as backlogStatus,
                b.result as backlogResult,
                b.updated_at as backlogUpdatedAt
            FROM projects p
            INNER JOIN sprints s ON s.project_id = p.id
            INNER JOIN backlogs b ON b.sprint_id = s.id
            WHERE s.id IN (
                SELECT id FROM sprints
                WHERE project_id = p.id 
                AND status IN ("new", "processing")
                ORDER BY created_at ASC
                LIMIT 1
            )
            ORDER BY p.id, s.created_at ASC, b.created_at ASC
        `);

        const projectMap = new Map();
        for (const row of rows) {
            if (!projectMap.has(row.projectId)) {
                projectMap.set(row.projectId, []);
            }
            projectMap.get(row.projectId).push({
                projectId: row.projectId,
                projectName: row.projectName,
                sprintId: row.sprintId,
                sprintStatus: row.sprintStatus,
                backlogId: row.backlogId,
                type: row.backlogType,
                content: row.backlogContent,
                status: row.backlogStatus,
                result: row.backlogResult,
                updatedAt: row.backlogUpdatedAt
            });
        }
        return Array.from(projectMap.values());
    }

    async processBacklogAsync(backlogId) {
        const now = Date.now();
        await this._execAsync(
            "UPDATE backlogs SET status = \"processing\", updated_at = ? WHERE id = ?",
            [now, backlogId]
        );
    }

    async endBacklogAsync(backlogId, result) {
        const now = Date.now();
        await this._execAsync(
            "UPDATE backlogs SET status = \"end\", result = ?, updated_at = ? WHERE id = ?",
            [result, now, backlogId]
        );
    }

    async updateSprintStatusAsync(sprintId, status) {
        const now = Date.now();
        await this._execAsync(
            "UPDATE sprints SET status = ?, updated_at = ? WHERE id = ?",
            [status, now, sprintId]
        );
    }

    async updateRequestSprintAsync(requestId, sprintId) {
        await this._execAsync(
            "UPDATE requests SET sprint_id = ? WHERE id = ?",
            [sprintId, requestId]
        );
    }

    async logAsync(message, paras = {}) {
        const now = Date.now();
        await this._execAsync(
            "INSERT INTO logs (level, message, details, created_at) VALUES (\"info\", ?, ?, ?)",
            [message, JSON.stringify(paras), now]
        );
        console.log(`[INFO] ${message}`, paras);
    }

    async errorAsync(message, paras = {}) {
        const now = Date.now();
        await this._execAsync(
            "INSERT INTO logs (level, message, details, created_at) VALUES (\"error\", ?, ?, ?)",
            [message, JSON.stringify(paras), now]
        );
        console.error(`[ERROR] ${message}`, paras);
    }

    async selectLogsAsync(level = null, limit = 100) {
        let query = "SELECT * FROM logs";
        const params = [];

        if (level) {
            query += " WHERE level = ?";
            params.push(level);
        }

        query += " ORDER BY created_at DESC LIMIT ?";
        params.push(limit);

        const rows = await this._queryAsync(query, params);

        return rows.map(row => ({
            ...row,
            details: row.details ? JSON.parse(row.details) : null
        }));
    }
}





