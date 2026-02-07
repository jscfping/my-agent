const { createApp } = Vue;

createApp({
    data() {
        return {
            currentTab: "projects",
            tabs: [
                { id: "projects", name: "專案列表" },
                { id: "create", name: "建立需求" },
                { id: "details", name: "專案詳情" },
                { id: "logs", name: "日誌" }
            ],
            loading: false,
            submitting: false,
            projects: [],
            selectedProject: null,
            projectDetails: null,
            logs: [],
            logLevel: "",
            newRequest: {
                projectName: "",
                content: ""
            },
            messages: []
        };
    },
    mounted() {
        this.loadProjects();
        this.loadLogs();
    },
    methods: {
        async loadProjects() {
            this.loading = true;
            try {
                const response = await fetch("/projects");
                const data = await response.json();
                
                if (data.success) {
                    this.projects = data.data;
                } else {
                    console.error("Failed to load projects:", data.error);
                }
            } catch (error) {
                console.error("Error loading projects:", error);
            } finally {
                this.loading = false;
            }
        },
        
        async selectProject(project) {
            this.selectedProject = project;
            this.currentTab = "details";
            await this.loadProjectDetails();
        },
        
        async loadProjectDetails() {
            if (!this.selectedProject) return;
            
            this.loading = true;
            try {
                const response = await fetch(`/projects/${this.selectedProject.name}`);
                const data = await response.json();
                
                if (data.success) {
                    this.projectDetails = data.data;
                } else {
                    console.error("Failed to load project details:", data.error);
                }
            } catch (error) {
                console.error("Error loading project details:", error);
            } finally {
                this.loading = false;
            }
        },
        
        async submitRequest() {
            if (!this.newRequest.projectName || !this.newRequest.content) {
                return;
            }
            
            // Validate project name
            const nameRegex = /^[a-zA-Z0-9_\-]+$/;
            if (!nameRegex.test(this.newRequest.projectName)) {
                return;
            }
            
            this.submitting = true;
            
            this.messages.push({
                role: "user",
                content: this.newRequest.content
            });
            
            try {
                const response = await fetch(`/projects/${this.newRequest.projectName}/requests`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        messages: this.messages
                    })
                });
                
                const data = await response.json();
                
                if (data.newMessages) {
                    this.messages = data.newMessages;
                }
                
                this.newRequest.content = "";
            } catch (error) {
                console.error("Error submitting request:", error);
                this.messages.push({
                    role: "system",
                    content: `Error: ${error.message}`
                });
            } finally {
                this.submitting = false;
            }
        },
        
        async loadLogs() {
            try {
                let url = "/logs?limit=50";
                if (this.logLevel) {
                    url += `&level=${this.logLevel}`;
                }
                
                const response = await fetch(url);
                const data = await response.json();
                
                if (data.success) {
                    this.logs = data.data;
                } else {
                    console.error("Failed to load logs:", data.error);
                }
            } catch (error) {
                console.error("Error loading logs:", error);
            }
        },
        
        formatDate(timestamp) {
            if (!timestamp) return "";
            const date = new Date(timestamp);
            return date.toLocaleString("zh-TW", {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            });
        }
    }
}).mount("#app");
