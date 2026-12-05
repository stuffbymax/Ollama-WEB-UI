import io
import os
import unittest
from unittest.mock import Mock, patch

import app


class OllamaWebUITests(unittest.TestCase):
    def setUp(self):
        app.WEB_API_KEY_OVERRIDE = None
        self.client = app.app.test_client()

    def test_homepage_serves_chat_ui(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Message your model", response.data)

    def test_settings_page_shows_web_search_controls(self):
        response = self.client.get("/settings")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Web search & browsing", response.data)
        self.assertIn(b"Back to chat", response.data)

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

    def test_chat_rejects_invalid_web_search_setting(self):
        response = self.client.post(
            "/api/chat",
            json={"model": "qwen2.5:0.5b", "messages": [{"role": "user", "content": "Hi"}],
                  "web_search": "yes"},
        )
        self.assertEqual(response.status_code, 400)

    def test_web_search_requires_server_api_key(self):
        with patch.dict(os.environ, {}, clear=True):
            response = self.client.post(
                "/api/chat",
                json={"model": "qwen2.5:0.5b", "messages": [{"role": "user", "content": "News"}],
                      "web_search": True},
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn("OLLAMA_API_KEY", response.json["error"])

    def test_settings_reports_availability_without_returning_api_key(self):
        secret = "not-for-the-browser"
        with patch.dict(os.environ, {
            "OLLAMA_API_KEY": secret,
            "WEB_SEARCH_PROVIDER": "ollama",
        }):
            response = self.client.get("/api/settings")
        self.assertEqual(response.json, {
            "web_search_available": True,
            "web_search_provider": "ollama",
        })
        self.assertNotIn(secret, response.get_data(as_text=True))

    @patch("app._web_api_request", return_value={"results": []})
    def test_settings_accepts_validated_key_without_returning_it(self, validate):
        secret = "valid-test-key"
        response = self.client.post(
            "/api/settings/web-key",
            json={"api_key": secret},
            headers={"Origin": "http://localhost"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {
            "web_search_available": True,
            "web_search_provider": "ollama",
        })
        self.assertNotIn(secret, response.get_data(as_text=True))
        self.assertEqual(app._web_api_key(), secret)
        validate.assert_called_once()

    @patch("app._web_api_request")
    def test_settings_rejects_invalid_key_without_replacing_current_key(self, validate):
        app.WEB_API_KEY_OVERRIDE = "existing-valid-key"
        error = app.requests.HTTPError("unauthorized", response=Mock(status_code=401))
        validate.side_effect = error
        response = self.client.post(
            "/api/settings/web-key",
            json={"api_key": "invalid-key"},
            headers={"Origin": "http://localhost"},
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(app._web_api_key(), "existing-valid-key")

    @patch("app._web_api_request")
    def test_settings_surfaces_sanitized_402_detail(self, validate):
        api_key = "private-test-key"
        error = app.requests.HTTPError(
            "payment required",
            response=Mock(
                status_code=402,
                json=Mock(return_value={"error": f"account issue: {api_key}"}),
            ),
        )
        validate.side_effect = error
        response = self.client.post(
            "/api/settings/web-key",
            json={"api_key": api_key},
            headers={"Origin": "http://localhost"},
        )
        self.assertEqual(response.status_code, 402)
        self.assertIn("account issue", response.json["error"])
        self.assertNotIn(api_key, response.get_data(as_text=True))

    @patch("app._web_api_request")
    def test_settings_rejects_cross_origin_key_updates(self, validate):
        response = self.client.post(
            "/api/settings/web-key",
            json={"api_key": "test-key"},
            headers={"Origin": "http://attacker.example"},
        )
        self.assertEqual(response.status_code, 403)
        validate.assert_not_called()

    def test_blocks_private_and_non_https_web_urls(self):
        self.assertFalse(app._is_safe_web_url("https://127.0.0.1/admin"))
        self.assertFalse(app._is_safe_web_url("http://example.com"))
        self.assertFalse(app._is_safe_web_url("https://localhost"))

    @patch("app._is_safe_web_url", return_value=True)
    @patch("app.requests.get")
    def test_searxng_search_parses_safe_bounded_result_excerpts(self, get, _safe_url):
        upstream = Mock()
        upstream.status_code = 200
        upstream.json.return_value = {"results": [{
            "title": "Example <b>story</b>",
            "url": "https://example.com/story",
            "content": "  A&nbsp; useful <b>excerpt</b>.  ",
        }]}
        get.return_value = upstream
        with patch.dict(os.environ, {
            "WEB_SEARCH_PROVIDER": "searxng",
            "SEARXNG_URL": "http://127.0.0.1:8888",
        }):
            sources = app._search_web("latest news")

        self.assertEqual(sources, [{
            "title": "Example <b>story</b>",
            "url": "https://example.com/story",
            "content": "A useful excerpt .",
        }])
        self.assertEqual(get.call_args.args[0], "http://127.0.0.1:8888/search")
        self.assertEqual(get.call_args.kwargs["params"]["format"], "json")
        self.assertFalse(get.call_args.kwargs["allow_redirects"])

    @patch("app._request_public_page", return_value=(
        200,
        {"content-type": "text/html; charset=utf-8"},
        b"<html><body><h1>Article</h1><p>Useful text.</p><script>ignore me</script></body></html>",
    ))
    def test_searxng_fetch_extracts_text_and_discards_scripts(self, _request_page):
        source = {
            "title": "Article",
            "url": "https://example.com/article",
            "content": "Search snippet.",
        }
        app._fetch_searxng_source(source)
        self.assertEqual(source["content"], "Article Useful text.")

    @patch("app._request_public_page", return_value=(
        302,
        {"location": "http://127.0.0.1/admin"},
        b"",
    ))
    @patch("app._is_safe_web_url", return_value=False)
    def test_searxng_page_fetch_rejects_unsafe_redirect_targets(self, _safe_url, _request_page):
        source = {"url": "https://example.com/article", "content": "snippet"}
        with self.assertRaises(ValueError):
            app._fetch_searxng_source(source)

    @patch("app.requests.post")
    def test_chat_without_web_search_stays_on_local_ollama(self, post):
        upstream = Mock()
        upstream.ok = True
        upstream.iter_lines.return_value = [b'{"message":{"content":"Local."}}']
        post.return_value = upstream
        response = self.client.post(
            "/api/chat",
            json={"model": "qwen2.5:0.5b", "messages": [{"role": "user", "content": "Hi"}]},
        )
        self.assertEqual(response.mimetype, "text/plain")
        self.assertEqual(response.get_data(as_text=True), "Local.")
        self.assertTrue(post.call_args.args[0].startswith(app.OLLAMA_URL))

    @patch("app.socket.getaddrinfo", return_value=[
        (None, None, None, None, ("93.184.216.34", 443)),
    ])
    def test_accepts_public_https_web_url(self, _getaddrinfo):
        self.assertTrue(app._is_safe_web_url("https://example.com/article"))

    @patch("app.requests.post")
    def test_web_api_rejects_redirects_without_following_them(self, post):
        response = Mock()
        response.status_code = 302
        response.json.return_value = {}
        post.return_value = response
        with self.assertRaises(app.requests.HTTPError):
            app._web_api_request("web_search", "server-key", {"query": "test"})
        self.assertFalse(post.call_args.kwargs["allow_redirects"])

    @patch("app.requests.post")
    @patch("app._fetch_web_source")
    @patch("app._search_web")
    def test_web_chat_streams_sources_and_local_answer(self, search, fetch, post):
        search.return_value = [{
            "title": "Example article",
            "url": "https://example.com/article",
            "content": "A useful search snippet.",
        }]
        fetch.side_effect = lambda source, _key: source.update(content="Fetched article text.")
        upstream = Mock()
        upstream.ok = True
        upstream.iter_lines.return_value = [b'{"message":{"content":"Answer [1]."}}']
        post.return_value = upstream

        with patch.dict(os.environ, {"OLLAMA_API_KEY": "server-only-test-key"}):
            response = self.client.post(
                "/api/chat",
                json={"model": "qwen2.5:0.5b",
                      "messages": [{"role": "user", "content": "What happened today?"}],
                      "web_search": True},
            )

        self.assertEqual(response.status_code, 200)
        body = response.get_data(as_text=True)
        self.assertIn("event: status", body)
        self.assertIn("event: sources", body)
        self.assertIn("example.com/article", body)
        self.assertIn("Answer [1].", body)
        self.assertNotIn("server-only-test-key", body)
        sent_messages = post.call_args.kwargs["json"]["messages"]
        self.assertEqual(sent_messages[0]["role"], "system")
        self.assertIn("Fetched article text.", sent_messages[-1]["content"])

    @patch("app.requests.post")
    @patch("app._search_web", side_effect=app.requests.ConnectionError("offline"))
    def test_web_search_failure_falls_back_to_local_chat(self, _search, post):
        upstream = Mock()
        upstream.ok = True
        upstream.iter_lines.return_value = [b'{"message":{"content":"Local answer."}}']
        post.return_value = upstream
        with patch.dict(os.environ, {"OLLAMA_API_KEY": "server-only-test-key"}):
            response = self.client.post(
                "/api/chat",
                json={"model": "qwen2.5:0.5b",
                      "messages": [{"role": "user", "content": "Question"}],
                      "web_search": True},
            )
        body = response.get_data(as_text=True)
        self.assertIn("Web search failed", body)
        self.assertIn("Local answer.", body)

    @patch("app._fetch_searxng_source")
    @patch("app.requests.post")
    @patch("app._search_web", return_value=[{
        "title": "Local SearXNG result",
        "url": "https://example.com/result",
        "content": "Search excerpt.",
    }])
    def test_searxng_chat_needs_no_ollama_web_api_key(self, search, post, fetch):
        fetch.side_effect = lambda source: source.update(content="Fetched page text.")
        upstream = Mock()
        upstream.ok = True
        upstream.iter_lines.return_value = [b'{"message":{"content":"Answer [1]."}}']
        post.return_value = upstream
        with patch.dict(os.environ, {
            "WEB_SEARCH_PROVIDER": "searxng",
            "SEARXNG_URL": "http://127.0.0.1:8888",
        }, clear=True):
            response = self.client.post(
                "/api/chat",
                json={"model": "qwen2.5:0.5b",
                      "messages": [{"role": "user", "content": "What is new?"}],
                      "web_search": True},
            )

        self.assertEqual(response.status_code, 200)
        body = response.get_data(as_text=True)
        self.assertIn("SearXNG", body)
        self.assertIn("Answer [1].", body)
        search.assert_called_once()
        fetch.assert_called_once()
        sent_messages = post.call_args.kwargs["json"]["messages"]
        self.assertEqual(sent_messages[0]["role"], "system")
        self.assertIn("Fetched page text.", sent_messages[-1]["content"])

    @patch("app.requests.get")
    def test_models_returns_ollama_model_list(self, get):
        get.return_value.json.return_value = {"models": [{"name": "llama3"}]}
        get.return_value.raise_for_status.return_value = None
        response = self.client.get("/api/models")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["models"][0]["name"], "llama3")


if __name__ == "__main__":
    unittest.main()
