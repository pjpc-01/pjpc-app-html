#!/usr/bin/env bash
# 构建 + 快速切换：构建在 staging 目录跑，线上 3001 全程不停；
# 只有最后换 .next 和重启那几秒会中断。
#
# 为什么这样：旧脚本先 stop pjpc-nextjs 再 next build，整个 build 期间（约 2 分钟）
# 网站都是 000；现在 staging build 不碰 live 的 .next，失败也不影响线上。
set -uo pipefail

LIVE=/home/pjpc/pjpc-app-prod
STAGE=/home/pjpc/pjpc-build-staging
LOCK=/home/pjpc/.pjpc-build.lock
LOG=/tmp/pjpc-build.log

cleanup() {
  rm -f "$LOCK"
  systemctl --user start pjpc-watchdog.timer >/dev/null 2>&1 || true
}
trap cleanup EXIT

touch "$LOCK"
systemctl --user stop pjpc-watchdog.timer pjpc-watchdog.service >/dev/null 2>&1 || true

mkdir -p "$STAGE"
# 只同步代码；node_modules / public 用符号链接，pb_data 不复制
rsync -a --delete \
  --exclude '/.next' --exclude '/.next.bak' \
  --exclude '/node_modules' --exclude '/public' --exclude '/pb_data' \
  --exclude '/.git' --exclude '/.venv' --exclude '/.fonttools-venv' \
  --exclude '/mobile' --exclude '/backups' --exclude '/reports' --exclude '/logs' \
  "$LIVE/" "$STAGE/"
rm -rf "$STAGE/.next" "$STAGE/.next.bak"
rm -rf "$STAGE/node_modules" "$STAGE/public"
ln -s "$LIVE/node_modules" "$STAGE/node_modules"
ln -s "$LIVE/public" "$STAGE/public"

# 构建期间线上继续用旧的 .next
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
T0=$(date +%s)
(cd "$STAGE" && npm run build > "$LOG" 2>&1)
ec=$?
T1=$(date +%s)

if [ $ec -ne 0 ]; then
  echo "BUILD FAILED (exit $ec, $((T1-T0))s)，线上未动"
  tail -25 "$LOG"
  exit $ec
fi
echo "BUILD OK in $((T1-T0))s"

# 切换：先停看门狗，再 stop → mv .next → start
systemctl --user stop pjpc-watchdog.timer pjpc-watchdog.service >/dev/null 2>&1 || true
systemctl --user stop pjpc-nextjs
for i in 1 2 3 4 5; do
  st=$(systemctl --user is-active pjpc-nextjs)
  case "$st" in inactive|failed) break;; esac
  sleep 2
done
st=$(systemctl --user is-active pjpc-nextjs)
case "$st" in
  inactive|failed) ;;
  *) echo "stop 卡在 $st，强杀旧 next-server"; systemctl --user kill -s SIGKILL pjpc-nextjs >/dev/null 2>&1 || pkill -9 -f "next-server" || true; sleep 1;;
esac

rm -rf "$LIVE/.next.bak"
[ -d "$LIVE/.next" ] && mv "$LIVE/.next" "$LIVE/.next.bak"
mv "$STAGE/.next" "$LIVE/.next"

systemctl --user start pjpc-nextjs
code=000
for i in 1 2 3 4 5 6; do
  sleep 3
  code=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/login)
  [ "$code" = "200" ] && break
done
echo "login $code"

if [ "$code" != "200" ] && [ -d "$LIVE/.next.bak" ]; then
  echo "新版本起不来，回滚旧 .next"
  systemctl --user stop pjpc-nextjs || true
  rm -rf "$LIVE/.next"
  mv "$LIVE/.next.bak" "$LIVE/.next"
  systemctl --user start pjpc-nextjs
  sleep 4
  code=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/login)
  echo "rollback login $code"
fi

rm -rf "$LIVE/.next.bak"
[ "$code" = "200" ] || exit 1
exit 0
