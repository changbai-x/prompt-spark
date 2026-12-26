import io
import json
import subprocess
import tempfile
import unittest
import urllib.error
from pathlib import Path

from spark_core import (
    DEFAULT_CONFIG,
    DEFAULT_MODE,
    INSTRUCTION,
    PROMPT_MODES,
    build_completions_url,
    check_preserved_tokens,
    extract_completion_text,
    format_missing_warning,
    get_instruction,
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
    def test_instruction_matches_presets_alma_and_extension(self):
        root = Path(__file__).resolve().parent.parent
        presets = json.loads((root / "presets.json").read_text(encoding="utf-8"))
        self.assertEqual(presets["defaultMode"], DEFAULT_MODE)
        self.assertEqual(presets["modes"]["concise"]["instruction"], INSTRUCTION)
        self.assertIn("structured", PROMPT_MODES)
        self.assertIn("debug", PROMPT_MODES)
        main_src = (root / "main.mjs").read_text(encoding="utf-8")
        ext_src = (root / "extension" / "core.mjs").read_text(encoding="utf-8")
        self.assertIn(INSTRUCTION, main_src)
        self.assertIn(INSTRUCTION, ext_src)

    def test_get_instruction_fallback(self):
        self.assertEqual(get_instruction("concise"), INSTRUCTION)
        self.assertEqual(get_instruction("unknown-mode"), INSTRUCTION)
        self.assertIn("目标", get_instruction("structured"))
        self.assertIn("问题现象", get_instruction("debug"))

    def test_check_preserved_tokens_and_warning(self):
        orig = "请修复 https://example.com/a 中的 `foo_bar()` 在 v0.6.1 报 429 的问题"
        good = "请排查 https://example.com/a 里 `foo_bar()` 于 v0.6.1 触发 429 错误的原因。"
        missing = "请排查某个接口报错的原因。"
        self.assertFalse(check_preserved_tokens(orig, good)["has_missing"])
        self.assertEqual(format_missing_warning(check_preserved_tokens(orig, good)), "")

        res = check_preserved_tokens(orig, missing)
        self.assertTrue(res["has_missing"])
        self.assertIn("https://example.com/a", res["urls"])
        self.assertIn("foo_bar()", res["code"])
        self.assertIn("v0.6.1", res["numbers"])
        self.assertIn("429", res["numbers"])
        warn = format_missing_warning(res)
        self.assertIn("链接 1 项", warn)
        self.assertIn("foo_bar()", warn)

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
        cfg = normalize_config(
            {
                "backend": "invalid",
                "mode": "not-exists",
                "timeout_sec": 9999,
                "model": "  ",
                "orb_x": -10,
                "orb_y": "abc",
                "auto_polish": True,
            }
        )
        self.assertEqual(cfg["backend"], DEFAULT_CONFIG["backend"])
        self.assertEqual(cfg["mode"], DEFAULT_MODE)
        self.assertEqual(cfg["timeout_sec"], DEFAULT_CONFIG["timeout_sec"])
        self.assertEqual(cfg["model"], DEFAULT_CONFIG["model"])
        self.assertIsNone(cfg["orb_x"])
        self.assertIsNone(cfg["orb_y"])
        self.assertTrue(cfg["auto_polish"])

    def test_save_and_load_config(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "config.json"
            saved = save_config(
                {
                    "backend": "codex",
                    "mode": "structured",
                    "api_base_url": "http://127.0.0.1:3425/v1/",
                    "model": "gpt-6.3-astra",
                    "auto_polish": True,
                    "orb_x": 120,
                    "orb_y": 340,
                },
                path=path,
            )
            self.assertEqual(saved["backend"], "codex")
            loaded = load_config(path=path)
            self.assertEqual(loaded["api_base_url"], "http://127.0.0.1:3425/v1")
            self.assertEqual(loaded["mode"], "structured")
            self.assertEqual(loaded["model"], "gpt-6.3-astra")
            self.assertEqual(loaded["orb_x"], 120)
            self.assertEqual(loaded["orb_y"], 340)
            self.assertTrue(loaded["auto_polish"])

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
            self.assertEqual(body["messages"][0]["content"], get_instruction("debug"))
            return _DummyResponse(json.dumps({"choices": [{"message": {"content": "请撰写200字通知。"}}]}))

        out = polish_prompt(
            "帮我写通知",
            {
                "backend": "openai-compatible",
                "mode": "debug",
                "api_base_url": "https://api.example.com/v1",
                "api_key": "k",
                "model": "m1",
            },
            opener=ok_opener,
        )
        self.assertEqual(out, "请撰写200字通知。")
        self.assertEqual(seen["url"], "https://api.example.com/v1/chat/completions")
        self.assertEqual(seen["auth"], "Bearer k")

        def err_opener(_req, timeout=0):
            fp = io.BytesIO(json.dumps({"error": {"message": "rate limit"}}).encode("utf-8"))
            raise urllib.error.HTTPError(
                "https://api.example.com/v1/chat/completions",
                429,
                "Too Many Requests",
                {},
                fp,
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
