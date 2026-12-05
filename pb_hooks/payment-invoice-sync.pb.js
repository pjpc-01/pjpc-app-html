/// <reference path="../pb_data/types.d.ts" />
//
// 付款一到，发票状态就跟着走（2026-12-02 加）
//
// 为什么要在库层做：发票状态以前只靠前端 hooks/usePayments.resyncInvoiceStatus 重算，
// 而它取发票那一句少传了 fullList，拿到的永远是 PB 的包装对象不是数组 → 直接 return，
// 等于从来没重算过。结果 2026-12 查出 21 张票「钱收满了还挂 issued / partially_paid」。
// 前端那句已经修了，但前端只覆盖「在页面上点的」收款；别的入口（脚本、助理、导入）
// 照样漏 —— 状态是派生数据，必须在唯一绕不过的关口（库）算。
//
// 口径（⚠️ 这是 lib/invoice-status.ts 的 deriveInvoiceStatus 的镜像 —— PB 的 JSVM
// 不能 import TS，只能照抄；改规则必须两边一起改，TS 侧有 tests/invoice-status.test.ts 兜底）：
//   已收 = Σ payments.amount where deleted != true && status not in (failed, refunded)
//   票面 > 0 且 已收 >= 票面 - 0.01 → paid
//   已收 > 0                        → partially_paid
//   已收 = 0                        → 只有原来是 paid / partially_paid 才回落 issued
//   cancelled / void / carried_forward 一律不动（作废的票别被钱复活）
//
// ⚠️ 2026-12-06 实测补充：AfterCreateSuccess 是链式的，排在后面的文件根本不跑
//    （本文件配了 console.log，只看到 audit_logs，payments 一次都没有）。
//    → 新建收款时的发票状态重算已经搬到 main.pb.js（第一个注册、跑得最稳），
//      本文件的 Create 回调留着是双保险，别指望它一定触发。
//
// ⚠️ 四条踩过的坑：
//   1. PB 0.39 只有 onRecordAfterCreateSuccess / AfterUpdateSuccess / AfterDeleteSuccess，
//      写 onRecordAfterCreateRequest 会 ReferenceError（hook 静默不注册，服务照样 active）
//   2. 这些 hook 对所有集合都触发 → 第一件事必须判 e.record.collection().name === "payments"
//   3. 任何异常一律吞掉：一个 hook bug 把收款写死比漏算严重得多
//   4. PB JSVM 每个回调独立作用域，顶层 function 在回调里取不到 → 逻辑各写一份

onRecordAfterCreateSuccess((e) => {
  try {
    if (!e.record || e.record.collection().name !== "payments") return;
    const invoiceId = String(e.record.getString("invoiceId") || "");
    if (!invoiceId) return;
    const app = e.app || $app;
    const inv = app.findRecordById("invoices", invoiceId);
    const cur = String(inv.getString("status") || "");
    if (cur === "cancelled" || cur === "void" || cur === "carried_forward") return;
    const rows = app.findRecordsByFilter(
      "payments",
      'invoiceId = "' + invoiceId + '" && deleted != true && status != "failed" && status != "refunded"',
      "", 500, 0
    );
    // ⚠️ 0.39.6 实测：在 AfterCreateSuccess 里查 payments，**查不到刚建这一条**
    //    （同一事务内列表还没它）→ 以前新建收款后发票一直是 issued，
    //    真正变 paid 要等下一次有人 PATCH 这条付款才补上（2026-12-06 抓到的）。
    //    所以这里把本条金额自己加进去，且跳过 id 相同的那一行，避免重复算。
    let paid = Number(e.record.getFloat("amount") || 0);
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].id === e.record.id) continue;
      paid += Number(rows[i].getFloat("amount") || 0);
    }
    const face = Number(inv.getFloat("totalAmount") || 0);
    let next = cur;
    if (face > 0 && paid >= face - 0.01) next = "paid";
    else if (paid > 0) next = "partially_paid";
    else if (cur === "paid" || cur === "partially_paid") next = "issued";
    if (next !== cur) {
      inv.set("status", next);
      app.save(inv);
    }
  } catch (x) {}
});

onRecordAfterUpdateSuccess((e) => {
  try {
    if (!e.record || e.record.collection().name !== "payments") return;
    const app = e.app || $app;
    const targets = [];
    const after = String(e.record.getString("invoiceId") || "");
    if (after) targets.push(after);
    try {
      const before = String(e.record.original().getString("invoiceId") || "");
      if (before && before !== after) targets.push(before);
    } catch (x0) {}
    for (let t = 0; t < targets.length; t++) {
      const invoiceId = targets[t];
      const inv = app.findRecordById("invoices", invoiceId);
      const cur = String(inv.getString("status") || "");
      if (cur === "cancelled" || cur === "void" || cur === "carried_forward") continue;
      const rows = app.findRecordsByFilter(
        "payments",
        'invoiceId = "' + invoiceId + '" && deleted != true && status != "failed" && status != "refunded"',
        "", 500, 0
      );
      let paid = 0;
      for (let i = 0; i < rows.length; i++) paid += Number(rows[i].getFloat("amount") || 0);
      const face = Number(inv.getFloat("totalAmount") || 0);
      let next = cur;
      if (face > 0 && paid >= face - 0.01) next = "paid";
      else if (paid > 0) next = "partially_paid";
      else if (cur === "paid" || cur === "partially_paid") next = "issued";
      if (next !== cur) {
        inv.set("status", next);
        app.save(inv);
      }
    }
  } catch (x) {}
});

onRecordAfterDeleteSuccess((e) => {
  try {
    if (!e.record || e.record.collection().name !== "payments") return;
    const invoiceId = String(e.record.getString("invoiceId") || "");
    if (!invoiceId) return;
    const app = e.app || $app;
    const inv = app.findRecordById("invoices", invoiceId);
    const cur = String(inv.getString("status") || "");
    if (cur === "cancelled" || cur === "void" || cur === "carried_forward") return;
    const rows = app.findRecordsByFilter(
      "payments",
      'invoiceId = "' + invoiceId + '" && deleted != true && status != "failed" && status != "refunded"',
      "", 500, 0
    );
    let paid = 0;
    for (let i = 0; i < rows.length; i++) paid += Number(rows[i].getFloat("amount") || 0);
    const face = Number(inv.getFloat("totalAmount") || 0);
    let next = cur;
    if (face > 0 && paid >= face - 0.01) next = "paid";
    else if (paid > 0) next = "partially_paid";
    else if (cur === "paid" || cur === "partially_paid") next = "issued";
    if (next !== cur) {
      inv.set("status", next);
      app.save(inv);
    }
  } catch (x) {}
});
