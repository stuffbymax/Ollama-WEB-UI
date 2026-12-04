# Ollama Chat

A lightweight, local-first chat interface for Ollama built with Python, Flask, and Flask-Cors. It includes a responsive chat UI, model selection, browser-local conversation history, streamed responses, and text/image attachments.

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


Open [http://127.0.0.1:5000](http://127.0.0.1:5000). To use a different Ollama server, set `OLLAMA_URL` before starting the app. To allow other browser origins, set `CORS_ORIGINS` to a comma-separated list.

Text and image files are processed in memory and are not saved to disk. Text attachments are UTF-8 files up to 10 MB; images support PNG, JPEG, and WebP. Image understanding depends on the selected Ollama model supporting images. Conversation history is stored in the current browser's local storage.

## Tests

```powershell
python -m unittest discover -s tests
```
