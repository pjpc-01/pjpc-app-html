import os
"""DataStudio grade scraper v5 — fixed tab clicking + new page format"""
import asyncio, json, sys, subprocess, urllib.parse, re
# 读 .env.local 取管理员口令，不硬编码
_ENV = {}
def _env(key, default=""):
    global _ENV
    if not _ENV:
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env.local")) as f:
                for line in f:
                    if "=" in line and not line.strip().startswith("#"):
                        k, v = line.split("=", 1)
                        _ENV[k.strip()] = v.strip().strip('"').strip("'")
        except Exception:
            pass
    return _ENV.get(key, default)

ADMIN_EMAIL = _env("POCKETBASE_ADMIN_EMAIL", "admin@pjpc.com")
ADMIN_PASS = _env("POCKETBASE_ADMIN_PASSWORD")


PB_URL = "http://127.0.0.1:8090"
PB_USER = ADMIN_EMAIL
PB_PASS = ADMIN_PASS
DS_URL = "https://datastudio.google.com/u/0/reporting/5755410c-43ab-4d79-afa7-a770c11eef2a/page/bEQqD"

SUBJECT_MAP = {
    "BAHASA MELAYU": "国文", "BAHASA INGGERIS": "英文", "SAINS": "科学",
    "MATEMATIK": "数学", "SEJARAH": "历史", "GEOGRAFI": "地理",
    "PENDIDIKAN ISLAM": "伊斯兰教育", "PENDIDIKAN MORAL": "道德",
    "ASAS SAINS KOMPUTER": "电脑", "REKA BENTUK DAN TEKNOLOGI": "RBT",
    "PENDIDIKAN SENI VISUAL": "美术", "PENDIDIKAN JASMANI & KESIHATAN": "体育",
    "PENDIDIKAN JASMANI DAN KESIHATAN": "体育",
    "BAHASA ARAB": "阿拉伯文", "BAHASA CINA": "华文", "BAHASA TAMIL": "淡米尔文",
    "PENDIDIKAN SAINS, SOSIAL DAN ALAM SEKITAR": "科学",
    "KEMAHIRAN HIDUP": "生活技能",
}

GRADE_ORDER = {"Peralihan":0,"Form 1":1,"Form 2":2,"Form 3":3,"Form 4":4,"Form 5":5}
TABS = ["PERALIHAN", "T1-T3", "T4-T5"]

def gl(s): return "A" if s>=80 else "B" if s>=70 else "C" if s>=60 else "D" if s>=40 else "E" if s>=20 else "F"

def parse(text):
    """Parse the DataStudio page text for subjects and scores"""
    # DataStudio 渲染：分数数字显示在「科目标题的上方一行」，即数字属于其「下方最近的那个科目」
    # 顶部孤立数字(第一科标题前) = 第一个科目(国文)的分数
    # 处理:维护 pending_score，遇到科目标题时把暂存的数字赋给该科目
    lines = [l.strip() for l in text.split('\n')]
    
    subjects = []
    pending_score = None
    for line in lines:
        m = re.match(r'^(\d{1,2})\.\s+(.+)', line)
        if m:
            subj_name = m.group(2).strip()
            subjects.append({"name": subj_name, "score": pending_score, "grade": gl(pending_score) if pending_score is not None else ""})
            pending_score = None  # 已消费
        elif line == "No data":
            pass
        elif line.isdigit() and 0 <= int(line) <= 100:
            pending_score = int(line)
    
    # 过滤无分数的科目
    out = [s for s in subjects if s["score"] is not None]
    # 修正:如果 BAHASA TAMIL 有分 但 BAHASA CINA 无分,把分数归给华文(DataStudio末尾渲染把华文分数错贴到TAMIL)
    cina = next((s for s in subjects if "BAHASA CINA" in s["name"]), None)
    tamil = next((s for s in subjects if "BAHASA TAMIL" in s["name"]), None)
    if cina and tamil and cina.get("score") is None and tamil.get("score") is not None:
        cina["score"] = tamil["score"]
        cina["grade"] = gl(tamil["score"])
        tamil["score"] = None
        out = [s for s in subjects if s["score"] is not None]
    return out if out else None

def get_token():
    auth = subprocess.run(['curl', '-s', '-X', 'POST',
        f'{PB_URL}/api/collections/_superusers/auth-with-password',
        '-H', 'Content-Type: application/json',
        '-d', json.dumps({"identity": PB_USER, "password": PB_PASS})],
        capture_output=True, text=True)
    try:
        return json.loads(auth.stdout).get('token', '')
    except:
        print(f'Auth failed: {auth.stdout[:100]}', file=sys.stderr)
        return 

def save(token, sid, subj, score, letter):
    subj = SUBJECT_MAP.get(subj, subj)
    if score is None or not (0 <= int(score) <= 100):
        return False
    payload = {"studentId": sid, "subject": subj, "term": "midterm", "year": 2026,
               "score": int(score), "grade_letter": letter or gl(int(score))}
    try:
        f = f'(studentId="{sid}"&&subject="{subj}"&&term="midterm"&&year=2026)'
        chk = subprocess.run(['curl', '-s',
            f'{PB_URL}/api/collections/grades/records?perPage=1&filter={urllib.parse.quote(f)}',
            '-H', f'Authorization: {token}'],
            capture_output=True, text=True)
        resp = json.loads(chk.stdout) if chk.stdout else {}
        existing = resp.get('items', [])
        if existing:
            rid = existing[0]['id']
            r = subprocess.run(['curl', '-s', '-X', 'PATCH',
                f'{PB_URL}/api/collections/grades/records/{rid}',
                '-H', 'Content-Type: application/json',
                '-H', f'Authorization: {token}',
                '-d', json.dumps(payload, ensure_ascii=False)], capture_output=True, text=True)
        else:
            r = subprocess.run(['curl', '-s', '-X', 'POST',
                f'{PB_URL}/api/collections/grades/records',
                '-H', 'Content-Type: application/json',
                '-H', f'Authorization: {token}',
                '-d', json.dumps(payload, ensure_ascii=False)], capture_output=True, text=True)
        result = json.loads(r.stdout) if r.stdout else {}
        return 'id' in result
    except Exception as e:
        print(f"    ⚠️ save error: {e}", file=sys.stderr)
        return False

EXTRACT_JS = r"""
() => {
  const els = Array.from(document.querySelectorAll('*')).filter(el => el.children.length === 0);
  const items = [];
  for (const el of els) {
    const t = (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\u200b/g, '').trim();
    if (!t) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    items.push({ t, x: r.x, y: r.y, h: r.height });
  }
  const subj = items
    .filter(x => /^\d{1,2}\.\s*\S/.test(x.t) && /[A-Za-z]{3,}/.test(x.t) && x.x < 1200)
    .map(x => ({ name: x.t.replace(/^\d{1,2}\.\s*/, '').trim(), cy: x.y + x.h / 2, x: x.x }));
  const nums = items
    .filter(x => (x.t === '-' || /^\d{1,3}$/.test(x.t)) && x.x >= 1150 && x.x < 1300)
    .map(x => ({ t: x.t, cy: x.y + x.h / 2 }));
  const lets = items
    .filter(x => /^[A-E]$/.test(x.t) && x.x >= 1300 && x.x < 1420)
    .map(x => ({ t: x.t, cy: x.y + x.h / 2 }));
  const out = [];
  for (const s of subj) {
    let best = null, bestD = 99;
    for (const n of nums) {
      const d = Math.abs(n.cy - s.cy);
      if (d < bestD) { bestD = d; best = n; }
    }
    let score = null;
    if (best && bestD <= 12 && best.t !== '-') {
      const v = parseInt(best.t, 10);
      if (!isNaN(v) && v >= 0 && v <= 100) score = v;
    }
    let grade = '';
    let glBest = null, glD = 99;
    for (const g of lets) {
      const d = Math.abs(g.cy - s.cy);
      if (d < glD) { glD = d; glBest = g; }
    }
    if (glBest && glD <= 12) grade = glBest.t;
    out.push({ name: s.name, score, grade });
  }
  // 页面班级标题（如 "1 AZALEA"）
  let kelas = '';
  for (const it of items) {
    if (/^\d\s+[A-Z][A-Z\s-]+$/.test(it.t) && it.y < 500) { kelas = it.t; break; }
  }
  return { rows: out, kelas };
}
"""

async def scrape_one(p, ic, grade_str=""):
    browser = await p.chromium.launch(headless=True, args=['--no-sandbox'])
    try:
        ctx = await browser.new_context(viewport={'width': 1920, 'height': 1400})
        page = await ctx.new_page()
        await page.goto(DS_URL, wait_until='domcontentloaded', timeout=45000)
        await asyncio.sleep(8)

        icf = await page.query_selector('input')
        if not icf:
            return None
        await icf.click()
        await icf.fill(ic)
        await page.keyboard.press('Enter')
        await asyncio.sleep(8)

        g = (grade_str or "").lower()
        primary = "T1-T3"
        if "form 4" in g or "form 5" in g or g.startswith("4") or g.startswith("5"):
            primary = "T4-T5"
        elif "peralihan" in g or "remove" in g:
            primary = "PERALIHAN"
        tabs_to_try = [primary] + [t for t in TABS if t != primary]

        for tab in tabs_to_try:
            try:
                await page.click(f'text={tab}')
                await asyncio.sleep(4)
            except Exception:
                pass
            data = await page.evaluate(EXTRACT_JS)
            rows = data.get('rows') or []
            scored = [{"name": r["name"], "score": r["score"], "grade": r.get("grade") or gl(r["score"])}
                      for r in rows if r.get("name") and r.get("score") is not None]
            if scored:
                return scored
        return None
    except Exception as e:
        print(f"    ❌ {e}", file=sys.stderr)
        return None
    finally:
        try:
            await browser.close()
        except Exception:
            pass

async def main(center_filter=""):
    from playwright.async_api import async_playwright

    token = get_token()
    if not token:
        print(json.dumps({"success": False, "message": "PB auth failed"}))
        return

    # 只拉中学生（DataStudio 只有 SMK PU1 的中学数据）
    sf = 'status="active" && (grade~"Form" || grade~"Peralihan")'
    if center_filter:
        sf += f' && center="{center_filter}"'
    u = f"{PB_URL}/api/collections/students/records?perPage=500&fields=id,nric,name,grade,center,class_name,school&filter={urllib.parse.quote(sf)}"
    r = subprocess.run(['curl', '-s', u, '-H', f'Authorization: {token}'], capture_output=True, text=True)
    students = json.loads(r.stdout).get('items', [])
    targets = [(s['id'], s['nric'].strip().replace('-', ''), s.get('name', ''), s.get('grade', ''))
               for s in students
               if s.get('nric') and len(re.sub(r'\D', '', s['nric'])) >= 4]
    if not targets:
        print(json.dumps({"success": False, "message": "no students with NRIC"}))
        return

    print(f"📊 {len(targets)} students ({center_filter or 'all'})", file=sys.stderr)
    results = []
    ok = 0

    async with async_playwright() as p:
        for sid, ic, name, grade_str in targets:
            print(f"  {name} ({grade_str})", file=sys.stderr)
            subjects = await scrape_one(p, ic, grade_str)
            if not subjects:
                results.append({"studentId": sid, "name": name, "status": "failed"})
                continue

            saved = 0
            for subj in subjects:
                if save(token, sid, subj['name'], subj['score'], subj['grade']):
                    saved += 1
            results.append({"studentId": sid, "name": name, "status": "ok", "subjects": saved})
            ok += 1
            print(f"    ✅ {saved}科: {', '.join(SUBJECT_MAP.get(s['name'],s['name']) + ' ' + str(s['score']) for s in subjects)}", file=sys.stderr)

    print(json.dumps({"success": True, "total": len(targets), "ok": ok, "failed": len(targets)-ok, "results": results}))

if __name__ == '__main__':
    c = sys.argv[1] if len(sys.argv) > 1 else ''
    asyncio.run(main(c))
