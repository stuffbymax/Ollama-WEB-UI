import io
import unittest
from unittest.mock import patch

import app


class OllamaWebUITests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()

    def test_homepage_serves_chat_ui(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Message your model", response.data)

    def test_rejects_unsupported_upload(self):
        response = self.client.post(
            "/api/upload",
            data={"file": (io.BytesIO(b"data"), "payload.exe")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("not supported", response.json["error"])

    def test_upload_returns_text_without_saving_it(self):
        response = self.client.post(
            "/api/upload",
            data={"file": (io.BytesIO(b"hello"), "notes.txt")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["content"], "hello")
        self.assertEqual(response.json["type"], "text")

    def test_chat_rejects_empty_conversation(self):
        response = self.client.post("/api/chat", json={"model": "llama3", "messages": []})
        self.assertEqual(response.status_code, 400)

    def test_chat_rejects_non_object_json(self):
        response = self.client.post("/api/chat", json=[])
        self.assertEqual(response.status_code, 400)

    @patch("app.requests.get")
    def test_models_returns_ollama_model_list(self, get):
        get.return_value.json.return_value = {"models": [{"name": "llama3"}]}
        get.return_value.raise_for_status.return_value = None
        response = self.client.get("/api/models")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["models"][0]["name"], "llama3")


if __name__ == "__main__":
    unittest.main()
