#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=================================================="
echo "  💠 PRISM CUBE · 棱镜魔方 3D 全息学院一键启动"
echo "=================================================="

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js 或 npm，请先安装 Node.js (>= 20)。"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "[1/2] 首次启动，正在安装依赖..."
  npm install
elif [ ! -x "node_modules/.bin/vite" ] || ! ./node_modules/.bin/esbuild --version >/dev/null 2>&1; then
  echo "[1/2] 检测到依赖不完整（如平台二进制包缺失），正在修复安装..."
  npm install
else
  echo "[1/2] 依赖已就绪。"
fi

if ! ./node_modules/.bin/esbuild --version >/dev/null 2>&1; then
  echo "[错误] esbuild 平台二进制依赖仍缺失（常见原因：网络波动导致可选依赖下载失败，或使用了 --omit=optional）。"
  echo "       请检查网络后重试：npm install"
  exit 1
fi

echo "[2/2] 正在启动本地开发服务器（按 Ctrl+C 停止）..."
export CHOKIDAR_USEPOLLING=true
exec npm run dev -- --open
