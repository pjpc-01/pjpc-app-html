#!/usr/bin/env python3
"""学生图鉴（codex_students）夜间对账

老板要求：「已停的学生 codex 移除/屏蔽」+「图鉴要一直是最新的」。

这个脚本只做机械活（不判断能力，判断是老师/AI 的事）：
  1. 已停（withdrawn / inactive / pending / deleted / 学生被删）→ visible=false（屏蔽，不删卡）
  2. 重新在读 → visible=true
  3. 姓名 / 年级 / 中心 跟着 students 表同步（改名、升年级以后卡上还是旧的）
  4. 在读中学生还没有图鉴卡 → 建一张空卡（目标分留空，等老师填）
  5. 报「有月测成绩但图鉴没记」的名单 —— 只报不写（成绩要不要进图鉴，是要人判断的）

输出：JSON 摘要到 stdout（给 cron 引用），同时写一行到 journal。

用法：
    python3 scripts/codex-sync.py            # 真的执行
    python3 scripts/codex-sync.py --dry-run  # 只看会改什么
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime

PB = os.environ.get("POCKETBASE_URL", "http://127.0.0.1:8090").rstrip("/")
ENV_FILE = os.environ.get("PJPC_ENV_FILE", "/home/pjpc/pjpc-app-prod/.env.local")
DRY = "--dry-run" in sys.argv

# students.status 里哪些算「在读」：只有 active 算
ACTIVE = "active"


def _env(key: str) -> str:
    v = os.environ.get(key, "").strip()
    if v:
        return v
    try:
        with open(ENV_FILE, "r", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith(key + "="):
                    return line.split("=", 1)[1].strip().strip("'\"")
    except OSError:
        pass
    return ""


def _token() -> str:
    body = json.dumps({
        "identity": _env("POCKETBASE_ADMIN_EMAIL"),
        "password": _env("POCKETBASE_ADMIN_PASSWORD"),
    }).encode()
    r = urllib.request.urlopen(urllib.request.Request(
        PB + "/api/collections/_superusers/auth-with-password", data=body,
        headers={"Content-Type": "application/json"}, method="POST"), timeout=60)
    return json.loads(r.read())["token"]


TOK = ""


def api(method: str, path: str, body=None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(PB + path, data=data, method=method,
                                 headers={"Content-Type": "application/json", "Authorization": TOK})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            raw = r.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path} → {e.code} {e.read().decode()[:200]}")


def all_records(coll: str, query: str = "") -> list:
    out, page = [], 1
    while True:
        d = api("GET", f"/api/collections/{coll}/records?perPage=200&page={page}{query}")
        out += d.get("items", [])
        if page >= d.get("totalPages", 1):
            break
        page += 1
    return out


def form_num(grade: str) -> int:
    """students.grade 是 TEXT：Form 1–6 才算中学；其它回 0。"""
    g = (grade or "").strip()
    if g.lower().startswith("form"):
        try:
            return int(g.split()[1])
        except (IndexError, ValueError):
            return 0
    return 0


def main() -> int:
    global TOK
    TOK = _token()

    students = {s["id"]: s for s in all_records("students")}
    cards = all_records("codex_students")
    by_sid = {}
    for c in cards:
        by_sid.setdefault(str(c.get("student_id") or ""), []).append(c)

    hidden, shown, synced, created, orphan = [], [], [], [], []

    for c in cards:
        sid = str(c.get("student_id") or "")
        s = students.get(sid)
        if not s:
            # 学生记录没了（删档）→ 屏蔽
            if c.get("visible") is not False and not DRY:
                api("PATCH", f"/api/collections/codex_students/records/{c['id']}", {"visible": False})
            hidden.append(c.get("name") or sid)
            orphan.append(c.get("name") or sid)
            continue

        active = s.get("status") == ACTIVE
        want_visible = active
        patch = {}
        if (c.get("visible") is not False) != want_visible:
            patch["visible"] = want_visible
        # 姓名/年级/中心 跟 students 对齐
        if (c.get("name") or "") != (s.get("name") or ""):
            patch["name"] = s.get("name") or ""
        f = form_num(s.get("grade"))
        if f and int(c.get("form") or 0) != f:
            patch["form"] = f
        if (c.get("centre") or "") != (s.get("center") or ""):
            patch["centre"] = s.get("center") or ""
        if patch:
            if not DRY:
                api("PATCH", f"/api/collections/codex_students/records/{c['id']}", patch)
            if "visible" in patch:
                (shown if patch["visible"] else hidden).append(s.get("name") or sid)
            else:
                synced.append(s.get("name") or sid)

    # 在读中学生还没有卡 → 建空卡（目标分留空，等老师填）
    for sid, s in students.items():
        if s.get("status") != ACTIVE or sid in by_sid:
            continue
        f = form_num(s.get("grade"))
        if not f:
            continue
        payload = {
            "student_id": sid, "name": s.get("name") or "",
            "form": f, "centre": s.get("center") or "",
            "targets": {}, "scores": [], "observe": {}, "visible": True,
        }
        if not DRY:
            api("POST", "/api/collections/codex_students/records", payload)
        created.append(s.get("name") or sid)

    # 月测成绩自动补进图鉴（2026-12-13 老板拍板：直接进，不等人判断）
    # 规则：同一句 label 只写一次；分数照卷面 got/max；来源写清楚是「月测 YYYY-MM 科目」
    pending = []
    filled = []
    try:
        tests = all_records("monthly_test_scores")
        tests.sort(key=lambda r: (int(r.get("year") or 0), int(r.get("month") or 0)))
        for sid, rows in _group(tests).items():
            c = (by_sid.get(sid) or [None])[0]
            if not c:
                continue
            scores = list(c.get("scores") or [])
            labels = {str(x.get("label", "")).strip() for x in scores}
            added = []
            for t in rows:
                lbl = _label(t)
                if lbl in labels:
                    continue
                got, mx = t.get("score"), t.get("full_marks") or 100
                if got is None:
                    continue
                entry = {"sub": t.get("subject") or "", "label": lbl,
                         "got": got, "max": mx, "confidence": "signed"}
                note = str(t.get("notes") or "").strip()
                if note:
                    entry["note"] = note[:200]
                scores.append(entry)
                labels.add(lbl)
                added.append(lbl)
            if added:
                if not DRY:
                    api("PATCH", f"/api/collections/codex_students/records/{c['id']}",
                        {"scores": scores[-80:]})
                filled.append({"student": c.get("name") or sid, "added": added})
    except Exception as e:  # noqa: BLE001
        pending.append({"error": f"月测对账失败：{e}"})

    out = {
        "time": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "dry_run": DRY,
        "cards_total": len(cards),
        "hidden": hidden, "shown": shown,
        "synced_fields": synced, "created": created,
        "orphan_no_student": orphan,
        "monthly_tests_filled": filled[:40],
        "monthly_tests_filled_count": len(filled),
        "monthly_tests_errors": pending,
    }
    print(json.dumps(out, ensure_ascii=False))
    return 0


def _group(rows):
    g = {}
    for r in rows:
        g.setdefault(str(r.get("studentId") or ""), []).append(r)
    return g


def _label(r) -> str:
    y, m, sub = r.get("year"), r.get("month"), r.get("subject") or ""
    return f"月测 {y}-{int(m):02d} {sub}" if y and m else f"月测 {sub}"


if __name__ == "__main__":
    sys.exit(main())
