const STORAGE_KEY = "ollama-chat-conversations-v1";
const WEB_SEARCH_KEY = "ollama-chat-web-search-v1";
const messagesEl = document.getElementById("messages");
const welcomeEl = document.getElementById("welcome");
const chatListEl = document.getElementById("chat-list");
const promptEl = document.getElementById("prompt");
const modelSelect = document.getElementById("model-select");
const sendButton = document.getElementById("send-button");
const attachmentList = document.getElementById("attachment-list");
const fileInput = document.getElementById("file-input");
const toast = document.getElementById("toast");

let conversations = loadConversations();
let activeId = conversations[0]?.id || null;
let attachments = [];
let isSending = false;
let toastTimer;
let webSearchEnabled = loadWebSearchSetting();

function loadWebSearchSetting() {
  try {
    return localStorage.getItem(WEB_SEARCH_KEY) === "true";
  } catch {
    return false;
  }
}

function loadConversations() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter(chat => Array.isArray(chat.messages)) : [];
  } catch {
    return [];
  }
}

function saveConversations() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch {
    showToast("Chat history could not be saved in this browser.");
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 3500);
}

function activeChat() {
  return conversations.find(chat => chat.id === activeId);
}

function createConversationId() {
  return globalThis.crypto?.randomUUID?.()
    || `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function newChat() {
  activeId = null;
  attachments = [];
  renderAttachments();
  renderChat();
  renderHistory();
  promptEl.focus();
}

function renderHistory() {
  chatListEl.replaceChildren();
  if (!conversations.length) {
    const empty = document.createElement("div");
    empty.className = "empty-history";
    empty.textContent = "Your conversations will appear here";
    chatListEl.append(empty);
    return;
  }
  for (const chat of conversations) {
    const row = document.createElement("div");
    row.className = `history-item${chat.id === activeId ? " active" : ""}`;
    const title = document.createElement("button");
    title.className = "history-title";
    title.type = "button";
    title.textContent = chat.title || "New conversation";
    title.addEventListener("click", () => {
      activeId = chat.id;
      attachments = [];
      renderAttachments();
      renderChat();
      renderHistory();
      closeSidebar();
    });
    const remove = document.createElement("button");
    remove.className = "delete-chat";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Delete ${chat.title || "conversation"}`);
    remove.addEventListener("click", () => {
      conversations = conversations.filter(item => item.id !== chat.id);
      if (activeId === chat.id) activeId = conversations[0]?.id || null;
      saveConversations();
      renderChat();
      renderHistory();
    });
    row.append(title, remove);
    chatListEl.append(row);
  }
}

function renderChat() {
  messagesEl.replaceChildren();
  const chat = activeChat();
  welcomeEl.hidden = Boolean(chat?.messages.length);
  if (!chat) return;
  for (const message of chat.messages) {
    const row = document.createElement("article");
    row.className = `message ${message.role}`;
    const body = document.createElement("div");
    body.className = "message-content";
    const label = document.createElement("span");
    label.className = "message-label";
    label.textContent = message.role === "user" ? "YOU" : "OLLAMA";
    body.append(label);
    if (message.role === "assistant") {
      renderAssistantText(body, message.content);
      for (const warning of message.warnings || []) {
        const warningEl = document.createElement("span");
        warningEl.className = "message-warning";
        warningEl.textContent = warning;
        body.append(warningEl);
      }
      if (message.sources?.length) {
        const sourceList = document.createElement("div");
        sourceList.className = "source-list";
        const heading = document.createElement("span");
        heading.className = "source-heading";
        heading.textContent = "SOURCES";
        sourceList.append(heading);
        for (const [index, source] of message.sources.entries()) {
          try {
            const url = new URL(source.url);
            if (url.protocol !== "https:") continue;
            const link = document.createElement("a");
            link.className = "source-link";
            link.href = url.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = `[${index + 1}] ${source.title}`;
            sourceList.append(link);
          } catch {
            continue;
          }
        }
        if (sourceList.childElementCount > 1) body.append(sourceList);
      }
    } else {
      if (message.attachments?.length) {
        const preview = document.createElement("div");
        preview.className = "attached-preview";
        const names = message.attachments.map(item => item.name).join(", ");
        preview.textContent = `📎 ${names}`;
        body.append(preview);
      }
      const text = document.createElement("p");
      text.textContent = message.displayContent || message.content;
      body.append(text);
    }
    row.append(body);
    messagesEl.append(row);
  }
  messagesEl.scrollTop = messagesEl.scrollHeight;
  document.getElementById("conversation").scrollTop = document.getElementById("conversation").scrollHeight;
}

function renderAssistantText(container, content) {
  const parts = content.split(/```([\w+-]*)\n?([\s\S]*?)```/g);
  for (let i = 0; i < parts.length; i++) {
    if (i % 3 === 1) {
      const code = document.createElement("pre");
      const codeText = document.createElement("code");
      codeText.textContent = parts[i + 1];
      code.append(codeText);
      container.append(code);
      i++;
    } else if (parts[i].trim()) {
      const paragraph = document.createElement("p");
      paragraph.textContent = parts[i];
      container.append(paragraph);
    }
  }
}

function renderAttachments() {
  attachmentList.replaceChildren();
  for (const [index, attachment] of attachments.entries()) {
    const chip = document.createElement("div");
    chip.className = "attachment-chip";
    const name = document.createElement("span");
    name.textContent = `${attachment.type === "image" ? "▧" : "▤"} ${attachment.name}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${attachment.name}`);
    remove.addEventListener("click", () => {
      attachments.splice(index, 1);
      renderAttachments();
    });
    chip.append(name, remove);
    attachmentList.append(chip);
  }
}

async function loadModels() {
  const status = document.getElementById("connection-status");
  const dot = document.getElementById("status-dot");
  try {
    const response = await fetch("/api/models");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load models.");
    const models = data.models || [];
    modelSelect.replaceChildren();
    if (!models.length) {
      modelSelect.add(new Option("No models found", ""));
      status.textContent = "No Ollama models found";
      dot.classList.remove("online");
      return;
    }
    for (const model of models) {
      modelSelect.add(new Option(model.name, model.name));
    }
    status.textContent = "Ollama is ready";
    dot.classList.add("online");
  } catch (error) {
    modelSelect.replaceChildren(new Option("Ollama unavailable", ""));
    status.textContent = "Ollama is offline";
    dot.classList.remove("online");
    showToast(error.message);
  }
}

async function addFile(file) {
  const form = new FormData();
  form.append("file", file);
  try {
    const response = await fetch("/api/upload", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Upload failed.");
    attachments.push(data);
    renderAttachments();
  } catch (error) {
    showToast(error.message);
  }
}

function getModelMessages(chat, latest) {
  const history = chat.messages.slice(0, -2).slice(-48).map(({ role, content }) => ({ role, content }));
  const message = { role: "user", content: latest.content };
  const textFiles = latest.attachments.filter(item => item.type === "text");
  const images = latest.attachments.filter(item => item.type === "image");
  if (textFiles.length) {
    message.content += "\n\n" + textFiles.map(file =>
      `--- File: ${file.name} ---\n${file.content}\n--- End of ${file.name} ---`
    ).join("\n\n");
  }
  if (images.length) message.images = images.map(file => file.content);
  return [...history, message];
}

async function sendMessage() {
  const text = promptEl.value.trim();
  if ((!text && !attachments.length) || isSending) return;
  if (!modelSelect.value) {
    showToast("Start Ollama and select a model first.");
    return;
  }

  const files = attachments;
  const displayContent = text || (files.length === 1 ? `Please look at ${files[0].name}.` : "Please look at the attached files.");
  attachments = [];
  renderAttachments();
  promptEl.value = "";
  promptEl.style.height = "auto";

  let chat = activeChat();
  if (!chat) {
    chat = { id: createConversationId(), title: displayContent.slice(0, 40), messages: [] };
    conversations.unshift(chat);
    activeId = chat.id;
  }
  const userMessage = {
    role: "user",
    content: displayContent,
    displayContent,
    attachments: files.map(({ name, type }) => ({ name, type })),
  };
  chat.messages.push(userMessage);
  const assistantMessage = { role: "assistant", content: "" };
  chat.messages.push(assistantMessage);
  isSending = true;
  sendButton.disabled = true;
  renderChat();
  renderHistory();
  saveConversations();

  const assistantRow = document.createElement("article");
  assistantRow.className = "message assistant";
  const assistantBody = document.createElement("div");
  assistantBody.className = "message-content";
  const label = document.createElement("span");
  label.className = "message-label";
  label.textContent = "OLLAMA";
  assistantBody.append(label);
  assistantRow.append(assistantBody);
  messagesEl.append(assistantRow);

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelSelect.value,
        messages: getModelMessages(chat, userMessage),
        web_search: webSearchEnabled,
      }),
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || "The chat request failed.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    if (response.headers.get("content-type")?.includes("text/event-stream")) {
      const progress = document.createElement("span");
      progress.className = "message-status";
      assistantBody.append(progress);
      let buffer = "";
      const handleEvent = eventText => {
        let eventName = "message";
        const data = [];
        for (const line of eventText.split(/\r?\n/)) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          if (line.startsWith("data:")) data.push(line.slice(5).trim());
        }
        if (!data.length) return;
        let eventData;
        try {
          eventData = JSON.parse(data.join("\n"));
        } catch {
          return;
        }
        if (eventName === "status") {
          progress.textContent = eventData.message || "";
        } else if (eventName === "warning") {
          assistantMessage.warnings ||= [];
          assistantMessage.warnings.push(eventData.message);
        } else if (eventName === "sources") {
          assistantMessage.sources = (eventData.sources || [])
            .map(({ title, url }) => ({ title, url }));
        } else if (eventName === "delta") {
          assistantMessage.content += eventData.text || "";
          progress.textContent = "";
          assistantBody.replaceChildren(label);
          renderAssistantText(assistantBody, assistantMessage.content);
          assistantBody.append(progress);
          progress.textContent = "Writing response…";
        } else if (eventName === "error") {
          assistantMessage.warnings ||= [];
          assistantMessage.warnings.push(eventData.message);
          progress.textContent = "";
        } else if (eventName === "done") {
          progress.textContent = "";
        }
        messagesEl.scrollTop = messagesEl.scrollHeight;
      };
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || "";
        for (const eventText of events) handleEvent(eventText);
        if (done) break;
      }
      if (buffer.trim()) handleEvent(buffer);
    } else {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        assistantMessage.content += decoder.decode(value, { stream: true });
        assistantBody.replaceChildren(label);
        renderAssistantText(assistantBody, assistantMessage.content);
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
      assistantMessage.content += decoder.decode();
    }
    if (!assistantMessage.content && !assistantMessage.warnings?.length) {
      assistantMessage.content = "The model returned an empty response.";
    }
  } catch (error) {
    assistantMessage.content = assistantMessage.content
      ? `${assistantMessage.content}\n\n${error.message}`
      : `Unable to get a response: ${error.message}`;
  } finally {
    isSending = false;
    sendButton.disabled = false;
    renderChat();
    saveConversations();
    promptEl.focus();
  }
}

function closeSidebar() {
  document.getElementById("sidebar").classList.remove("open");
}

document.getElementById("new-chat").addEventListener("click", newChat);
document.getElementById("send-button").addEventListener("click", sendMessage);
document.getElementById("attach-button").addEventListener("click", () => fileInput.click());
document.getElementById("open-sidebar").addEventListener("click", () => document.getElementById("sidebar").classList.add("open"));
document.getElementById("close-sidebar").addEventListener("click", closeSidebar);
const settingsDialog = document.getElementById("settings-dialog");
const webSearchToggle = document.getElementById("web-search-toggle");
webSearchToggle.checked = webSearchEnabled;
document.getElementById("settings-button").addEventListener("click", () => settingsDialog.showModal());
document.getElementById("settings-close").addEventListener("click", () => settingsDialog.close());
document.getElementById("settings-done").addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("click", event => {
  if (event.target === settingsDialog) settingsDialog.close();
});
webSearchToggle.addEventListener("change", () => {
  webSearchEnabled = webSearchToggle.checked;
  try {
    localStorage.setItem(WEB_SEARCH_KEY, String(webSearchEnabled));
  } catch {
    showToast("This setting could not be saved in this browser.");
  }
});
fetch("/api/settings")
  .then(response => response.json())
  .then(data => {
    const availability = document.getElementById("web-search-availability");
    if (data.web_search_available) {
      availability.textContent = "Ready — Ollama API key is configured.";
      availability.classList.remove("unavailable");
    } else {
      availability.textContent = "Unavailable — set OLLAMA_API_KEY on the server to enable this tool.";
      availability.classList.add("unavailable");
      webSearchToggle.disabled = true;
      webSearchToggle.checked = false;
      webSearchEnabled = false;
    }
  })
  .catch(() => {
    const availability = document.getElementById("web-search-availability");
    availability.textContent = "Could not check web search availability.";
    availability.classList.add("unavailable");
    webSearchToggle.disabled = true;
    webSearchToggle.checked = false;
    webSearchEnabled = false;
  });
fileInput.addEventListener("change", async () => {
  for (const file of fileInput.files) await addFile(file);
  fileInput.value = "";
});
promptEl.addEventListener("input", () => {
  promptEl.style.height = "auto";
  promptEl.style.height = `${Math.min(promptEl.scrollHeight, 170)}px`;
});
promptEl.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});
document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    promptEl.value = button.dataset.prompt;
    promptEl.focus();
    promptEl.dispatchEvent(new Event("input"));
  });
});
document.addEventListener("keydown", event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    newChat();
  }
});

renderHistory();
renderChat();
loadModels();
