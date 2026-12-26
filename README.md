# ✦ Prompt Spark

在 AI 聊天框右下角放一颗 **✦ 小星星**，一键润色提示词，预览确认后再填回草稿（不自动发送）。当前版本 **0.5.0**，同时提供：

1. **Alma 桌面插件**（仓库根目录 `main.mjs` + `manifest.json`）：直接沿用当前会话模型
2. **跨平台浏览器扩展**（`extension/`，Manifest V3，零依赖）：适配主流网页 AI 聊天框

## 支持平台与能力边界

| 平台 | 形态 | 当前状态 | 模型调用方式 |
| --- | --- | --- | --- |
| **Alma** | 原生插件（根目录） | 已启用并实机验证按钮注册 | 沿用当前会话模型（普通 HTTP / `codex-acp`） |
| **ChatGPT**（`chatgpt.com` / `chat.openai.com`） | 浏览器扩展（`extension/`） | 已内置适配器，待实机登录点测 | OpenAI 兼容 API（如本机麦派或自有 API） |
| **Grok**（`grok.com` / `x.com` / `twitter.com`） | 浏览器扩展（`extension/`） | 已内置适配器，待实机登录点测 | OpenAI 兼容 API |
| **DeepSeek**（`chat.deepseek.com`） | 浏览器扩展（`extension/`） | 已内置适配器，待实机登录点测 | OpenAI 兼容 API |
| **Claude**（`claude.ai`） | 浏览器扩展（`extension/`） | 已内置适配器，待实机登录点测 | OpenAI 兼容 API |
| **Gemini**（`gemini.google.com` / `aistudio.google.com`） | 浏览器扩展（`extension/`） | 已内置适配器，待实机登录点测 | OpenAI 兼容 API |
| **Antigravity (Web)**（`antigravity.google`） | 浏览器扩展（`extension/`） | 已内置适配器，待实机登录点测 | OpenAI 兼容 API |
| **Perplexity / Kimi** | 浏览器扩展（`extension/`） | 已内置适配器，待实机登录点测 | OpenAI 兼容 API |
| 其他无插件口的原生桌面应用 | — | 暂不支持直接注入 | — |

> 说明：网页端无法安全直接调用各家私有网页会话接口，因此浏览器扩展通过用户在弹窗中配置的 **OpenAI 兼容接口**（如本机 `http://127.0.0.1:3425/v1`、Ollama 或其他 API 服务）完成润色，API Key 仅保存在浏览器本地 `chrome.storage.local`。

## 安装与使用

### 1. Alma 插件
在 Alma 设置 → 插件 → 安装中输入 `https://github.com/changbai-x/prompt-spark`。也可将 `main.mjs` 和 `manifest.json` 放入 `~/.config/alma/plugins/prompt-spark/` 后刷新插件。

### 2. Chrome / Edge 浏览器扩展
1. 打开 `chrome://extensions`（或 `edge://extensions`），开启**开发者模式**。
2. 点击**加载已解压的扩展程序**，选择本仓库中的 `extension/` 目录。
3. 点击浏览器工具栏的 Prompt Spark 图标，填写 OpenAI 兼容 API 地址（默认 `http://127.0.0.1:3425/v1`）、模型名和可选 API Key，点**保存**并**测试连接**。
4. 打开 ChatGPT / Grok / DeepSeek / Claude / Gemini / Antigravity（Web），在输入框打字后点击右下角 **✦**，预览确认后再填回草稿（也可点「仅复制」）。

## 兼容与隐私

- **Alma 插件**：面向 Linux Alma 0.4.3062。插件 API 没有实时编辑器读写接口，仅尝试从 `~/.config/alma/native-local-storage.json` 的 `alma.threadDrafts` 读取纯文本缓存；为空或纯空白时回退至粘贴输入框。`alma://compose` 使用 RFC 3986（`encodeURIComponent`）编码，超过 16,000 字符会拒绝并提示手动复制。
- **浏览器扩展**：使用 Shadow DOM 隔离样式，以 `textContent` 安全渲染文本（防 XSS）；写回前校验页面 URL、节点连通性与原文是否变化，避免串填。`MutationObserver` 使用 `requestAnimationFrame` 合批，避免流式输出时频繁查询 DOM。
- 文本会发送给你配置的模型服务商，请勿处理密钥或敏感内容。

## 开发与验证

零依赖，使用 Node.js 22+ 运行：

```bash
node --test test.mjs
# 或
npm test
```

当前包含 36 项单元测试，覆盖 Alma 插件全链路、双通道调用、生命周期清理、多平台适配器匹配与 DOM 读写、扩展核心 API 校验以及 MV3 清单一致性。

## 版本记录

- `0.5.0`: 新增 `extension/` 跨平台 Chrome/Edge（MV3）浏览器扩展，适配 ChatGPT、Grok、DeepSeek、Claude、Gemini、Antigravity（Web）、Perplexity、Kimi 及通用聊天框；同步 `web_accessible_resources` 与 `rAF` 节流，补齐 6 组跨平台测试。
- `0.4.0`: 补齐未选会话/模型、`activate()`/`dispose()` 生命周期与入参边界测试，新增零依赖 `package.json` 测试脚本并同步文档。
- `0.3.0`: 加固模型调用双通道、端口校验、响应防御性解析、错误详情保留与 `dispose()` 中止信号。
- `0.2.0`: 修复空白草稿误跳过粘贴框、URL `%20` 编码与超长校验、`draftFrom` 防畸形输入、区分通知级别并检查 `apply` 返回值。
- `0.1.0`: 初始实验版，支持星标按钮、当前会话模型润色与回填预览。
