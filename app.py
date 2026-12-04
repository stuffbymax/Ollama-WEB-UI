import base64
import json
import os
from pathlib import Path

import requests
from flask import Flask, Response, jsonify, render_template, request
from flask_cors import CORS

TEXT_EXTENSIONS = {
    ".c", ".cfg", ".cpp", ".css", ".csv", ".go", ".h", ".html", ".ini",
    ".java", ".js", ".json", ".log", ".md", ".py", ".rb", ".rs", ".sh",
    ".sql", ".toml", ".ts", ".tsx", ".txt", ".xml", ".yaml", ".yml",
}
IMAGE_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434").rstrip("/")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES * 2 + 1024 * 1024
allowed_origins = os.environ.get(
    "CORS_ORIGINS", "http://localhost:5000,http://127.0.0.1:5000"
).split(",")
CORS(app, resources={r"/api/*": {"origins": allowed_origins}})


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/models")
def models():
    try:
        response = requests.get(f"{OLLAMA_URL}/api/tags", timeout=5)
        response.raise_for_status()
        return jsonify(response.json())
    except requests.RequestException as error:
        return jsonify({"error": f"Could not connect to Ollama: {error}"}), 502
    except ValueError:
        return jsonify({"error": "Ollama returned an invalid model list."}), 502


@app.post("/api/upload")
def upload():
    file = request.files.get("file")
    if file is None or not file.filename:
        return jsonify({"error": "Choose a file to upload."}), 400

    extension = Path(file.filename).suffix.lower()
    if extension not in TEXT_EXTENSIONS and extension not in IMAGE_TYPES:
        return jsonify({"error": "That file type is not supported."}), 400

    data = file.stream.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        return jsonify({"error": "Files must be 10 MB or smaller."}), 413
    if not data:
        return jsonify({"error": "The selected file is empty."}), 400

    result = {"name": Path(file.filename).name}
    if extension in IMAGE_TYPES:
        result.update(type="image", mime_type=IMAGE_TYPES[extension],
                      content=base64.b64encode(data).decode("ascii"))
    else:
        try:
            content = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            return jsonify({"error": "Text files must use UTF-8 encoding."}), 400
        result.update(type="text", content=content)
    return jsonify(result)


@app.post("/api/chat")
def chat():
    payload = request.get_json(silent=True) or {}
    if not isinstance(payload, dict):
        return jsonify({"error": "The request body must be a JSON object."}), 400
    model = payload.get("model")
    messages = payload.get("messages")
    if not isinstance(model, str) or not model.strip():
        return jsonify({"error": "Select an Ollama model."}), 400
    if not isinstance(messages, list) or not messages or len(messages) > 50:
        return jsonify({"error": "A conversation with 1 to 50 messages is required."}), 400

    safe_messages = []
    for message in messages:
        if not isinstance(message, dict) or message.get("role") not in {"user", "assistant"}:
            return jsonify({"error": "Messages must have a user or assistant role."}), 400
        content = message.get("content")
        if not isinstance(content, str) or len(content) > 100_000:
            return jsonify({"error": "Each message must contain at most 100,000 characters."}), 400
        safe_message = {"role": message["role"], "content": content}
        images = message.get("images", [])
        if not isinstance(images, list) or any(
            not isinstance(image, str) or len(image) > MAX_UPLOAD_BYTES * 2
            for image in images
        ):
            return jsonify({"error": "Invalid image attachment."}), 400
        if images:
            safe_message["images"] = images
        safe_messages.append(safe_message)

    try:
        upstream = requests.post(
            f"{OLLAMA_URL}/api/chat",
            json={"model": model, "messages": safe_messages, "stream": True},
            stream=True,
            timeout=(10, None),
        )
    except requests.RequestException as error:
        return jsonify({"error": f"Could not connect to Ollama: {error}"}), 502

    if not upstream.ok:
        detail = upstream.text[:500]
        upstream.close()
        return jsonify({"error": f"Ollama error ({upstream.status_code}): {detail}"}), 502

    def generate():
        try:
            for line in upstream.iter_lines():
                if not line:
                    continue
                try:
                    item = json.loads(line)
                except (json.JSONDecodeError, UnicodeDecodeError):
                    yield "\n[Could not read a response from Ollama.]"
                    break
                if not isinstance(item, dict):
                    yield "\n[Ollama returned an invalid response.]"
                    break
                message = item.get("message")
                text = message.get("content", "") if isinstance(message, dict) else ""
                if text:
                    yield text
                if item.get("error"):
                    yield f"\n[Ollama error: {item['error']}]"
        except requests.RequestException as error:
            yield f"\n[Connection to Ollama was interrupted: {error}]"
        finally:
            upstream.close()

    return Response(generate(), mimetype="text/plain; charset=utf-8",
                    headers={"X-Content-Type-Options": "nosniff"})


@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"error": "Files must be 10 MB or smaller."}), 413


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", "5000")), debug=False)
