# ✦ Prompt Spark

Alma 桌面端提示词润色插件，实验版 0.1.0。点击输入框下方右侧星星，使用当前会话选择的模型修改措辞。预览后选择填回或取消，消息由你发送。

## 安装与使用

在 Alma 设置 → 插件 → 安装中输入 https://github.com/changbai-x/prompt-spark 。也可将 main.mjs 和 manifest.json 放入 ~/.config/alma/plugins/prompt-spark/ 再刷新插件。在同一设置页禁用或卸载。

先选定会话模型。建议先复制草稿，点星星，若弹出输入框则粘贴原文。确认填回前请保存已有文字。示例输入「帮我写个邀请信，200字以内，邀请家长参加周六开放日」，预期得到改写后的写作指令。

## 兼容与隐私

- 面向 Linux Alma 0.4.3062。插件 API 没有实时编辑器读写接口。仅尝试从 ~/.config/alma/native-local-storage.json 的 alma.threadDrafts 获取当前会话的纯文本缓存。该键可能缺失或过期，点击时存在将旧草稿交给模型的风险。附件、尚未持久化的改动无法检测。自动读取和 alma://compose 回填尚未完成实机端到端验证。
- 普通模型通过本机 Alma /api/chat/completions 请求。codex-acp 使用 PATH 中已登录的 codex exec 和对应模型名，在临时目录以只读、临时会话运行，忽略用户配置，禁用 shell_tool 和 multi_agent。CLI 账户可能与 Alma 不同。其他 ACP 未验证。失败时不主动改用其他模型。
- 文本会发送给模型服务商，可能消耗额度。不附带历史消息。回填通过系统链接处理器，链接可能进入宿主日志，请勿处理密钥或敏感内容。
- 验证方式为 Node.js 22+ 运行 node --test test.mjs。测试采用模拟会话，不需要登录。
