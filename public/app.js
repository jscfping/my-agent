const { createApp, ref, nextTick } = Vue;

const API_BASE = "/api";

async function apiFetchAsync(method, path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

createApp({
  setup() {
    const sidebarOpen = ref(false);

    // --- Projects ---
    const projects = ref([]);
    const selectedProject = ref("");
    const newProjectName = ref("");
    const projectError = ref("");

    async function loadProjectsAsync() {
      const data = await apiFetchAsync("GET", "/projects");
      projects.value = data.projects ?? [];
    }

    async function createProjectAsync() {
      projectError.value = "";
      const name = newProjectName.value.trim();
      if (!name) return;
      try {
        await apiFetchAsync("POST", `/projects/${encodeURIComponent(name)}`);
        newProjectName.value = "";
        await loadProjectsAsync();
        selectedProject.value = name;
        await loadSessionsAsync();
      } catch (e) {
        projectError.value = e.message;
      }
    }

    async function selectProjectAsync(name) {
      selectedProject.value = name;
      selectedSession.value = "";
      messages.value = [];
      await loadSessionsAsync();
    }

    // --- Sessions ---
    const sessions = ref([]);
    const selectedSession = ref("");
    const sessionError = ref("");

    async function loadSessionsAsync() {
      if (!selectedProject.value) return;
      const data = await apiFetchAsync("GET", `/projects/${encodeURIComponent(selectedProject.value)}/sessions`);
      sessions.value = data.sessions ?? [];
    }

    async function selectSessionAsync(sessionId) {
      selectedSession.value = sessionId;
      await loadMessagesAsync();
    }

    function newSessionAsync() {
      selectedSession.value = "";
      messages.value = [];
    }

    async function deleteSessionAsync(sessionId) {
      if (!confirm("Delete this session?")) return;
      try {
        await apiFetchAsync("DELETE", `/projects/${encodeURIComponent(selectedProject.value)}/sessions/${encodeURIComponent(sessionId)}`);
        if (selectedSession.value === sessionId) {
          selectedSession.value = "";
          messages.value = [];
        }
        await loadSessionsAsync();
      } catch (e) {
        sessionError.value = e.message;
      }
    }

    // --- Messages ---
    const messages = ref([]);
    const chatContainer = ref(null);

    async function loadMessagesAsync() {
      if (!selectedProject.value || !selectedSession.value) return;
      const data = await apiFetchAsync(
        "GET",
        `/projects/${encodeURIComponent(selectedProject.value)}/sessions/${encodeURIComponent(selectedSession.value)}`
      );
      messages.value = data.messages ?? [];
      await scrollToBottomAsync();
    }

    async function scrollToBottomAsync() {
      await nextTick();
      if (chatContainer.value) {
        chatContainer.value.scrollTop = chatContainer.value.scrollHeight;
      }
    }

    // --- Chat ---
    const inputMsg = ref("");
    const mode = ref("agent");
    const isSending = ref(false);
    const sendError = ref("");

    async function sendMessageAsync() {
      const msg = inputMsg.value.trim();
      if (!msg || !selectedProject.value || isSending.value) return;
      isSending.value = true;
      sendError.value = "";
      try {
        if (!selectedSession.value) {
          // New session
          const resp = await apiFetchAsync(
            "POST",
            `/projects/${encodeURIComponent(selectedProject.value)}/sessions`,
            { mode: mode.value, msg }
          );
          inputMsg.value = "";
          await loadSessionsAsync();
          selectedSession.value = resp.sessionId ?? sessions.value[sessions.value.length - 1];
          await loadMessagesAsync();
        } else {
          await apiFetchAsync(
            "POST",
            `/projects/${encodeURIComponent(selectedProject.value)}/sessions/${encodeURIComponent(selectedSession.value)}/chats`,
            { mode: mode.value, msg }
          );
          inputMsg.value = "";
          await loadMessagesAsync();
        }
      } catch (e) {
        sendError.value = e.message;
      } finally {
        isSending.value = false;
      }
    }

    async function sendWithModeAsync(selectedMode) {
      mode.value = selectedMode;
      await sendMessageAsync();
    }

    function handleKeydown(e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessageAsync();
      }
    }

    // Init
    loadProjectsAsync();

    return {
      projects, selectedProject, newProjectName, projectError,
      createProjectAsync, selectProjectAsync,
      sessions, selectedSession, sessionError,
      selectSessionAsync, deleteSessionAsync, newSessionAsync,
      messages, chatContainer,
      inputMsg, mode, isSending, sendError,
      sendMessageAsync, sendWithModeAsync,
      sidebarOpen,
    };
  },
}).mount("#app");
