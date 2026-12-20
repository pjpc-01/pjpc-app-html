#!/usr/bin/env python3
"""银行月结单文字/OCR → 交易行（date / description / amount / direction / balance / category）

用法：
  python scripts/parse-bank-statement.py <file> [--month YYYY-MM]

- PDF 有文字层：pymupdf 按坐标取词（快、准）
- 扫描版 PDF / 图片：RapidOCR（前 15 页）
- 按表头列（WITHDRAWAL / DEPOSIT / BALANCE 或 DEBIT / CREDIT / BALANCE）
  把每行金额对到列里判断 出/入；没表头就按「金额, 余额」或「借, 贷, 余额」顺序猜。
- 只输出 JSON，不写库；由 /api/finance/bank-statements 存进 bank_statements.transactions。
"""
import importlib.util
import json
import re
import sys
import time
from pathlib import Path

MAX_PAGES = 15
MAX_TX = 500

# 复用收据那边的类别关键词表
_spec = importlib.util.spec_from_file_location("ocr_receipt", str(Path(__file__).with_name("ocr-receipt.py")))
_ocr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ocr)  # type: ignore[union-attr]
guess_category = _ocr.guess_category

AMOUNT_RE = re.compile(
    r"^(?:\(?-?(?:rm\s*)?\d{1,3}(?:,\d{3})*\.\d{2}\)?|\(?-?\d+\.\d{2}\)?)(?:\s*(?:cr|dr))?$",
    re.I,
)
DATE_RE = re.compile(r"^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$")
MONTHS = {m: i + 1 for i, m in enumerate(
    ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
)}
DATE_MON_RE = re.compile(r"^(\d{1,2})[\s\-]?([A-Za-z]{3})(?:[\s\-]?(\d{2,4}))?$")


def _norm(s):
    return re.sub(r"\s+", " ", str(s)).strip()


def _render_pages_from_pdf(path):
    import pymupdf

    doc = pymupdf.open(path)
    pages = []
    for i, page in enumerate(doc):
        if i >= MAX_PAGES:
            break
        words = []
        for w in page.get_text("words"):
            x0, y0, x1, y1, text = w[0], w[1], w[2], w[3], w[4]
            if text and text.strip():
                words.append({"t": text.strip(), "x0": x0, "x1": x1, "y0": y0, "y1": y1})
        pages.append({"words": words, "image": False})
    has_text = sum(len(p["words"]) for p in pages) > 20
    if has_text:
        return pages, "pdftext", len(doc)
    # 扫描版：渲染成图后再 OCR
    out = []
    for i, page in enumerate(doc):
        if i >= MAX_PAGES:
            break
        pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
        out.append({"png": pix.tobytes("png"), "words": None, "image": True})
    doc.close()
    return out, "rapidocr", len(doc)


def _ocr_words(png_bytes, tmp_suffix=".png"):
    """用 RapidOCR 识别一张图片，返回带坐标的词块。"""
    import tempfile
    from rapidocr_onnxruntime import RapidOCR

    ocr = RapidOCR()
    with tempfile.NamedTemporaryFile(suffix=tmp_suffix, delete=False) as f:
        f.write(png_bytes)
        name = f.name
    try:
        res, _ = ocr(name)
    finally:
        try:
            Path(name).unlink()
        except Exception:
            pass
    words = []
    for item in (res or []):
        box, text = item[0], str(item[1])
        if not text.strip():
            continue
        xs = [p[0] for p in box]
        ys = [p[1] for p in box]
        words.append({"t": text.strip(), "x0": min(xs), "x1": max(xs), "y0": min(ys), "y1": max(ys)})
    return words


def _image_words(path):
    return _ocr_words(Path(path).read_bytes(), Path(path).suffix or ".png")


def _group_lines(words):
    """按 y 聚成视觉行，行内按 x 排序。"""
    if not words:
        return []
    ws = sorted(words, key=lambda w: (round((w["y0"] + w["y1"]) / 2, 1), w["x0"]))
    lines = []
    cur = []
    cur_y = None
    for w in ws:
        yc = (w["y0"] + w["y1"]) / 2
        tol = max(3.0, (w["y1"] - w["y0"]) * 0.55)
        if cur_y is None or abs(yc - cur_y) <= tol:
            cur.append(w)
            cur_y = yc if cur_y is None else (cur_y * (len(cur) - 1) + yc) / len(cur)
        else:
            lines.append(sorted(cur, key=lambda x: x["x0"]))
            cur = [w]
            cur_y = yc
    if cur:
        lines.append(sorted(cur, key=lambda x: x["x0"]))
    return lines


def _amt_suffix(t):
    u = t.strip().upper()
    if u.endswith("CR"):
        return "cr"
    if u.endswith("DR"):
        return "dr"
    return ""


def _clean_amount(t):
    s = t.replace("RM", "").replace("rm", "").strip()
    suf = _amt_suffix(s)
    if suf:
        s = s[:-2].strip()
    neg = (s.startswith("(") and s.endswith(")")) or s.startswith("-")
    s = s.strip("()").replace("-", "").replace(",", "").strip()
    try:
        v = float(s)
    except ValueError:
        return None
    return -v if neg else v


def _date_from_tokens(tokens):
    """从行首 token(s) 解析日期。返回 (date_str|None, 用掉的 token 数)。"""
    if not tokens:
        return None, 0
    t0 = tokens[0]["t"]
    m = DATE_RE.match(t0)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), m.group(3)
        if 1 <= mo <= 12 and 1 <= d <= 31:
            return (f"{d:02d}/{mo:02d}/{y}", 1)
    # 02 NOV 2026 / 2 NOV
    m = DATE_MON_RE.match(t0)
    if m and m.group(2).upper() in MONTHS:
        mo = MONTHS[m.group(2).upper()]
        return (f"{int(m.group(1)):02d}/{mo:02d}/{m.group(3) or ''}", 1)
    # 02 11 2026（三个 token 分开）
    if re.match(r"^\d{1,2}$", t0) and len(tokens) > 1:
        t1 = tokens[1]["t"]
        m1 = DATE_RE.match(t1)
        if m1 and 1 <= int(t0) <= 31 and 1 <= int(m1.group(1)) <= 12:
            return (f"{int(t0):02d}/{int(m1.group(1)):02d}/{m1.group(2) or ''}", 2)
        if t1.upper() in MONTHS:
            y = tokens[2]["t"] if len(tokens) > 2 and re.match(r"^\d{2,4}$", tokens[2]["t"]) else ""
            return (f"{int(t0):02d}/{MONTHS[t1.upper()]:02d}/{y}", 2)
    return None, 0


def _year_fix(dm_y, stmt_month):
    """把 02/11/26 或 02/11 变成 2026-11-02。stmt_month 形如 '2026-11'。"""
    parts = dm_y.split("/")
    d, mo = int(parts[0]), int(parts[1])
    y = parts[2] if len(parts) > 2 else ""
    if y:
        y = int(y)
        if y < 100:
            y += 2000
    else:
        sy, sm = (int(x) for x in stmt_month.split("-")[:2]) if stmt_month else (None, None)
        if sy is None:
            return None
        y = sy if mo <= sm else sy - 1
    return f"{y:04d}-{mo:02d}-{d:02d}"


def _header_cols(line):
    """识别表头，返回 dict 列名→中心x；找不到返回 None。"""
    txt = " ".join(w["t"] for w in line).lower()
    if not (re.search(r"date|tarikh", txt) and re.search(r"desc|transaction|particular|butiran|uraian|detail", txt)):
        return None
    cols = {}
    for w in line:
        t = w["t"].lower()
        xc = (w["x0"] + w["x1"]) / 2
        if "date" in t or "tarikh" in t:
            cols.setdefault("date", xc)
        if any(k in t for k in ("desc", "transaction", "particular", "butiran", "uraian", "detail")):
            cols.setdefault("desc", xc)
        if any(k in t for k in ("withdraw", "debit", "keluar")):
            cols.setdefault("debit", xc)
        if any(k in t for k in ("deposit", "credit", "masuk")):
            cols.setdefault("credit", xc)
        if "balance" in t or "baki" in t:
            cols.setdefault("balance", xc)
    if "debit" not in cols and "credit" not in cols:
        # 有些用 "AMOUNT"+"BALANCE"，没有借贷列
        return cols if "balance" in cols else None
    return cols


def _nearest_col(xc, cols):
    best, bd = None, 1e9
    for name in ("debit", "credit", "balance"):
        if name in cols:
            d = abs(xc - cols[name])
            if d < bd:
                best, bd = name, d
    return best


IN_WORDS = re.compile(r"deposit|transfer from|trf from|received from|refund|interest|dividend|salary credit|credit interest|cash in|payment received|from ", re.I)
OUT_WORDS = re.compile(r"payment|transfer to|trf to|purchase|pos\b|duitnow|giro|autodebit|standing instruction|withdraw|fee\b|charge|cheque|cheq|bill payment|rent|fund transfer|to ", re.I)
BALANCE_ONLY = re.compile(r"opening balance|baki awal|balance b/?f|closing balance|baki akhir|balance c/?f|brought forward|carried forward", re.I)


def parse_file(path, stmt_month=""):
    t0 = time.time()
    low = path.lower()
    pages = []
    engine = "rapidocr"
    total_pages = 1
    if low.endswith(".pdf"):
        raw_pages, engine, total_pages = _render_pages_from_pdf(path)
        for p in raw_pages:
            if p.get("image"):
                p["words"] = _ocr_words(p["png"])
            pages.append(p["words"])
    else:
        pages.append(_image_words(path))

    txs = []
    cols = None
    open_bal = close_bal = None
    last_line_of_page = []

    for page_no, words in enumerate(pages):
        lines = _group_lines(words)
        last_line_of_page = lines
        for line in lines:
            txt = " ".join(w["t"] for w in line)
            if not line:
                continue
            hc = _header_cols(line)
            if hc:
                cols = hc
                continue
            if BALANCE_ONLY.search(txt):
                nums = [_clean_amount(w["t"]) for w in line if AMOUNT_RE.match(w["t"])]
                nums = [n for n in nums if n is not None]
                if nums:
                    if re.search(r"opening|awal|b/?f", txt, re.I):
                        open_bal = abs(nums[-1])
                    else:
                        close_bal = abs(nums[-1])
                continue

            dm, used = _date_from_tokens(line)
            if not dm:
                continue
            rest = line[used:]
            if not rest:
                continue

            # 金额 token
            amt_tokens = []
            desc_parts = []
            for w in rest:
                if AMOUNT_RE.match(w["t"]):
                    v = _clean_amount(w["t"])
                    if v is not None:
                        amt_tokens.append((v, (w["x0"] + w["x1"]) / 2, w["t"]))
                        continue
                desc_parts.append(w["t"])
            if not amt_tokens:
                continue
            desc = _norm(" ".join(desc_parts))
            if len(desc) > 160:
                desc = desc[:157] + "…"

            amount = None
            balance = None
            direction = ""
            if cols and len(amt_tokens) >= 1:
                debit_vals, credit_vals = [], []
                for v, xc, _raw in amt_tokens:
                    col = _nearest_col(xc, cols)
                    if col == "debit":
                        debit_vals.append(abs(v))
                    elif col == "credit":
                        credit_vals.append(abs(v))
                    else:
                        if balance is None:
                            balance = abs(v)
                if debit_vals and not credit_vals:
                    amount, direction = max(debit_vals), "out"
                elif credit_vals and not debit_vals:
                    amount, direction = max(credit_vals), "in"
                elif debit_vals and credit_vals:
                    # 同列都有？按最大那个当金额（罕见）
                    if max(debit_vals) >= max(credit_vals):
                        amount, direction = max(debit_vals), "out"
                    else:
                        amount, direction = max(credit_vals), "in"
            else:
                vals = [abs(v) for v, _x, _r in amt_tokens]
                if len(vals) == 1:
                    amount = vals[0]
                    raw = amt_tokens[0][2]
                    if _amt_suffix(raw) == "cr":
                        direction = "in"
                    elif _amt_suffix(raw) == "dr" or amt_tokens[0][0] < 0:
                        direction = "out"
                elif len(vals) == 2:
                    amount, balance = vals[0], vals[1]
                else:
                    amount, _, balance = vals[0], vals[1], vals[2]
            if amount is None or amount <= 0:
                continue
            if not direction:
                if IN_WORDS.search(desc) and not OUT_WORDS.search(desc):
                    direction = "in"
                else:
                    direction = "out"

            date_iso = _year_fix(dm, stmt_month)
            if not date_iso:
                continue
            txs.append({
                "date": date_iso,
                "description": desc,
                "amount": round(amount, 2),
                "direction": direction,
                "balance": round(balance, 2) if balance is not None else None,
                "category": guess_category([desc]) or "",
            })
            if len(txs) >= MAX_TX:
                break
        if len(txs) >= MAX_TX:
            break

    # 注意：不做「日期+描述+金额」去重 —— 同一天同金额的两笔真交易（两次 Grab、两次手续费）
    # 会被吃掉；重复表头本来就不会产生交易行。

    total_out = round(sum(t["amount"] for t in txs if t["direction"] == "out"), 2)
    total_in = round(sum(t["amount"] for t in txs if t["direction"] == "in"), 2)

    notes = []
    if total_pages > len(pages):
        notes.append(f"只读了前 {len(pages)} 页（共 {total_pages} 页）")
    if len(txs) >= MAX_TX:
        notes.append(f"只保留前 {MAX_TX} 笔交易")

    return {
        "ok": True,
        "engine": engine,
        "pages": total_pages,
        "notice": "；".join(notes),
        "ms": int((time.time() - t0) * 1000),
        "transactions": txs,
        "summary": {
            "count": len(txs),
            "out": total_out,
            "in": total_in,
            "opening_balance": open_bal,
            "closing_balance": close_bal,
        },
    }


def main():
    args = [a for a in sys.argv[1:]]
    month = ""
    if "--month" in args:
        i = args.index("--month")
        month = args[i + 1] if i + 1 < len(args) else ""
        del args[i:i + 2]
    if not args:
        print(json.dumps({"ok": False, "error": "usage: parse-bank-statement.py <file> [--month YYYY-MM]"}))
        return 1
    try:
        out = parse_file(args[0], month)
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
        return 1
    print(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
