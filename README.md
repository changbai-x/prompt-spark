# ✦ Prompt Spark

专注 **AI 指令（Prompt）清晰度与可执行性润色**（消除重复、理清目标/条件/输出要求，保留数字、代码、链接与专名；不用于微信闲聊仿写）。当前版本 **0.9.0**，提供三种形态：

1. **Alma 桌面插件**（仓库根目录 `main.mjs` + `manifest.json`）：直接沿用当前会话模型
2. **Linux 桌面悬浮伴侣**（`desktop/`，GTK3 + Wayland/X11 剪贴板）：零入侵覆盖所有桌面软件（ChatGPT、Antigravity、ZCode、Alma、微信等）
3. **跨平台浏览器扩展**（`extension/`，Manifest V3）：适配主流网页 AI 聊天框

## 核心能力（v0.7.0）

- **三种垂直 AI 指令模式**（由根目录 [`presets.json`](presets.json) 统一定义）：
  - `concise`（**简洁清晰**，默认）：去重复、理顺目标与约束，不改原意
  - `structured`（**结构化任务单**）：按「目标 / 背景 / 约束与边界 / 输出格式 / 验收标准」整理
  - `debug`（**代码与排障**）：严格保留报错原文、命令、文件路径、版本号与日志，拆清现象与期望输出
- **零 token 本地「防丢信息」校验**：润色后自动对比原文中的 URL、行内代码、关键数字/版本号，如有遗漏立即提示核对。
- **桌面版交互升级**：轻点打开 / 左键拖动并记住位置、保留未保存手工编辑（不误覆盖）、独立「读取剪贴板」与「复制并隐藏」、点开自动润色开关、设置页异步「测试连接」、可选 `.desktop` 启动器安装脚本。

## 支持平台与能力边界

| 形态 | 适用软件 | 当前状态 | 模型调用方式 |
| --- | --- | --- | --- |
| **Alma 插件**（根目录） | Alma 桌面端 | 已启用并实机验证按钮注册 | 沿用当前会话模型（HTTP / `codex-acp`） |
| **桌面悬浮伴侣**（`desktop/`） | 任意桌面软件（ChatGPT / Antigravity / ZCode / 微信等） | 已实现并通过单元测试，待实机点击试用 | OpenAI 兼容 API（如本机麦派）或本机 `codex exec` |
| **浏览器扩展**（`extension/`） | ChatGPT / Grok / DeepSeek / Claude / Gemini / Antigravity（Web）/ Perplexity / Kimi | 已内置适配器并通过单元测试，待登录态点测 | OpenAI 兼容 API |

## 安装与使用

### 1. Linux 桌面悬浮伴侣（`desktop/`）
零额外依赖（系统自带 Python 3 + GTK3 + `wl-copy`/`wl-paste` 或 `xclip`）：

```bash
python3 desktop/prompt_spark_desktop.py
```

可选安装桌面应用启动器（不强制开机自启）：

```bash
bash desktop/install_launcher.sh
```

- 在任意软件里**选中或复制**你要发给 AI 的提示词 → 轻点置顶 **✦** 小星星
- **左键拖动**可移动小星星并记住位置；**右键**可打开面板、进入设置或退出
- 配置保存在 `~/.config/prompt-spark/config.json`（权限 `0600`）

### 2. Alma 插件（根目录）
在 Alma 设置 → 插件 → 安装中输入 `https://github.com/changbai-x/prompt-spark`，或将 `main.mjs` 与 `manifest.json` 放入 `~/.config/alma/plugins/prompt-spark/` 后刷新插件。

### 3. Chrome / Edge 浏览器扩展（`extension/`）
打开 `chrome://extensions`（或 `edge://extensions`）→ 开启**开发者模式** → 「加载已解压的扩展程序」→ 选择本仓库中的 `extension/` 目录。

## 开发与验证

已配置 GitHub Actions CI（`.github/workflows/test.yml`），本地运行：

```bash
# Alma 插件 + 浏览器扩展 + presets 一致性（38 项）
node --test test.mjs

# 桌面悬浮伴侣（9 项）
python3 -m unittest discover -s desktop -v
```

## 版本记录

- `0.9.0`: Alma 端接入 `presets.json` 与「润色模式」设置项（插件设置中可切换三种模式）；`request()`/`polish()` 支持注入自定义系统指令；`extension/` 内置 presets 副本并由测试锁定与根目录一致；新增 `CHANGELOG.md`。详见 [CHANGELOG.md](CHANGELOG.md)。
- `0.8.0`: 拉齐三端防丢信息告警与三种垂直 AI 指令模式，收窄 `x.com`/`twitter.com` 仅在 `/i/grok` 路径挂载。
- `0.7.0`: 新增 `presets.json`（简洁清晰 / 结构化任务单 / 代码与排障三种垂直 AI 指令模式）、本地零 token 防丢信息校验、桌面版防误覆盖/拖动记忆位置/自动润色开关/复制并隐藏/测试连接/`install_launcher.sh`，修复 `HTTPError` 资源警告并补齐 GitHub Actions CI。
- `0.6.1`: 新增 `.gitignore` 并移除误提交的 Python `__pycache__` 字节码文件。
- `0.6.0`: 新增 `desktop/` GTK3 桌面悬浮伴侣（支持 Wayland/X11 剪贴板读取回写与双后端）。
- `0.5.0`: 新增 `extension/` 跨平台 Chrome/Edge（MV3）浏览器扩展，适配主流网页 AI 聊天框。
- `0.4.0`: 补齐生命周期与边界测试，新增零依赖 `package.json`。
- `0.3.0`: 加固模型调用双通道、端口校验、错误详情保留与 `dispose()` 中止信号。
- `0.2.0`: 修复空白草稿误跳过粘贴框、URL `%20` 编码与超长校验、`draftFrom` 防畸形输入。
- `0.1.0`: 初始实验版，支持星标按钮、当前会话模型润色与回填预览。
