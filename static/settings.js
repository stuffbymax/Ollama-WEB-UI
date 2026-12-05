const WEB_SEARCH_KEY = "ollama-chat-web-search-v1";
const webSearchToggle = document.getElementById("web-search-toggle");
const availability = document.getElementById("web-search-availability");
const keyForm = document.getElementById("web-key-form");
const keyInput = document.getElementById("web-api-key");
const keyStatus = document.getElementById("web-key-status");
const saveButton = keyForm.querySelector("button[type=submit]");
const keyWarning = document.getElementById("web-key-warning");
const searchNote = document.getElementById("web-search-note");
const footerNote = document.getElementById("settings-footer-note");

let browserStorageAvailable = true;
try {
  webSearchToggle.checked = localStorage.getItem(WEB_SEARCH_KEY) === "true";
} catch {
  browserStorageAvailable = false;
  availability.textContent = "Browser storage is unavailable; this preference cannot be saved.";
  availability.classList.add("unavailable");
  webSearchToggle.disabled = true;
}

webSearchToggle.addEventListener("change", () => {
  try {
    localStorage.setItem(WEB_SEARCH_KEY, String(webSearchToggle.checked));
  } catch {
    availability.textContent = "Could not save this preference in browser storage.";
    availability.classList.add("unavailable");
    webSearchToggle.checked = false;
    webSearchToggle.disabled = true;
  }
});

keyForm.addEventListener("submit", async event => {
  event.preventDefault();
  keyStatus.textContent = "Validating key with Ollama…";
  keyStatus.classList.remove("error");
  saveButton.disabled = true;

  try {
    const response = await fetch(keyForm.action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: keyInput.value }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not validate this key.");
    availability.textContent = "Key verified and held in server memory.";
    availability.classList.remove("unavailable");
    webSearchToggle.disabled = !browserStorageAvailable;
    keyStatus.textContent = "Key verified. It was not saved in this browser.";
  } catch (error) {
    keyStatus.textContent = error.message;
    keyStatus.classList.add("error");
  } finally {
    keyInput.value = "";
    saveButton.disabled = false;
  }
});

function applyAvailability(data) {
  const provider = data.web_search_provider;
  const available = data.web_search_available === true;
  keyForm.hidden = provider !== "ollama";
  keyWarning.hidden = provider !== "ollama";

  if (provider === "searxng") {
    searchNote.textContent = "The search preference is saved in this browser. Flask reads up to two result pages from SearXNG; no Ollama web API key is needed.";
    footerNote.textContent = "Search requests go to the SearXNG service configured on the Flask server.";
    availability.textContent = available
      ? "SearXNG is configured. Its connection will be tested when you search."
      : "Set SEARXNG_URL on the Flask server to enable SearXNG.";
  } else if (provider === "ollama") {
    searchNote.textContent = "The search preference is saved in this browser. The API key is held in server memory and is not saved to disk or sent back to the browser.";
    footerNote.textContent = "The key is cleared when Flask restarts unless supplied through the server environment.";
    availability.textContent = available
      ? "An Ollama key is configured. Enter one above to verify or replace it."
      : "No API key configured. Enter one above to enable web search.";
  } else {
    searchNote.textContent = "Select a supported web-search provider in the Flask server environment.";
    footerNote.textContent = "Supported providers: Ollama and SearXNG.";
    availability.textContent = "The configured web-search provider is not supported.";
  }

  availability.classList.toggle("unavailable", !available);
  if (!available) webSearchToggle.checked = false;
  webSearchToggle.disabled = !available || !browserStorageAvailable;
}

fetch("/api/settings")
  .then(response => {
    if (!response.ok) throw new Error("Could not check web search availability.");
    return response.json();
  })
  .then(applyAvailability)
  .catch(() => {
    availability.textContent = "Could not check web search availability.";
    availability.classList.add("unavailable");
    webSearchToggle.checked = false;
    webSearchToggle.disabled = true;
  });
