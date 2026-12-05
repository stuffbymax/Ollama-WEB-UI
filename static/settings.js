const WEB_SEARCH_KEY = "ollama-chat-web-search-v1";
const webSearchToggle = document.getElementById("web-search-toggle");
const availability = document.getElementById("web-search-availability");

try {
  webSearchToggle.checked = localStorage.getItem(WEB_SEARCH_KEY) === "true";
} catch {
  availability.textContent = "Browser storage is unavailable; this preference cannot be saved.";
  availability.classList.add("unavailable");
  webSearchToggle.disabled = true;
}

webSearchToggle.addEventListener("change", () => {
  try {
    localStorage.setItem(WEB_SEARCH_KEY, String(webSearchToggle.checked));
  } catch {
    availability.textContent = "Could not save this setting in browser storage.";
    availability.classList.add("unavailable");
  }
});

fetch("/api/settings")
  .then(response => {
    if (!response.ok) throw new Error("Could not check web search availability.");
    return response.json();
  })
  .then(data => {
    if (data.web_search_available) {
      availability.textContent = "Ready — Ollama API key is configured.";
      availability.classList.remove("unavailable");
      return;
    }

    availability.textContent = "Unavailable — set OLLAMA_API_KEY on the server to enable this tool.";
    availability.classList.add("unavailable");
    webSearchToggle.checked = false;
    webSearchToggle.disabled = true;
  })
  .catch(() => {
    availability.textContent = "Could not check web search availability.";
    availability.classList.add("unavailable");
    webSearchToggle.checked = false;
    webSearchToggle.disabled = true;
  });
