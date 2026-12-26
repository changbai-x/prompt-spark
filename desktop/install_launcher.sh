#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_PATH="$SCRIPT_DIR/prompt_spark_desktop.py"
TARGET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
DESKTOP_FILE="$TARGET_DIR/prompt-spark-desktop.desktop"

mkdir -p "$TARGET_DIR"
cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=Prompt Spark (AI 指令润色)
Comment=置顶 ✦ 小星星，专注优化 AI 提示词
Exec=python3 "$APP_PATH"
Terminal=false
Categories=Utility;Development;
StartupNotify=false
EOF

echo "已安装启动器：$DESKTOP_FILE"
