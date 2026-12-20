#!/usr/bin/env python3
"""收据 / 发票 OCR + 字段抽取（本地开源 RapidOCR，CPU 可跑）

用法：
  /home/pjpc/ocr-venv/bin/python scripts/ocr-receipt.py <file>          # 打印 JSON
支持 JPG / PNG / WebP / PDF（PDF 有文字层直接抽字；扫描版逐页 OCR）。

输出：
{"ok":true,"engine":"rapidocr|pdftext","pages":1,"ms":1600,
 "fields":{"date":"2026-11-28","amount":615.0,"vendor":"SLAUTOMOBILE","category":"汽油费","category_key":"cat_sm7t"},
 "lines":["..."]}

只做识别与字段猜测，不入库；会计在页面上核对后才保存。
"""
import json
import re
import sys
import time
from pathlib import Path

MAX_PDF_PAGES = 5          # 多页 PDF 只看前几页（收据/发票够用）
MAX_LINES = 80             # 回传前 80 行，避免 JSON 太大

MONEY_RE = re.compile(r"(?:rm|myr|\$)?\s*(\d{1,3}(?:[,\s]\d{3})*\.\d{2}|\d+\.\d{2})", re.I)

# 类别关键词（按顺序匹配，命中即返回；名称跟 expense_categories 的 name 一致）
CATEGORY_RULES = [
    ("汽油费", r"petrol|fuel|petronas|shell|bhp|caltex|diesel|pump|stesen minyak"),
    ("水电费", r"\btnb\b|tenaga nasional|air selangor|syabas|indah water|water bill|electricity|electric bill|utility"),
    ("网络费", r"unifi|streamyx|maxis|celcom|digi|u mobile|internet|broadband|wifi|fibre|time dotcom"),
    ("办公室租金", r"\brent\b|sewa|rental|tenancy"),
    ("医疗", r"clinic|klinik|pharmacy|farmasi|medical|hospital|dental|physio|gigi"),
    ("办公文具", r"stationery|toner|cartridge|\bink\b|printer|photocopy|printing|bookstore|popular|mph"),
    ("家具", r"furniture|ikea|mattress|sofa|chair|\btable\b|cabinet"),
    ("执照费", r"licen[cs]e|permit|lesen|quit rent|assessment"),
    ("设备维护", r"maintenance|repair|workshop|tyre|tayar|service centre|service center|air ?con|plumbing|autocare|car wash|servis|automobile|\bcar\b|vehicle"),
    ("市场推广", r"facebook|instagram|tiktok|advertis|marketing|banner|flyer|promotion|boost post"),
    ("活动杂费", r"activity|event|carnival|festival|decorat|party"),
    ("教师薪资", r"salary|gaji|payroll|wages"),
    ("借贷", r"loan|instal+ment|financing|hire purchase"),
    ("员工福利", r"staff welfare|staff allowance|staff claim|bonus|incentive"),
    ("食物", r"\b(restaurant|restoran|makan|kedai|food|cafe|kopi|bakery|kitchen|nasi|mee|chicken|pizza|burger|drink|rice|roti|teh|beverage|snack|dinner|lunch|breakfast)\b"),
]

SKIP_VENDOR = re.compile(
    r"invoice|receipt|resit|tax|gst|sst|tel\b|fax|address|jalan|lot\b|taman|road|street|www|http|@|"
    r"customer|date|no\.|no:|page|halaman|cashier|table|nota|bill to|ship to|qty|quantity|"
    r"discount|price|amount|total|subtotal|item|description|unit|co\.?reg",
    re.I,
)


def _ocr_image(path: str):
    from rapidocr_onnxruntime import RapidOCR

    ocr = RapidOCR()
    res, _ = ocr(path)
    lines = []
    for item in (res or []):
        # rapidocr: [box, text, score]
        try:
            lines.append(str(item[1]))
        except Exception:
            continue
    return lines


def _extract(path: str):
    """返回 (lines, engine, pages)。"""
    low = path.lower()
    if low.endswith(".pdf"):
        import pymupdf

        doc = pymupdf.open(path)
        pages = len(doc)
        text = ""
        for i, page in enumerate(doc):
            if i >= MAX_PDF_PAGES:
                break
            text += page.get_text() + "\n"
        if text.strip():
            lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
            return lines, "pdftext", pages
        # 扫描版 PDF：逐页渲染再 OCR
        lines = []
        tmp_pngs = []
        for i, page in enumerate(doc):
            if i >= MAX_PDF_PAGES:
                break
            pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
            p = f"/tmp/pjpc_ocr_pdf_{abs(hash(path))}_{i}.png"
            pix.save(p)
            tmp_pngs.append(p)
        for p in tmp_pngs:
            lines.extend(_ocr_image(p))
            try:
                Path(p).unlink()
            except Exception:
                pass
        return lines, "rapidocr", pages
    return _ocr_image(path), "rapidocr", 1


def _money_values(line: str):
    vals = []
    for m in MONEY_RE.finditer(line):
        raw = m.group(1).replace(",", "").replace(" ", "")
        try:
            v = float(raw)
        except ValueError:
            continue
        if 0 < v < 1_000_000:
            vals.append(v)
    return vals


def guess_amount(lines):
    total_kw = re.compile(r"(grand\s*total|jumlah|total\s*(amount|due|payable|incl|inclusive)?|amount\s*due|amount\s*payable|net\s*total|balance\s*due|to\s*pay)", re.I)
    bad = re.compile(r"sub\s*-?\s*total|subtotal|item|qty|quantity|tax|gst|sst|rounding", re.I)
    candidates = []
    for i, line in enumerate(lines):
        if not total_kw.search(line) or bad.search(line):
            continue
        vals = _money_values(line)
        if not vals and i + 1 < len(lines):
            vals = _money_values(lines[i + 1])
        candidates.extend(vals)
    if candidates:
        return round(max(candidates), 2)
    # 兜底：全文最大的两位小数金额
    allv = []
    for line in lines:
        allv.extend(_money_values(line))
    return round(max(allv), 2) if allv else None


MONTHS_MAP = {m: i + 1 for i, m in enumerate(
    ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
)}


def _date_ok(y, mo, d):
    return 2015 <= y <= 2035 and 1 <= mo <= 12 and 1 <= d <= 31


def guess_date(lines):
    text = "\n".join(lines)
    # 2026-11-28 / 2026.11.28 / 2026/11/28（允许后面紧贴时间，如 "...20262:29pm"）
    m = re.search(r"(?<!\d)(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})", text)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if _date_ok(y, mo, d):
            return f"{y:04d}-{mo:02d}-{d:02d}"
    # 28 Nov 2026 / 28-NOV-26 / 28Nov2026（OCR 常吃空格、黏时间）
    for m in re.finditer(
        r"(?<!\d)(\d{1,2})[\s\-/.]*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Za-z]*[\s\-/.,]*(20\d{2}|\d{2})(?!\d)",
        text, re.I,
    ):
        d = int(m.group(1)); mo = MONTHS_MAP[m.group(2).upper()[:3]]; y = int(m.group(3))
        if y < 100:
            y += 2000
        if _date_ok(y, mo, d):
            return f"{y:04d}-{mo:02d}-{d:02d}"
    # Nov 28, 2026
    for m in re.finditer(
        r"\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Za-z]*[\s\-.]+(\d{1,2})[\s,]+(20\d{2})",
        text, re.I,
    ):
        mo = MONTHS_MAP[m.group(1).upper()[:3]]; d = int(m.group(2)); y = int(m.group(3))
        if _date_ok(y, mo, d):
            return f"{y:04d}-{mo:02d}-{d:02d}"
    # 28/11/2026 / 28-11-26 / 28.11.2026（也允许后面黏时间）
    for m in re.finditer(r"(?<!\d)(\d{1,2})[/\-.](\d{1,2})[/\-.](20\d{2}|\d{2})", text):
        a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100:
            y += 2000
        if not (2015 <= y <= 2035):
            continue
        d, mo = (a, b) if a <= 31 else (b, a)
        if b > 12:
            d, mo = b, a
        if _date_ok(y, mo, d):
            return f"{y:04d}-{mo:02d}-{d:02d}"
    return None


def guess_vendor(lines):
    for line in lines[:12]:
        t = line.strip()
        if not (2 <= len(t) <= 48):
            continue
        if t.startswith(("*", "+", "-", "•")):
            continue
        if SKIP_VENDOR.search(t):
            continue
        letters = sum(ch.isalpha() for ch in t)
        if letters < 3:
            continue
        # 不要纯地址 / 料号：带数字的整行跳过
        if any(ch.isdigit() for ch in t):
            continue
        return re.sub(r"\s+", " ", t).strip(" -:.,")
    return None


def guess_category(lines):
    text = " ".join(lines).lower()
    for name, pattern in CATEGORY_RULES:
        if re.search(pattern, text):
            return name
    return None


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "error": "usage: ocr-receipt.py <file>"}))
        return 1
    path = sys.argv[1]
    t0 = time.time()
    try:
        lines, engine, pages = _extract(path)
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
        return 1

    amount = guess_amount(lines)
    date = guess_date(lines)
    vendor = guess_vendor(lines)
    category = guess_category(lines)
    print(json.dumps({
        "ok": True,
        "engine": engine,
        "pages": pages,
        "ms": int((time.time() - t0) * 1000),
        "fields": {
            "date": date,
            "amount": amount,
            "vendor": vendor,
            "category": category,
        },
        "lines": lines[:MAX_LINES],
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
