#!/usr/bin/env bash
# 年末升级 / 到期停学 —— 每天跑一次的入口（2026-12-12）
#
# 干两件事：
#   1) 到期停学：students.leave_date <= 今天 的在读学生 → withdrawn + 积分关闭
#   2) 每年 1 月 1–10 日：如果还没做过，自动执行「年末升级」
#      （幂等锁在 system_flags.last_promotion_year，做过就不会重跑）
#
# 手动跑：bash scripts/year-transition-daily.sh
# 看日志：journalctl --user -u pjpc-year-transition -n 50

set -uo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=.env.local
KEY=$(grep -E '^PROXY_INTERNAL_KEY=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"' )
BASE=http://127.0.0.1:3001
YEAR=$(( $(date +%Y) ))

log() { echo "[$(date '+%F %T')] $*"; }

# WSL 开机时会补跑错过的 timer，但 Next 往往还没起来；等 3001 就绪再调接口
for i in $(seq 1 150); do
  if curl -sf -m 2 -o /dev/null "$BASE/login"; then break; fi
  sleep 2
done
if ! curl -sf -m 2 -o /dev/null "$BASE/login"; then
  log "Next 3001 还没起来，跳过本次（下次 timer 再跑）"
  exit 0
fi

# 1) 到期停学
log "检查到期停学…"
curl -sS -m 120 -X POST "$BASE/api/admin/year-transition" \
  -H "Content-Type: application/json" -H "x-pjpc-internal: $KEY" \
  -d '{"action":"withdraw-due"}' | head -c 2000
echo

# 2) 每年 1 月 1–10 日自动升级
M=$(date +%-m); D=$(date +%-d)
if [ "$M" = "1" ] && [ "$D" -le 10 ]; then
  # 升级后的学年就是今年
  log "1 月窗口：尝试执行 $YEAR 年末升级（做过会被幂等锁挡住）"
  curl -sS -m 300 -X POST "$BASE/api/admin/year-transition?year=$YEAR" \
    -H "Content-Type: application/json" -H "x-pjpc-internal: $KEY" \
    -d "{\"action\":\"apply\",\"year\":$YEAR}" | head -c 4000
  echo
else
  log "非 1 月窗口，跳过自动升级（需要时在学生管理页点「年末升级」）"
fi
