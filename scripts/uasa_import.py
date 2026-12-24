"""Year-end (UASA / PBD Akhir Tahun 2026) grades import for SMK PU1.

Source: slip-pumases.vercel.app -> Google Apps Script -> Slip PBD PDF
(Ujian Akhir Sesi Akademik percentages + grades).
Class is read from the DataStudio UPSA report's class header (PB `grade` is the
next-year cohort, so it cannot be used directly).
Run with /home/pjpc/ocr-venv/bin/python (needs pymupdf).
"""
import base64, json, re, sys, time, urllib.parse, urllib.request, urllib.error

import pymupdf

PB_URL = "http://127.0.0.1:8090"
API = "https://script.google.com/macros/s/AKfycbwcKBGAoSxiXJXa6G-6PuIQXvGu5OVzcReg7WFsp-ZpQfuyARVokVFsuK3MBXISFKWtlQ/exec"
CLASSES_JSON = "/home/sacrafix/.hermes/cache/scratch/pu1_classes.json"

# verified via year-end app
CLASS_OVERRIDES = {
    "黄脩竣 WONG XIU JUN": "1 HELICONIA",
    "Wang Zi Hong": "4 ALFATEH",
}

SUBJECT_MAP = {
    "BAHASA MELAYU": "国文", "BAHASA INGGERIS": "英文", "BAHASA CINA": "华文",
    "BAHASA TAMIL": "淡米尔文", "BAHASA ARAB": "阿拉伯文",
    "MATEMATIK": "数学", "SAINS": "科学", "SEJARAH": "历史", "GEOGRAFI": "地理",
    "PENDIDIKAN MORAL": "道德", "PENDIDIKAN ISLAM": "伊斯兰教育",
    "PENDIDIKAN SENI VISUAL": "美术",
    "PENDIDIKAN JASMANI DAN PENDIDIKAN KESIHATAN": "体育",
    "PENDIDIKAN JASMANI DAN KESIHATAN": "体育",
    "PENDIDIKAN JASMANI & KESIHATAN": "体育",
    "ASAS SAINS KOMPUTER": "电脑", "REKA BENTUK DAN TEKNOLOGI": "RBT",
    "PENDIDIKAN MUZIK": "音乐", "KEMAHIRAN HIDUP": "生活技能",
    "FIZIK": "物理", "MATEMATIK TAMBAHAN": "高级数学", "BIOLOGI": "生物", "KIMIA": "化学",
}

def _env():
    env = {}
    for line in open('/home/pjpc/pjpc-app-prod/.env.local'):
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            env[k] = v.strip().strip('"').strip("'")
    return env

def pb(method, path, token, payload=None):
    headers = {'Authorization': token}
    data = None
    if payload is not None:
        headers['Content-Type'] = 'application/json'
        data = json.dumps(payload, ensure_ascii=False).encode()
    req = urllib.request.Request(PB_URL + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            txt = r.read().decode()
            return json.loads(txt) if txt else {}
    except urllib.error.HTTPError as e:
        return {'_error': e.read().decode()}

def api(params):
    url = API + '?' + urllib.parse.urlencode(params)
    try:
        with urllib.request.urlopen(url, timeout=60) as r:
            return json.load(r)
    except Exception as e:
        return {'ok': False, 'mesej': str(e)}

def parse_pbd_pdf(data):
    doc = pymupdf.open(stream=data, filetype='pdf')
    full = re.sub(r'\s+', ' ', " ".join(p.get_text() for p in doc))
    if "AKHIR TAHUN 2026" not in full or "UJIAN AKHIR SESI AKADEMIK" not in full:
        raise ValueError("not a 2026 year-end PBD slip")
    rows = []
    for page in doc:
        words = page.get_text('words')
        W = page.rect.width
        scores = [w for w in words if 0.45 * W <= w[0] <= 0.55 * W and w[4].isdigit() and 0 <= int(w[4]) <= 100]
        grades = [w for w in words if 0.55 * W <= w[0] <= 0.66 * W and w[4] in ['A', 'B', 'C', 'D', 'E', 'F']]
        left = [w for w in words if w[0] < 0.18 * W]
        for sw in scores:
            sy = (sw[1] + sw[3]) / 2
            lw = [w for w in left if abs((w[1] + w[3]) / 2 - sy) <= 22]
            if not lw:
                continue
            name = ' '.join(w[4] for w in sorted(lw, key=lambda w: (round(w[1]), w[0])))
            name = re.sub(r'\s+', ' ', name).strip().upper()
            cand = [g for g in grades if abs((g[1] + g[3]) / 2 - sy) <= 22]
            grade = cand[0][4] if cand else ''
            rows.append({'subject': name, 'score': int(sw[4]), 'grade': grade})
    return rows

def parse_spmc_pdf(data):
    doc = pymupdf.open(stream=data, filetype='pdf')
    full = re.sub(r'\s+', ' ', " ".join(p.get_text() for p in doc))
    if "PEPERIKSAAN AKHIR TAHUN" not in full or "2026" not in full:
        raise ValueError("not a 2026 year-end SPMC slip")
    lines = [l.strip() for l in "\n".join(p.get_text() for p in doc).splitlines() if l.strip()]
    rows = []
    for i, l in enumerate(lines):
        if l.isdigit() and 1 <= int(l) <= 20 and i + 3 < len(lines):
            subj, score, grade = lines[i + 1], lines[i + 2], lines[i + 3]
            if score.isdigit() and 0 <= int(score) <= 100 and re.fullmatch(r'[A-E][+-]?', grade) and re.search(r'[A-Z]{3}', subj):
                rows.append({'subject': subj.upper(), 'score': int(score), 'grade': grade})
    return rows

def name_candidates(name):
    toks = [t for t in name.split() if t.isascii() and t.isalpha()]
    out = []
    if toks:
        out.append(toks[0].upper())
        if len(toks) > 1:
            out.append(''.join(toks).upper())
    return out

def main():
    env = _env()
    auth = json.load(urllib.request.urlopen(urllib.request.Request(
        PB_URL + '/api/collections/_superusers/auth-with-password',
        data=json.dumps({'identity': env['POCKETBASE_ADMIN_EMAIL'], 'password': env['POCKETBASE_ADMIN_PASSWORD']}).encode(),
        headers={'Content-Type': 'application/json'})))['token']

    sf = 'status="active" && (grade~"Form" || grade~"Peralihan") && center="PU1"'
    q = json.load(urllib.request.urlopen(urllib.request.Request(
        PB_URL + '/api/collections/students/records?' + urllib.parse.urlencode({
            'perPage': 500, 'filter': sf,
            'fields': 'id,name,student_id,grade,class_name,nric,school'
        }), headers={'Authorization': auth})))

    classes = {x['id']: x.get('kelas', '') for x in json.load(open(CLASSES_JSON))}
    results = []
    ok = 0
    for s in q['items']:
        name = s['name']
        cls = CLASS_OVERRIDES.get(name) or classes.get(s['id'], '')
        digits = re.sub(r'\D', '', s.get('nric') or '')
        if not cls or len(digits) < 4:
            results.append({'name': name, 'status': 'skipped', 'reason': 'no class/NRIC', 'class': cls})
            continue
        ic4 = digits[-4:]
        resp = None
        used_name = ''
        for nm in name_candidates(name):
            resp = api({'aksi': 'semak', 'kelas': cls, 'ic4': ic4, 'nama': nm})
            if resp.get('ok'):
                used_name = nm
                break
            time.sleep(1)
        if not resp or not resp.get('ok'):
            results.append({'name': name, 'status': 'semak_failed', 'class': cls, 'detail': resp})
            continue
        slips = resp.get('slip', [])
        smart = next((x for x in slips if x.get('kunci') == 'patspmc' and x.get('ada')), None)
        pbd = next((x for x in slips if x.get('kunci') == 'pbd' and x.get('ada')), None)
        if not smart and not pbd:
            results.append({'name': name, 'status': 'no_slip', 'class': cls})
            continue
        rows = None
        parse_err = None
        if smart:
            sr = api({'aksi': 'slip', 'token': resp['token'], 'kunci': 'patspmc'})
            if sr.get('ok'):
                try:
                    rows = parse_spmc_pdf(base64.b64decode(sr['data']))
                except Exception as e:
                    parse_err = str(e)
        if not rows and pbd:
            sr = api({'aksi': 'slip', 'token': resp['token'], 'kunci': 'pbd'})
            if sr.get('ok'):
                try:
                    rows = parse_pbd_pdf(base64.b64decode(sr['data']))
                except Exception as e:
                    parse_err = str(e)
        if rows is None:
            results.append({'name': name, 'status': 'parse_failed', 'class': cls, 'detail': parse_err})
            continue
        saved = []
        for r in rows:
            subj = SUBJECT_MAP.get(r['subject'])
            if not subj and 'JASMANI' in r['subject']:
                subj = '体育'
            if not subj and 'SENI VISUAL' in r['subject']:
                subj = '美术'
            if not subj and 'SAINS KOMPUTER' in r['subject']:
                subj = '电脑'
            if not subj:
                saved.append({'subject': r['subject'], 'skipped': True})
                continue
            payload = {'studentId': s['id'], 'subject': subj, 'term': 'final', 'year': 2026,
                       'score': r['score'], 'grade_letter': r['grade']}
            flt = f'(studentId="{s["id"]}"&&subject="{subj}"&&term="final"&&year=2026)'
            ex = pb('GET', '/api/collections/grades/records?perPage=1&filter=' + urllib.parse.quote(flt), auth)
            if ex.get('items'):
                res = pb('PATCH', '/api/collections/grades/records/' + ex['items'][0]['id'], auth, payload)
            else:
                res = pb('POST', '/api/collections/grades/records', auth, payload)
            saved.append({'subject': subj, 'score': r['score'], 'grade': r['grade'], 'ok': 'id' in res})
        results.append({'name': name, 'status': 'ok', 'class': cls, 'name_used': used_name,
                        'subjects': saved, 'saved': sum(1 for x in saved if x.get('ok'))})
        ok += 1
        print(f"✅ {name} [{cls}] {len(rows)}科", flush=True)
        time.sleep(1)

    out = {'ok': ok, 'total': len(q['items']), 'results': results}
    json.dump(out, open('/home/sacrafix/.hermes/cache/scratch/uasa_import_out.json', 'w'), ensure_ascii=False, indent=2)
    print(json.dumps({'ok': ok, 'total': len(q['items']), 'failed': len(q['items']) - ok}, ensure_ascii=False))

if __name__ == '__main__':
    main()
