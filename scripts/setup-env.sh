#!/bin/bash
# 幂等地准备 web/.env：
#   1. 不存在 → 从 .env.example 复制（不会覆盖已有 .env）
#   2. 存在但缺 key → 从 .env.example 追加
#   3. ADMIN_SESSION_SECRET 缺失/占位 → openssl 生成 64 字符 hex 后回写
#   4. ADMIN_PASSWORD 缺失/占位：
#        默认       → 仅警告，强制人手设置
#        --gen-password → 自动生成 24 字符强密码并打印（仅展示一次）
#
# 用 python3 做文本替换是为了规避 BSD/GNU sed 的 -i 差异（macOS/Linux 都能跑）。
set -e

GEN_PASSWORD=0
for arg in "$@"; do
  case "$arg" in
    --gen-password) GEN_PASSWORD=1 ;;
    -h|--help)
      cat <<EOF
用法: setup-env.sh [--gen-password]

幂等准备 web/.env：
  - 不存在 → 从 .env.example 复制
  - 缺 key → 从 .env.example 追加
  - ADMIN_SESSION_SECRET 占位 → 自动生成 64 字符 hex
  - ADMIN_PASSWORD 占位时：
      默认           仅警告
      --gen-password 自动生成强密码并打印（仅展示一次）

幂等：已设的真实值不会被覆盖，重跑安全。
EOF
      exit 0
      ;;
    *) echo "❌ 未知参数：$arg（用 -h 查看帮助）" >&2; exit 1 ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$REPO_ROOT/web/.env"
EXAMPLE="$REPO_ROOT/.env.example"

[ -f "$EXAMPLE" ] || { echo "❌ 找不到 $EXAMPLE" >&2; exit 1; }

if [ ! -f "$ENV_FILE" ]; then
  cp "$EXAMPLE" "$ENV_FILE"
  echo "✅ 已从 .env.example 创建 web/.env"
fi

GEN_PASSWORD="$GEN_PASSWORD" python3 - "$ENV_FILE" "$EXAMPLE" <<'PYEOF'
import os, re, secrets, sys

env_path, example_path = sys.argv[1], sys.argv[2]
gen_password = os.environ.get("GEN_PASSWORD") == "1"

# 历史 + 当前所有占位值；admin-auth.ts 同步维护黑名单
PLACEHOLDERS = {
    "<<REPLACE-WITH-STRONG-PASSWORD>>",
    "<<RUN-openssl-rand-hex-32-AND-PASTE>>",
    "change-me-please",
    "please-generate-with-openssl-rand-hex-32",
}
KEY_LINE = re.compile(r'^([A-Z_][A-Z0-9_]*)=(.*)$', re.MULTILINE)

def parse_keys(path):
    out, order = {}, []
    with open(path) as f:
        for line in f:
            m = re.match(r'^([A-Z_][A-Z0-9_]*)=(.*)$', line.rstrip("\n"))
            if m:
                k, v = m.group(1), m.group(2).strip().strip('"').strip("'")
                if k not in out: order.append(k)
                out[k] = v
    return out, order

def get_value(s, key):
    m = re.search(rf'^{re.escape(key)}=(.*)$', s, re.MULTILINE)
    return None if not m else m.group(1).strip().strip('"').strip("'")

def set_value(s, key, val):
    pat = re.compile(rf'^{re.escape(key)}=.*$', re.MULTILINE)
    if pat.search(s): return pat.sub(f'{key}="{val}"', s, count=1)
    if s and not s.endswith("\n"): s += "\n"
    return s + f'{key}="{val}"\n'

def is_placeholder(v):
    return v is None or v == "" or v in PLACEHOLDERS

ex, ex_order = parse_keys(example_path)
with open(env_path) as f: content = f.read()
if content and not content.endswith("\n"): content += "\n"

existing = {m.group(1) for m in KEY_LINE.finditer(content)}

# 1. 追加 .env.example 里有但 .env 没有的 key（迁移用）
appended = []
for k in ex_order:
    if k not in existing:
        content += f'{k}="{ex[k]}"\n'
        appended.append(k); existing.add(k)
if appended:
    print(f"➕ 已从 .env.example 追加缺失变量：{', '.join(appended)}")

# 2. 自动生成 ADMIN_SESSION_SECRET
if is_placeholder(get_value(content, "ADMIN_SESSION_SECRET")):
    content = set_value(content, "ADMIN_SESSION_SECRET", secrets.token_hex(32))
    print("✅ 已生成 ADMIN_SESSION_SECRET（64 字符 HMAC 密钥）")

# 3. ADMIN_PASSWORD：占位 + --gen-password 才写入
generated_pw = None
if is_placeholder(get_value(content, "ADMIN_PASSWORD")) and gen_password:
    generated_pw = secrets.token_urlsafe(18)  # 24 字符 base64url ≈ 144 bit 熵
    content = set_value(content, "ADMIN_PASSWORD", generated_pw)

with open(env_path, "w") as f: f.write(content)

# 4. 输出（写完文件再 print，"已写入" 是真）
if generated_pw is not None:
    bar = "=" * 60
    print()
    print(bar)
    print("✅ 已生成 ADMIN_PASSWORD 并写入 web/.env（仅展示这一次）：")
    print()
    print(f"    {generated_pw}")
    print()
    print("    登录地址：http://localhost:3000/admin")
    print("    丢失则改 web/.env，或先把 ADMIN_PASSWORD 清空再重跑：")
    print("      ./scripts/setup-env.sh --gen-password")
    print(bar)
elif is_placeholder(get_value(content, "ADMIN_PASSWORD")):
    print()
    print("⚠️  ADMIN_PASSWORD 仍是占位/为空，管理后台登录会被 admin-auth 主动拒绝。")
    print(f"    编辑 {env_path} 自定义强密码")
    print("    或重跑：./scripts/setup-env.sh --gen-password 让脚本生成")
    print()
PYEOF
