#!/usr/bin/env python3
"""TNB bill scraper v3 — login, select each account, extract billing data to JSON.
Uses Playwright stealth bypass. Dependencies: playwright (pip install playwright; playwright install chromium)"""

import asyncio, json, re, sys, os
from datetime import datetime
from playwright.async_api import async_playwright

# Credentials read from project .env.local (gitignored). Falls back to env vars.
def _load_env():
    env_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '.env.local')
    try:
        for line in open(env_file):
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                k, _, v = line.partition('=')
                v = v.strip()
                # strip surrounding single/double quotes common in .env files
                if len(v) >= 2 and v[0] == v[-1] and v[0] in ('"', "'"):
                    v = v[1:-1]
                if not os.environ.get(k.strip()):
                    os.environ[k.strip()] = v
    except FileNotFoundError:
        pass

_load_env()
TNB_EMAIL = os.environ.get("TNB_EMAIL", "")
TNB_PASSWORD = os.environ.get("TNB_PASSWORD", "")

PJPC_ACCOUNT_NUMBERS = {'220077824105', '220077881101', '220104544209'}
# 当期账单截图放这里，upsert 会把它当凭证挂到对应支出
SHOT_DIR = '/tmp/utility_shots'

BRANCH_MAP = {
    '220077824105': 'Primary',
    '220077881101': 'Primary',
    '220104544209': 'Secondary',
}

async def dismiss_all(page):
    try:
        await page.evaluate("""
            document.querySelectorAll('.modal, .modal-backdrop, [role="dialog"].modal').forEach(m => m.remove());
            document.body.classList.remove('modal-open');
            document.body.style.overflow = '';
            const sb = document.querySelector('.search-box-input, .twitter-typeahead');
            if (sb) sb.remove();
        """)
    except:
        pass
    await asyncio.sleep(0.5)
    for sel in ['button:has-text("Got It")', 'button:has-text("Skip")', 'button:has-text("Close")',
                 'button:has-text("Later")', '.close']:
        try:
            btn = await page.query_selector(sel)
            if btn and await btn.is_visible():
                await btn.click(timeout=2000)
                await asyncio.sleep(0.3)
        except:
            pass

async def extract_billing_from_body(page):
    body = await page.evaluate('() => document.body.innerText')
    body = re.sub(r'\s+', ' ', body)
    bill = {}

    acc_match = re.search(r'(BATU\s*\d+\s*\w*|PU1\s*\w*)\s+(\d{12})', body)
    if acc_match:
        bill['account_name'] = acc_match.group(1).strip()
        bill['account_number'] = acc_match.group(2)

    status_match = re.search(r'Account\s+Status:\s*(\w+)', body)
    if status_match:
        bill['status'] = status_match.group(1)

    bill_date_match = re.search(r'Bill\s*Date\s*(\d{1,2}[-/]\w{3}[-/]\d{2,4})', body)
    if bill_date_match:
        bill['bill_date'] = bill_date_match.group(1)

    # Billing Summary also carries the payable total + due date — keep them,
    # the payment reminder reads due_date and it is not derivable from bill_date.
    # 页面文字是 "Due Date: 08-Jan-2027"（带冒号），原来没带冒号匹配不到
    due_match = re.search(r'Due\s*Date\s*:?\s*(\d{1,2}[-/]\w{3}[-/]\d{2,4})', body, re.IGNORECASE)
    if due_match:
        bill['due_date'] = due_match.group(1)
    amt_due = re.search(r'Amount\s+Due\s*RM\s*([\d,.]+)', body, re.IGNORECASE)
    if amt_due:
        bill['amount_due'] = float(amt_due.group(1).replace(',', ''))

    prev_bal = re.search(r'Previous\s+Balance\s*RM\s*([\d,.]+)', body)
    if prev_bal:
        bill['previous_balance'] = float(prev_bal.group(1).replace(',', ''))

    curr_chg = re.search(r'Current\s+Charges?\s*-?RM\s*([\d,.]+)', body)
    if curr_chg:
        val = float(curr_chg.group(1).replace(',', ''))
        if 'Current Charges -RM' in body or 'Current Charges-RM' in body:
            val = -val
        bill['current_charges'] = val

    rounding = re.search(r'Rounding\s+Adjustment\s*RM\s*([\d,.]+)', body)
    if rounding:
        bill['rounding_adjustment'] = float(rounding.group(1).replace(',', ''))

    cleared = re.search(r"cleared\s+all\s+bills?\s*RM\s*([\d,.]+)", body, re.IGNORECASE)
    if cleared:
        bill['cleared_amount'] = float(cleared.group(1).replace(',', ''))

    pay_amt = re.search(r'LAST\s+PAYMENT\s+AMOUNT\s*RM\s*([\d,.]+)', body)
    if pay_amt:
        bill['last_payment_amount'] = float(pay_amt.group(1).replace(',', ''))

    pay_date = re.search(r'LAST\s+PAYMENT\s+DATE\s*(\d{1,2}[-/]\w{3}[-/]\d{2,4})', body)
    if pay_date:
        bill['last_payment_date'] = pay_date.group(1)

    return bill

async def switch_account(page, account_number, account_id):
    """Switch account by direct URL (?accountId=<GUID>).

    The dropdown click path is broken: the site's JS calls
    /AccountManagement/IndividualDashboard/CheckIsPrepaymentCA which returns
    403 {"tncRequired":true} while an updated-T&C acceptance is pending, and the
    handler's error callback silently does nothing (dashboard stays on 98B for
    every account). The dashboard honours ?accountId=<li id> directly, no T&C needed.
    """
    base = 'https://myaccount.mytnb.com.my/AccountManagement/IndividualDashboard'
    try:
        await page.goto(f'{base}?accountId={account_id}', wait_until='domcontentloaded', timeout=30000)
        await asyncio.sleep(3)
        body = await page.evaluate('() => document.body.innerText')
        if account_number in body:
            return True
        print(f"     WARN: ?accountId={account_id} 页面未出现账号 {account_number}")
    except Exception as e:
        print(f"     switch_account 失败: {e}")
    return False

async def main():
    all_bills = []

    async with async_playwright() as p:
        browser = await p.chromium.launch(
            headless=True,
            args=[
                '--no-sandbox', '--disable-blink-features=AutomationControlled',
                '--disable-dev-shm-usage',
                '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            ]
        )
        context = await browser.new_context(
            user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            viewport={'width': 1920, 'height': 1080}, locale='en-MY',
        )
        page = await context.new_page()
        await page.add_init_script("""
            Object.defineProperty(navigator, 'webdriver', { get: () => false });
            window.chrome = { runtime: {} };
        """)

        # Login
        print("[1] Logging in...")
        await page.goto('https://www.mytnb.com.my/', wait_until='networkidle', timeout=30000)
        await asyncio.sleep(2)
        await dismiss_all(page)
        await page.fill('input[placeholder*="Email"]', TNB_EMAIL)
        await page.fill('input[placeholder*="Password"], input[type="password"]', TNB_PASSWORD)
        await page.keyboard.press('Enter')
        try:
            await page.wait_for_url('**/IndividualDashboard**', timeout=20000)
        except:
            await page.wait_for_load_state('networkidle', timeout=15000)
        await asyncio.sleep(5)
        await dismiss_all(page)

        # Parse accounts
        html = await page.content()
        acc_pattern = re.findall(r'<li\s+id="([a-f0-9-]+)"[^>]*class="[^"]*accountListItem[^"]*"[^>]*>.*?(\d{12})', html, re.DOTALL)
        accounts = []
        seen_nums = set()
        for acc_id, acc_num in acc_pattern:
            if acc_num in PJPC_ACCOUNT_NUMBERS and acc_num not in seen_nums:
                seen_nums.add(acc_num)
                idx = html.find(acc_id)
                ctx = html[max(0,idx-200):idx+300]
                name_match = re.search(r'(BATU\s*\d+\s*\w*|PU1\s*\w*)', ctx)
                name = name_match.group(1).strip() if name_match else 'Unknown'
                accounts.append({'id': acc_id, 'number': acc_num, 'name': name})

        print(f"[2] Found {len(accounts)} PJPC accounts")

        for i, acc in enumerate(accounts):
            print(f"\n[3.{i+1}] {acc['name']} ({acc['number']})")
            switched = await switch_account(page, acc['number'], acc['id'])
            if not switched:
                print(f"     WARN: 切换到 {acc['number']} 失败，本账号数据不可信")

            await asyncio.sleep(2)
            await dismiss_all(page)
            bill = await extract_billing_from_body(page)
            # 页面正文里的账号/名取自表头；用账号列表的权威值覆盖，避免取到别的账号
            bill['account_name'] = acc['name']
            bill['account_number'] = acc['number']
            bill['branch'] = BRANCH_MAP.get(acc['number'], 'Unknown')
            print(f"     RM {bill.get('current_charges', 0):.2f} ({bill.get('status', '?')})")
            # 存一份当期账单页面截图，靠它当凭证（upsert 会挂到对应支出上）
            try:
                os.makedirs(SHOT_DIR, exist_ok=True)
                shot = os.path.join(SHOT_DIR, f'tnb_{acc["number"]}.png')
                await page.screenshot(path=shot, full_page=False)
                bill['screenshot'] = shot
                print(f"     📷 {shot}")
            except Exception as e:
                print(f"     screenshot 失败: {e}")
            all_bills.append(bill)

        await browser.close()

    result = {'scraped_at': datetime.now().isoformat(), 'provider': 'TNB', 'accounts': all_bills}
    with open('/tmp/tnb_bills.json', 'w') as f:
        json.dump(result, f, indent=2)
    print(f"\n✅ {len(all_bills)} accounts → /tmp/tnb_bills.json")

if __name__ == '__main__':
    asyncio.run(main())
