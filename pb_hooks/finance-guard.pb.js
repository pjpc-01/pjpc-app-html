/// <reference path="../pb_data/types.d.ts" />
//
// 财务 / 薪资 的两条硬规矩（2026-11-21 加）
//
//  1. 已收过钱的发票不能直接作废 —— 钱会变成无主
//  2. 已发薪（status=paid）的薪资记录，金额字段锁死，要改先退回草稿
//
// ⚠️ 照 monthly-lock.pb.js 的三条铁律：
//   1. 顶层 function/const 不共享给 hook 回调 → 一切内联
//   2. 只拦 update request（新建不拦）
//   3. **出错一律放行**：查不到、解析失败 → 当没锁，绝不能因为一个 bug 把写入全锁死

// ── 发票：作废前必须有"钱已处理"的出口 ─────────────────────
onRecordUpdateRequest((e) => {
  let block = false;
  let paid = 0;
  try {
    const app = e.app || $app;
    const nextStatus = String(e.record.getString("status") || "");
    let prevStatus = "";
    try { prevStatus = String(e.record.original().getString("status") || "") } catch (x0) {}
    if (nextStatus === "cancelled" && prevStatus !== "cancelled") {
      const rows = app.findRecordsByFilter(
        "payments",
        'invoiceId = "' + e.record.id + '" && deleted != true && status != "failed"',
        "", 200, 0);
      if (rows && rows.length) {
        for (let i = 0; i < rows.length; i++) {
          paid += Number(rows[i].getFloat("amount") || 0);
        }
      }
      block = paid > 0.005;
    }
  } catch (x1) { block = false; }
  if (block) {
    throw new BadRequestError(
      "这张票已经收过 RM" + paid.toFixed(2) + "，不能直接作废。" +
      "先把这笔钱转成下期抵扣（或走退款登记），再来作废。");
  }
  e.next();
}, "invoices")

// ── 薪资：已发薪的金额字段锁死 ──────────────────────────────
onRecordUpdateRequest((e) => {
  let block = false;
  let changed = "";
  try {
    let prevStatus = "";
    try { prevStatus = String(e.record.original().getString("status") || "") } catch (x0) {}
    if (prevStatus === "paid") {
      // 允许：改备注、改银行流水号、状态退回 draft / approved
      // 禁止：动任何金额、工时、月份、教师
      const moneyFields = [
        "base_salary", "allowances", "allowance_travel", "bonus", "commission",
        "overtime_pay", "gross_salary", "net_salary",
        "epf_deduction", "socso_deduction", "eis_deduction", "tax_deduction", "other_deductions",
        "hours_worked", "overtime_hours", "month", "year", "teacher_id"
      ];
      const orig = e.record.original();
      for (let i = 0; i < moneyFields.length; i++) {
        const f = moneyFields[i];
        const before = String(orig.get(f));
        const after = String(e.record.get(f));
        if (before !== after) { changed = f; break; }
      }
      const beforeItems = JSON.stringify(orig.get("allowance_items") || []);
      const afterItems = JSON.stringify(e.record.get("allowance_items") || []);
      if (!changed && beforeItems !== afterItems) changed = "allowance_items";
      const beforeBonus = JSON.stringify(orig.get("bonus_items") || []);
      const afterBonus = JSON.stringify(e.record.get("bonus_items") || []);
      if (!changed && beforeBonus !== afterBonus) changed = "bonus_items";
      block = changed !== "";
    }
  } catch (x1) { block = false; }
  if (block) {
    throw new ForbiddenError(
      "这条薪资已经是「已发薪」，金额不能改（改的是 " + changed + "）。" +
      "真的算错了：先把状态退回「草稿」，改完再批准、发薪 —— 退回这一步会留在审计记录里。");
  }
  e.next();
}, "teacher_salary_records")


// ── 发票：票号永久锁定；已发/已收钱的票金额锁定（2026-12-04 加）──────────
//
// 事故背景（11-27）：凌晨 02:51 一次性把 74 张票号从 202611-xxx 改成 202612-xxx，
// 其中 INV-202611-102（周旭学，院长手工给了 50% 折扣 RM340）被改成 202612-113；
// 同日 11:27:40 又跑了一次批量重算，把金额从 340 覆盖回 680 —— 折扣被抹掉。
// 家长手里拿着旧票号的 PDF，院长的 340 也对不上账。
// 两次都走管理员令牌，审计的 user_name 是空的，查不出是谁点的。
//
// 规则（放在库这一层，任何脚本 / 接口 / agent 都绕不过去）：
//   1. **票号**：只要不是 draft，就永远不许改 —— 票号印在 PDF 上，改了家长那张就作废。
//   2. **金额/明细/折扣/账期/开票日**：满足任一条就锁死 ——
//        a) sent=true 或 sent_at 有值（家长已收到）
//        b) 已经有一笔非删除的收款
//        c) 状态是 paid / partially_paid
//      还没发、也没收过钱的 issued / unpaid 票仍然可以改（院长发现算错了要能修）。
//   3. 未付款的票要改就先看这里：真要连票号都换，只能先把状态改回 draft（会留审计），
//      或者由管理员直接在数据库层处理。
//   允许改的：备注、到期日、状态、sent 标记 —— 这些不影响家长手里那张纸。
onRecordUpdateRequest((e) => {
  let block = false;
  let changed = "";
  let reason = "";
  try {
    const app = e.app || $app;
    const orig = e.record.original();
    const prevStatus = String(orig.getString("status") || "");
    const nextStatus = String(e.record.getString("status") || "");
    const isDraft = prevStatus === "draft" || prevStatus === "";

    // 0. 防洗白（2026-12-06 补）：已发 / 已收钱的票不许退回 draft。
    //    12-05 助手就是走 issued → draft → 改票号 → 再 issued 绕过票号锁的，
    //    那一翻就把「非草稿不许改号」这条规则整个绕开了。
    let hasMoney = false;
    try {
      const prows0 = app.findRecordsByFilter(
        "payments",
        'invoiceId = "' + e.record.id + '" && deleted != true && status != "failed"',
        "", 1, 0);
      hasMoney = !!(prows0 && prows0.length);
    } catch (xP0) {}
    const wasSentOrig = String(orig.get("sent")) === "true" || String(orig.get("sent_at") || "") !== "";
    const frozenOrig = hasMoney || wasSentOrig;

    if (nextStatus === "draft" && prevStatus !== "draft" && frozenOrig) {
      block = true;
      changed = "status→draft";
      reason = "cancel-draft";
    }

    // 1. 票号：非 draft 一律不许改；就算是 draft，只要收过钱 / 发出去过也不许改
    if (!block && String(orig.getString("invoiceNumber") || "") !== String(e.record.getString("invoiceNumber") || "")) {
      if (!isDraft || frozenOrig) { changed = "invoiceNumber"; reason = frozenOrig ? "frozen" : "cancelled"; }
    }

    // 2. 金额类字段：已发 / 已收钱 / 已付款才锁
    if (!changed) {
      let frozen = false;
      const wasSent = String(orig.get("sent")) === "true" || String(orig.get("sent_at") || "") !== "";
      if (wasSent) frozen = true;
      if (!frozen && (prevStatus === "paid" || prevStatus === "partially_paid")) frozen = true;
      if (!frozen) {
        try {
          const paid = app.findRecordsByFilter(
            "payments",
            'invoiceId = "' + e.record.id + '" && deleted != true && status != "failed"',
            "", 1, 0);
          if (paid && paid.length) frozen = true;
        } catch (xP) {}
      }
      if (frozen) {
        const money = ["totalAmount", "amount", "discount", "discountType", "period", "issueDate"];
        for (let i = 0; i < money.length; i++) {
          const f = money[i];
          if (String(orig.get(f)) !== String(e.record.get(f))) { changed = f; break; }
        }
        if (!changed) {
          const b = JSON.stringify(orig.get("items") || []);
          const a = JSON.stringify(e.record.get("items") || []);
          if (b !== a) changed = "items";
        }
        // 出口：把票面对齐「已经收到的钱」是允许的 ——
        // 2026-12-04 院长的场景：11 月票写成 576（含杂费 180 + 折扣 44），家长实付 390，
        // 票面要改成 390 才能跟收据对上。钱没多收也没少收，只是纸跟钱对齐。
        // 反过来把票面改大（往家长身上多收）永远不许。
        if (changed) {
          try {
            let paidSum = 0;
            const prows = app.findRecordsByFilter(
              "payments",
              'invoiceId = "' + e.record.id + '" && deleted != true && status != "failed"',
              "", 200, 0);
            for (let i = 0; i < (prows ? prows.length : 0); i++) paidSum += Number(prows[i].getFloat("amount") || 0);
            const nextTotal = Number(e.record.getFloat("totalAmount") || 0);
            if (paidSum > 0.005 && Math.abs(nextTotal - paidSum) < 0.011) {
              changed = "";
            }
          } catch (xPay) {}
        }
        reason = "sent";
      }
    }
    block = changed !== "";
  } catch (x1) { block = false; }
  if (block) {
    if (reason === "cancel-draft") {
      throw new ForbiddenError(
        "这张票已经发出去 / 已经收过钱，不能退回草稿。" +
        "退回草稿再改号等于绕过财务锁（12-05 就是这么绕的）。真要动，先处理掉对应的收款（退款或转下期抵扣）。");
    }
    if (reason === "cancelled") {
      throw new ForbiddenError(
        "票号不能改：这张票已经开出去了（状态 " + "非草稿" + "），改号会让家长手里那张 PDF 变成废纸。" +
        "真要换号：先把状态改回「草稿」（这一步会留在审计里）。");
    }
    throw new ForbiddenError(
      "这张票已经发出去 / 已经收过钱，" + changed + " 不能再改。" +
      "真要改：先确认对应收款怎么处理（退款或转下期抵扣），再由管理员处理；不要直接覆盖金额。");
  }
  e.next();
}, "invoices")
