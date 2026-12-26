import io
import json
import subprocess
import tempfile
import unittest
import urllib.error
from pathlib import Path

from spark_core import (
    DEFAULT_CONFIG,
    INSTRUCTION,
    build_completions_url,
    extract_completion_text,
    load_config,
    normalize_base_url,
    normalize_config,
    polish_prompt,
    read_clipboard,
    save_config,
    write_clipboard,
)


class _DummyResponse:
    def __init__(self, payload: str):
        self._payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return self._payload.encode("utf-8")


class SparkDesktopCoreTest(unittest.TestCase):
    def test_instruction_matches_alma_main_and_extension(self):
        root = Path(__file__).resolve().parent.parent
        main_src = (root / "main.mjs").read_text(encoding="utf-8")
        ext_src = (root / "extension" / "core.mjs").read_text(encoding="utf-8")
        self.assertIn(INSTRUCTION, main_src)
        self.assertIn(INSTRUCTION, ext_src)

    def test_url_and_config_normalization(self):
        self.assertEqual(normalize_base_url("http://127.0.0.1:3425/v1/"), "http://127.0.0.1:3425/v1")
        self.assertEqual(
            build_completions_url("http://127.0.0.1:3425/v1"),
            "http://127.0.0.1:3425/v1/chat/completions",
        )
        self.assertEqual(
            build_completions_url("https://api.example.com/v1/chat/completions"),
            "https://api.example.com/v1/chat/completions",
        )
        with self.assertRaises(ValueError):
            normalize_base_url("file:///etc/passwd")
        cfg = normalize_config({"backend": "invalid", "timeout_sec": 9999, "model": "  "})
        self.assertEqual(cfg["backend"], DEFAULT_CONFIG["backend"])
        self.assertEqual(cfg["timeout_sec"], DEFAULT_CONFIG["timeout_sec"])
        self.assertEqual(cfg["model"], DEFAULT_CONFIG["model"])

    def test_save_and_load_config(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "config.json"
            saved = save_config(
                {"backend": "codex", "api_base_url": "http://127.0.0.1:3425/v1/", "model": "gpt-6.3-astra"},
                path=path,
            )
            self.assertEqual(saved["backend"], "codex")
            loaded = load_config(path=path)
            self.assertEqual(loaded["api_base_url"], "http://127.0.0.1:3425/v1")
            self.assertEqual(loaded["model"], "gpt-6.3-astra")

    def test_extract_completion_text(self):
        self.assertEqual(extract_completion_text({"choices": [{"message": {"content": " 改写后 "}}]}), "改写后")
        self.assertEqual(
            extract_completion_text({"choices": [{"message": {"content": [{"type": "text", "text": "A"}, {"text": "B"}]}}]}),
            "AB",
        )
        with self.assertRaises(ValueError):
            extract_completion_text({"choices": []})

    def test_polish_openai_success_and_http_error(self):
        seen = {}

        def ok_opener(req, timeout=0):
            seen["url"] = req.full_url
            seen["auth"] = req.headers.get("Authorization")
            seen["timeout"] = timeout
            body = json.loads(req.data.decode("utf-8"))
            self.assertEqual(body["messages"][0]["content"], INSTRUCTION)
            return _DummyResponse(json.dumps({"choices": [{"message": {"content": "请撰写200字通知。"}}]}))

        out = polish_prompt(
            "帮我写通知",
            {"backend": "openai-compatible", "api_base_url": "https://api.example.com/v1", "api_key": "k", "model": "m1"},
            opener=ok_opener,
        )
        self.assertEqual(out, "请撰写200字通知。")
        self.assertEqual(seen["url"], "https://api.example.com/v1/chat/completions")
        self.assertEqual(seen["auth"], "Bearer k")

        def err_opener(_req, timeout=0):
            raise urllib.error.HTTPError(
                "https://api.example.com/v1/chat/completions",
                429,
                "Too Many Requests",
                {},
                io.BytesIO(json.dumps({"error": {"message": "rate limit"}}).encode("utf-8")),
            )

        with self.assertRaisesRegex(RuntimeError, r"HTTP 429: rate limit"):
            polish_prompt("原文", {"backend": "openai-compatible"}, opener=err_opener)

    def test_polish_codex_success_and_invalid_model(self):
        def ok_runner(args, **kwargs):
            self.assertIn("read-only", args)
            self.assertIn("--ephemeral", args)
            self.assertIn("-m", args)
            self.assertIn("gpt-6.3-astra", args)
            return subprocess.CompletedProcess(args, 0, stdout="优化后的指令\n", stderr="")

        out = polish_prompt("帮我写个脚本", {"backend": "codex", "model": "gpt-6.3-astra"}, runner=ok_runner)
        self.assertEqual(out, "优化后的指令")

        with self.assertRaises(ValueError):
            polish_prompt("原文", {"backend": "codex", "model": "bad model!"}, runner=ok_runner)

    def test_clipboard_wayland_and_xclip_fallback(self):
        def only_wl(name):
            return "/usr/bin/wl-paste" if name in ("wl-paste", "wl-copy") else None

        def wl_runner(args, **kwargs):
            if args[0] == "wl-paste":
                return subprocess.CompletedProcess(args, 0, stdout="剪贴板内容", stderr="")
            return subprocess.CompletedProcess(args, 0, stdout="", stderr="")

        self.assertEqual(read_clipboard(which=only_wl, runner=wl_runner), "剪贴板内容")
        self.assertTrue(write_clipboard("新内容", which=only_wl, runner=wl_runner))

        def only_xclip(name):
            return "/usr/bin/xclip" if name == "xclip" else None

        def x_runner(args, **kwargs):
            self.assertEqual(args[0], "xclip")
            return subprocess.CompletedProcess(args, 0, stdout="X11内容", stderr="")

        self.assertEqual(read_clipboard(which=only_xclip, runner=x_runner), "X11内容")
        self.assertTrue(write_clipboard("新内容", which=only_xclip, runner=x_runner))


if __name__ == "__main__":
    unittest.main()
