# Ollama Chat

A lightweight, local-first chat interface for Ollama built with Python, Flask, and Flask-Cors. It includes a responsive chat UI, model selection, browser-local conversation history, streamed responses, and text/image attachments.

Web search and browsing are optional tools on the separate **Settings** page at `/settings`. They use Ollama's [Web Search](https://docs.ollama.com/capabilities/web-search) and Web Fetch APIs; the selected local model answers using a small, bounded set of search results and fetched pages. The orchestration does not rely on model tool-calling support, so it also works with smaller models such as Qwen2.5 0.5B. Without results, the app continues with a local-only answer and shows a warning. Normal chat remains local when the setting is off.

## Requirements

- Python 3.9+
- [Ollama](https://ollama.com/download) running locally with at least one model pulled

## Run

windows PowerShell:
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
ollama pull llama3.2
python app.py
```

windows cmd:
```bat
python -m venv .venv
.venv\Scripts\activate.bat
python -m pip install -r requirements.txt
ollama pull llama3.2
python app.py
```

linux/macOS (bash):
```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
ollama pull llama3.2
python3 app.py
```

linux/macOS (fish):
```fish
python3 -m venv .venv
source .venv/bin/activate.fish
python3 -m pip install -r requirements.txt
ollama pull llama3.2
python3 app.py
```

linux/macOS (zsh):
```zsh
python3 -m venv .venv
source .venv/bin/activate.zsh
python3 -m pip install -r requirements.txt
ollama pull llama3.2
python3 app.py
```


Open [http://192.168.1.245:5008](http://192.168.1.245:5008). To use a different Ollama server, set `OLLAMA_URL` before starting the app. To allow other browser origins, set `CORS_ORIGINS` to a comma-separated list.

To enable web search, create an API key in [Ollama account settings](https://ollama.com/settings/keys) and set `OLLAMA_API_KEY` in the environment where Flask runs. The key stays on the server and is never sent to the browser. For example, in PowerShell, set it in the same terminal before starting Flask:

```powershell
$env:OLLAMA_API_KEY = "your-ollama-api-key"
python app.py
```

In bash, use `export OLLAMA_API_KEY="your-ollama-api-key"` before starting the app. The search toggle is stored in this browser; the key itself is not stored by the app. Searches send the latest question to Ollama's web API. The server validates result URLs as public HTTPS hosts, fetches at most two pages sequentially, and bounds the research text passed to the model. Web content is treated as untrusted reference material; it cannot invoke additional tools.

Text and image files are processed in memory and are not saved to disk. Text attachments are UTF-8 files up to 10 MB; images support PNG, JPEG, and WebP. Image understanding depends on the selected Ollama model supporting images. Conversation history is stored in the current browser's local storage.

## Tests

```powershell
python -m unittest discover -s tests
```
