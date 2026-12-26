#!/usr/bin/env python3
"""Prompt Spark 桌面版（GTK3 置顶 ✦ 小星星 + 预览与剪贴板回写）。

零入侵设计：不修改任何第三方 AI 软件。
在任意软件（ChatGPT / Antigravity / ZCode / Alma / 微信 / 浏览器等）中，
选中或复制提示词后点击悬浮 ✦，即可按 AI 指令润色标准优化并回写剪贴板。
"""

from __future__ import annotations

import threading

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, GLib, Gtk

from spark_core import (
    format_error,
    load_config,
    polish_prompt,
    read_clipboard,
    save_config,
    write_clipboard,
)


class SettingsDialog(Gtk.Dialog):
    def __init__(self, parent: Gtk.Window, config: dict):
        super().__init__(title="Prompt Spark 桌面设置", transient_for=parent, flags=0)
        self.add_buttons(
            Gtk.STOCK_CANCEL,
            Gtk.ResponseType.CANCEL,
            Gtk.STOCK_SAVE,
            Gtk.ResponseType.OK,
        )
        self.set_default_size(380, -1)
        box = self.get_content_area()
        box.set_spacing(8)
        box.set_margin_top(12)
        box.set_margin_bottom(12)
        box.set_margin_start(14)
        box.set_margin_end(14)

        self.backend_combo = Gtk.ComboBoxText()
        self.backend_combo.append("openai-compatible", "OpenAI 兼容 API（如麦派 / Ollama）")
        self.backend_combo.append("codex", "本机 Codex CLI（codex exec）")
        self.backend_combo.set_active_id(config.get("backend", "openai-compatible"))

        self.url_entry = Gtk.Entry()
        self.url_entry.set_text(config.get("api_base_url", ""))
        self.model_entry = Gtk.Entry()
        self.model_entry.set_text(config.get("model", "auto"))
        self.key_entry = Gtk.Entry()
        self.key_entry.set_visibility(False)
        self.key_entry.set_text(config.get("api_key", ""))

        for label_text, widget in [
            ("润色后端", self.backend_combo),
            ("OpenAI 兼容 API 地址", self.url_entry),
            ("模型名称（codex 可填 auto 或具体模型）", self.model_entry),
            ("API Key（本机免密可留空）", self.key_entry),
        ]:
            lbl = Gtk.Label(label=label_text, xalign=0)
            box.pack_start(lbl, False, False, 0)
            box.pack_start(widget, False, False, 0)

        self.show_all()

    def read_values(self) -> dict:
        return {
            "backend": self.backend_combo.get_active_id() or "openai-compatible",
            "api_base_url": self.url_entry.get_text().strip(),
            "model": self.model_entry.get_text().strip() or "auto",
            "api_key": self.key_entry.get_text().strip(),
        }


class SparkPanel(Gtk.Window):
    def __init__(self, parent_orb: Gtk.Window):
        super().__init__(title="✦ Prompt Spark · AI 指令润色")
        self.parent_orb = parent_orb
        self.set_default_size(560, 460)
        self.set_position(Gtk.WindowPosition.CENTER)
        self.set_keep_above(True)
        self.config = load_config()
        self.busy = False

        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        root.set_margin_top(12)
        root.set_margin_bottom(12)
        root.set_margin_start(14)
        root.set_margin_end(14)
        self.add(root)

        top = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        title = Gtk.Label(label="原始提示词（自动读取选中/剪贴板，也可手动编辑）", xalign=0)
        top.pack_start(title, True, True, 0)
        settings_btn = Gtk.Button(label="设置")
        settings_btn.connect("clicked", self.on_settings)
        top.pack_end(settings_btn, False, False, 0)
        root.pack_start(top, False, False, 0)

        self.input_view = Gtk.TextView()
        self.input_view.set_wrap_mode(Gtk.WrapMode.WORD_CHAR)
        in_scroll = Gtk.ScrolledWindow()
        in_scroll.set_shadow_type(Gtk.ShadowType.IN)
        in_scroll.add(self.input_view)
        root.pack_start(in_scroll, True, True, 0)

        mid = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        self.status_label = Gtk.Label(label="专注优化 AI 指令：消除重复、理清目标与约束，不改原意。", xalign=0)
        mid.pack_start(self.status_label, True, True, 0)
        self.polish_btn = Gtk.Button(label="✦ 润色指令")
        self.polish_btn.connect("clicked", self.on_polish)
        mid.pack_end(self.polish_btn, False, False, 0)
        root.pack_start(mid, False, False, 0)

        out_label = Gtk.Label(label="润色结果", xalign=0)
        root.pack_start(out_label, False, False, 0)

        self.output_view = Gtk.TextView()
        self.output_view.set_wrap_mode(Gtk.WrapMode.WORD_CHAR)
        out_scroll = Gtk.ScrolledWindow()
        out_scroll.set_shadow_type(Gtk.ShadowType.IN)
        out_scroll.add(self.output_view)
        root.pack_start(out_scroll, True, True, 0)

        actions = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        close_btn = Gtk.Button(label="关闭")
        close_btn.connect("clicked", lambda *_: self.hide())
        copy_btn = Gtk.Button(label="复制结果到剪贴板")
        copy_btn.connect("clicked", self.on_copy)
        actions.pack_end(copy_btn, False, False, 0)
        actions.pack_end(close_btn, False, False, 0)
        root.pack_start(actions, False, False, 0)

        self.connect("delete-event", self._on_delete)

    def _on_delete(self, *_args):
        self.hide()
        return True

    def _get_text(self, view: Gtk.TextView) -> str:
        buf = view.get_buffer()
        return buf.get_text(buf.get_start_iter(), buf.get_end_iter(), True)

    def _set_text(self, view: Gtk.TextView, text: str) -> None:
        view.get_buffer().set_text(text)

    def open_with_clipboard(self) -> None:
        text = read_clipboard(primary=True) or read_clipboard(primary=False)
        if text:
            self._set_text(self.input_view, text)
            self.status_label.set_text("已读取当前选中/剪贴板内容，可点击「润色指令」。")
        else:
            self.status_label.set_text("未读到剪贴板文本，请粘贴要润色的 AI 指令。")
        self.show_all()
        self.present()

    def on_settings(self, *_args) -> None:
        dlg = SettingsDialog(self, self.config)
        if dlg.run() == Gtk.ResponseType.OK:
            try:
                self.config = save_config(dlg.read_values())
                self.status_label.set_text(f"已保存设置（后端：{self.config['backend']}，模型：{self.config['model']}）。")
            except Exception as exc:
                self.status_label.set_text(f"保存失败：{format_error(exc)}")
        dlg.destroy()

    def on_polish(self, *_args) -> None:
        if self.busy:
            self.status_label.set_text("正在润色中，请稍候…")
            return
        source = self._get_text(self.input_view)
        if not source.strip():
            self.status_label.set_text("请先输入或粘贴需要润色的 AI 指令。")
            return
        self.busy = True
        self.polish_btn.set_sensitive(False)
        self.status_label.set_text(f"正在调用 {self.config['backend']} / {self.config['model']} 润色…")

        cfg = dict(self.config)

        def worker() -> None:
            try:
                result = polish_prompt(source, cfg)
                GLib.idle_add(self._on_polish_done, source, result, None)
            except Exception as exc:
                GLib.idle_add(self._on_polish_done, source, "", exc)

        threading.Thread(target=worker, daemon=True).start()

    def _on_polish_done(self, source: str, result: str, err: Exception | None) -> bool:
        self.busy = False
        self.polish_btn.set_sensitive(True)
        if err is not None:
            self.status_label.set_text(f"润色失败：{format_error(err)}")
            return False
        self._set_text(self.output_view, result)
        if result.strip() == source.strip():
            self.status_label.set_text("润色结果与原文一致，无需替换。")
        else:
            self.status_label.set_text("润色完成，请确认后复制到剪贴板并粘贴回目标软件。")
        return False

    def on_copy(self, *_args) -> None:
        result = self._get_text(self.output_view).strip()
        if not result:
            self.status_label.set_text("当前没有可复制的润色结果。")
            return
        if write_clipboard(result):
            self.status_label.set_text("已复制到剪贴板，回到聊天框 Ctrl+V 粘贴即可。")
        else:
            self.status_label.set_text("写入剪贴板失败，请检查 wl-copy / xclip 是否可用。")


class SparkOrb(Gtk.Window):
    def __init__(self):
        super().__init__(type=Gtk.WindowType.TOPLEVEL)
        self.set_title("Prompt Spark")
        self.set_decorated(False)
        self.set_keep_above(True)
        self.set_skip_taskbar_hint(True)
        self.set_resizable(False)
        self.set_default_size(44, 44)
        self.panel = SparkPanel(self)

        css = Gtk.CssProvider()
        css.load_from_data(
            b"""
            window { background: transparent; }
            button.spark-orb {
                border-radius: 9999px;
                min-width: 40px;
                min-height: 40px;
                background: #111827;
                color: #f9fafb;
                font-size: 18px;
                border: 1px solid rgba(255,255,255,0.28);
            }
            button.spark-orb:hover { background: #1f2937; }
            """
        )
        Gtk.StyleContext.add_provider_for_screen(
            Gdk.Screen.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        )

        btn = Gtk.Button(label="✦")
        btn.get_style_context().add_class("spark-orb")
        btn.set_tooltip_text("Prompt Spark：点击读取剪贴板并润色 AI 指令")
        btn.connect("clicked", lambda *_: self.panel.open_with_clipboard())
        btn.connect("button-press-event", self._on_button_press)
        self.add(btn)
        self.connect("destroy", Gtk.main_quit)

    def _on_button_press(self, _widget, event):
        if event.button == 3:
            menu = Gtk.Menu()
            open_item = Gtk.MenuItem(label="打开润色面板")
            open_item.connect("activate", lambda *_: self.panel.open_with_clipboard())
            quit_item = Gtk.MenuItem(label="退出")
            quit_item.connect("activate", lambda *_: Gtk.main_quit())
            menu.append(open_item)
            menu.append(quit_item)
            menu.show_all()
            menu.popup_at_pointer(event)
            return True
        if event.button == 1 and (event.state & Gdk.ModifierType.MOD1_MASK):
            self.begin_move_drag(event.button, int(event.x_root), int(event.y_root), event.time)
            return True
        return False


def main() -> None:
    orb = SparkOrb()
    orb.show_all()
    Gtk.main()


if __name__ == "__main__":
    main()
