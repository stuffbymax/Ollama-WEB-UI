const WEB_SEARCH_KEY = "ollama-chat-web-search-v1";
const webSearchToggle = document.getElementById("web-search-toggle");
const availability = document.getElementById("web-search-availability");
const keyForm = document.getElementById("web-key-form");
const keyInput = document.getElementById("web-api-key");
const keyStatus = document.getElementById("web-key-status");
const saveButton = keyForm.querySelector("button[type=submit]");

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

fetch("/api/settings")
  .then(response => {
    if (!response.ok) throw new Error("Could not check web search availability.");
    return response.json();
  })
  .then(data => {
    if (data.web_search_available) {
      availability.textContent = "A key is configured. Enter one above to verify or replace it.";
      availability.classList.remove("unavailable");
      webSearchToggle.disabled = !browserStorageAvailable;
      return;
    }

    availability.textContent = "No API key configured. Enter one above to enable web search.";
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
