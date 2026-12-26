# Changelog

## 0.9.0 (2026-12-26)
- Alma 端接入 `presets.json` 与设置项「润色模式」：`contributes.configuration` 新增 `mode`（concise / structured / debug），点击时按设置选用对应系统指令
- `main.mjs` 新增 `loadPresets()` / `resolveInstruction()`，`request()` 与 `polish()` 支持注入自定义系统指令（HTTP 与 `codex-acp` 双通道）
- `extension/` 内置 `presets.json` 副本，单元测试锁定与根目录逐字一致
- 新增 `CHANGELOG.md`；权限补 `settings:read`

## 0.8.0 (2026-12-26)
- Alma 确认弹窗接入防丢信息告警（URL / 行内代码 / 数字版本号）
- 浏览器扩展新增三种润色模式选择、预览弹层告警条；`x.com` / `twitter.com` 收窄至 `/i/grok` 路径挂载
- 单元测试锁定 `presets.json` 三模式与三端指令一致

## 0.7.0 (2026-12-26)
- 新增 `presets.json`（简洁清晰 / 结构化任务单 / 代码与排障）与本地零 token 防丢信息校验
- 桌面版：防误覆盖草稿、拖动记忆位置、自动润色开关、复制并隐藏、测试连接、`install_launcher.sh`
- 修复 `HTTPError` 资源警告；新增 GitHub Actions CI

## 0.6.1 (2026-12-26)
- 新增 `.gitignore`，移除误提交的 `__pycache__`

## 0.6.0 (2026-12-26)
- 新增 `desktop/` GTK3 桌面悬浮伴侣（Wayland/X11 剪贴板读写、OpenAI 兼容 API 与 `codex exec` 双后端）

## 0.5.0 (2026-12-26)
- 新增 `extension/` 跨平台 Chrome/Edge（MV3）浏览器扩展，适配 ChatGPT、Grok、DeepSeek、Claude、Gemini、Antigravity（Web）、Perplexity、Kimi

## 0.4.0 (2026-12-26)
- 补齐生命周期与边界测试；新增零依赖 `package.json`

## 0.3.0 (2026-12-26)
- 加固模型调用双通道、端口校验、响应防御性解析、错误详情保留与 `dispose()` 中止信号

## 0.2.0 (2026-12-26)
- 修复空白草稿误跳过粘贴框、URL `%20` 编码与超长校验、`draftFrom` 防畸形输入、区分通知级别

## 0.1.0 (2026-12-26)
- 初始实验版：星标按钮、当前会话模型润色、预览回填
