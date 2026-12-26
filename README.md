# ✦ Prompt Spark

专注 **AI 指令（Prompt）清晰度与可执行性润色**（消除重复、理清目标/条件/输出要求，保留数字、代码、链接与专名；不用于微信闲聊仿写）。当前版本 **0.6.0**，提供三种形态：

1. **Alma 桌面插件**（仓库根目录 `main.mjs` + `manifest.json`）：直接沿用当前会话模型
2. **Linux 桌面悬浮伴侣**（`desktop/`，GTK3 + Wayland/X11 剪贴板）：零入侵覆盖所有桌面软件（ChatGPT、Antigravity、ZCode、Alma、微信等）
3. **跨平台浏览器扩展**（`extension/`，Manifest V3）：适配主流网页 AI 聊天框

## 支持平台与能力边界

| 形态 | 适用软件 | 当前状态 | 模型调用方式 |
| --- | --- | --- | --- |
| **Alma 插件**（根目录） | Alma 桌面端 | 已启用并实机验证按钮注册 | 沿用当前会话模型（HTTP / `codex-acp`） |
| **桌面悬浮伴侣**（`desktop/`） | 任意桌面软件（ChatGPT / Antigravity / ZCode / 微信等） | 已实现并通过单元测试，待实机点击试用 | OpenAI 兼容 API（如本机麦派）或本机 `codex exec` |
| **浏览器扩展**（`extension/`） | ChatGPT / Grok / DeepSeek / Claude / Gemini / Antigravity（Web）/ Perplexity / Kimi | 已内置适配器并通过单元测试，待登录态点测 | OpenAI 兼容 API |

> **桌面版说明**：Ubuntu Wayland 安全模型不允许第三方程序直接往其他软件（如 Snap 沙盒里的 Antigravity 或闭源的 ChatGPT 桌面版）输入框内挂载按钮。桌面伴侣采用零入侵的「置顶 **✦** 小星星 + 自动读取选中/剪贴板 + 预览 + 复制回剪贴板」方案，不修改任何软件，不自动发送消息。

## 安装与使用

### 1. Linux 桌面悬浮伴侣（`desktop/`）
零额外依赖（使用系统自带 Python 3 + GTK3 + `wl-copy`/`wl-paste` 或 `xclip`）：

```bash
python3 desktop/prompt_spark_desktop.py
```

- 在任意软件里**选中或复制**你要发给 AI 的提示词 → 点击桌面置顶的 **✦** 小星星
- 按 `Alt + 左键拖动` 可移动小星星位置，右键可退出
- 在面板中点击「**设置**」可切换后端（OpenAI 兼容 API / 本机 `codex exec`），配置保存在 `~/.config/prompt-spark/config.json`（权限 `0600`）
- 润色完成后点击「**复制结果到剪贴板**」，回到聊天框 `Ctrl+V` 粘贴即可

### 2. Alma 插件（根目录）
在 Alma 设置 → 插件 → 安装中输入 `https://github.com/changbai-x/prompt-spark`，或将 `main.mjs` 与 `manifest.json` 放入 `~/.config/alma/plugins/prompt-spark/` 后刷新插件。

### 3. Chrome / Edge 浏览器扩展（`extension/`）
打开 `chrome://extensions`（或 `edge://extensions`）→ 开启**开发者模式** → 「加载已解压的扩展程序」→ 选择本仓库中的 `extension/` 目录。

## 开发与验证

三端共用**完全一致的 AI 指令润色提示词**（单元测试强制断言一致）：

```bash
# Alma 插件 + 浏览器扩展（36 项）
node --test test.mjs

# 桌面悬浮伴侣（7 项）
python3 -m unittest discover -s desktop -v
```

## 版本记录

- `0.6.0`: 新增 `desktop/` GTK3 桌面悬浮伴侣（支持 Wayland/X11 剪贴板读取与回写、OpenAI 兼容 API 与 `codex exec` 双后端、垂直 AI 指令润色），补齐 7 项 Python 单元测试并验证三端提示词一致。
- `0.5.0`: 新增 `extension/` 跨平台 Chrome/Edge（MV3）浏览器扩展，适配 ChatGPT、Grok、DeepSeek、Claude、Gemini、Antigravity（Web）、Perplexity、Kimi 及通用聊天框。
- `0.4.0`: 补齐未选会话/模型、`activate()`/`dispose()` 生命周期与入参边界测试，新增零依赖 `package.json`。
- `0.3.0`: 加固模型调用双通道、端口校验、响应防御性解析、错误详情保留与 `dispose()` 中止信号。
- `0.2.0`: 修复空白草稿误跳过粘贴框、URL `%20` 编码与超长校验、`draftFrom` 防畸形输入、区分通知级别并检查 `apply` 返回值。
- `0.1.0`: 初始实验版，支持星标按钮、当前会话模型润色与回填预览。
