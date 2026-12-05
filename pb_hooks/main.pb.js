/// <reference path="../pb_data/types.d.ts" />
//
// PJPC 审计日志 —— 任何写操作自动落一条 audit_logs（何时、改哪条、前后值、来源）
//
// 背景：出现过「薪资记录少了 7 条，查不出是谁删的」——PB 自带请求日志只有
// userAgent=node（请求都经 Next 代理），区分不了浏览器 / agent / 脚本。
//
// ⚠️ PB JSVM 实测坑（0.39.6，都踩过）：
//   1. 顶层 function / const 不共享给 hook 回调（甚至影响加载）→ 一切内联。
//   2. `e.collection` 是 undefined；`e.record.collectionName` 也不存在
//      → 取集合名只能用 `e.record.collection().name`。
//   3. 改完文件要**完整重启 PB**，hooksWatch 的自动重载不可靠。
// 全程 try/catch：审计失败绝不影响业务。

onRecordAfterCreateSuccess((e) => {
  try {
    const app = e.app || $app;
    const rec = e.record;
    let cname = "";
    try { cname = rec && rec.collection ? rec.collection().name : ""; } catch (x0) {}
    if (app && rec && cname && cname !== "audit_logs" && cname !== "schedules") {
      const coll = app.findCollectionByNameOrId("audit_logs");
      if (coll) {
        const a = new Record(coll);
        a.set("action", "create:" + cname);
        a.set("description", cname + " #" + rec.id);
        let actor = "";
        try {
          // PB 0.39 里 e.httpContext 拿不到请求头（实测一直静默失败）→ 用 e.requestInfo()
          let hdrs = null;
          try { const ri = e.requestInfo ? e.requestInfo() : null; if (ri && ri.headers) hdrs = ri.headers; } catch (x) {}
          if (!hdrs) { try { if (e.httpContext && typeof e.httpContext.request === "function") hdrs = e.httpContext.request().header; } catch (x) {} }
          if (hdrs) {
            const g = (k) => (typeof hdrs.get === "function" ? hdrs.get(k) : (hdrs[k] || hdrs[k.toLowerCase()] || ""));
            actor = String(g("x-actor") || "");
          }
          if (!actor) {
            try { const ri2 = e.requestInfo ? e.requestInfo() : null; if (ri2 && ri2.auth && ri2.auth.get) actor = String(ri2.auth.get("email") || ri2.auth.get("name") || ""); } catch (x) {}
          }
        } catch (x) {}
        // 没有操作人 = 用管理员 token 直连 API 的脚本（2026-11-27 改 74 张票号就是这种）。
        // 以前留空，事后追不到是谁干的；现在至少标出「不是人手点的」。
        if (actor) { try { actor = decodeURIComponent(actor); } catch (x) {} a.set("user_name", actor.slice(0, 500)); }
        else { a.set("user_name", "系统/API（无账号）"); }
        a.set("metadata", JSON.stringify({ collection: cname, record_id: rec.id, action: "create" }));
        app.save(a);
      }
    }
  } catch (err) {
    console.log("[audit] create 失败(已忽略): " + err);
  }

  // 收款一到，发票状态跟着走（2026-12-06 从 payment-invoice-sync.pb.js 搬过来）
  // 为什么搬家：0.39.6 实测 AfterCreateSuccess 是链式的，前面某个 hook 不 e.next()
  // 整条链就停 —— payment-invoice-sync.pb.js 排在最后，create 回调根本没跑过
  // （文件里加 console.log 只看到 audit_logs，看不到 payments）。这个文件是第一个
  // 注册的，跑得最稳，所以状态重算放这里。
  // 口径与 lib/invoice-status.ts 一致，两边一起改。
  try {
    if (e.record && e.record.collection().name === "payments") {
      const app2 = e.app || $app;
      const invoiceId = String(e.record.getString("invoiceId") || "");
      if (invoiceId) {
        const inv = app2.findRecordById("invoices", invoiceId);
        const cur = String(inv.getString("status") || "");
        if (cur !== "cancelled" && cur !== "void" && cur !== "carried_forward") {
          const rows = app2.findRecordsByFilter(
            "payments",
            'invoiceId = "' + invoiceId + '" && deleted != true && status != "failed" && status != "refunded"',
            "", 500, 0
          );
          // 刚建这条在同一事务里查不到 → 自己加上去，且跳过同 id 的行免得算两次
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
            app2.save(inv);
          }
        }
      }
    }
  } catch (err2) {
    console.log("[inv-sync] create 重算失败(已忽略): " + err2);
  }

  e.next();
});

onRecordAfterUpdateSuccess((e) => {
  try {
    const app = e.app || $app;
    const rec = e.record;
    let cname = "";
    try { cname = rec && rec.collection ? rec.collection().name : ""; } catch (x0) {}
    if (app && rec && cname && cname !== "audit_logs" && cname !== "schedules") {
      let changes = {};
      let hasChange = false;
      try {
        const orig = rec.original();
        const fields = rec.collection().fields;
        for (let i = 0; i < fields.length; i++) {
          const k = fields[i].name;
          if (k === "updated" || k === "created" || k === "id") continue;
          const nowV = rec.get(k);
          const wasV = orig ? orig.get(k) : undefined;
          if (JSON.stringify(nowV) !== JSON.stringify(wasV)) {
            changes[k] = { from: wasV, to: nowV };
            hasChange = true;
          }
        }
      } catch (x) {}
      if (hasChange) {
        const coll = app.findCollectionByNameOrId("audit_logs");
        if (coll) {
          const a = new Record(coll);
          a.set("action", "update:" + cname);
          a.set("description", cname + " #" + rec.id);
          let actor = "";
          try {
            // PB 0.39 里 e.httpContext 拿不到请求头 → 用 e.requestInfo()
            let hdrs = null;
            try { const ri = e.requestInfo ? e.requestInfo() : null; if (ri && ri.headers) hdrs = ri.headers; } catch (x) {}
            if (!hdrs) { try { if (e.httpContext && typeof e.httpContext.request === "function") hdrs = e.httpContext.request().header; } catch (x) {} }
            if (hdrs) {
              const g = (k) => (typeof hdrs.get === "function" ? hdrs.get(k) : (hdrs[k] || hdrs[k.toLowerCase()] || ""));
              actor = String(g("x-actor") || "");
            }
            if (!actor) {
              try { const ri2 = e.requestInfo ? e.requestInfo() : null; if (ri2 && ri2.auth && ri2.auth.get) actor = String(ri2.auth.get("email") || ri2.auth.get("name") || ""); } catch (x) {}
            }
          } catch (x) {}
          // 没有操作人 = 管理员 token 直连 API 的脚本（2026-11-27 改 74 张票号就是这种）。
          // 以前留空，事后追不到是谁干的；现在至少标出「不是人手点的」。
          if (actor) { try { actor = decodeURIComponent(actor); } catch (x) {} a.set("user_name", actor.slice(0, 500)); }
          else { a.set("user_name", "系统/API（无账号）"); }
          a.set("description", cname + " #" + rec.id + " | " + JSON.stringify(changes).slice(0, 800));
          a.set("metadata", JSON.stringify({ collection: cname, record_id: rec.id, action: "update", changes: changes }));
          app.save(a);
        }
      }
    }
  } catch (err) {
    console.log("[audit] update 失败(已忽略): " + err);
  }
  e.next();
});

onRecordAfterDeleteSuccess((e) => {
  try {
    const app = e.app || $app;
    const rec = e.record;
    let cname = "";
    try { cname = rec && rec.collection ? rec.collection().name : ""; } catch (x0) {}
    if (app && rec && cname && cname !== "audit_logs" && cname !== "schedules") {
      const coll = app.findCollectionByNameOrId("audit_logs");
      if (coll) {
        const a = new Record(coll);
        a.set("action", "delete:" + cname);
        a.set("description", cname + " #" + rec.id);
        let actor = "";
        try {
          // PB 0.39 里 e.httpContext 拿不到请求头（实测一直静默失败）→ 用 e.requestInfo()
          let hdrs = null;
          try { const ri = e.requestInfo ? e.requestInfo() : null; if (ri && ri.headers) hdrs = ri.headers; } catch (x) {}
          if (!hdrs) { try { if (e.httpContext && typeof e.httpContext.request === "function") hdrs = e.httpContext.request().header; } catch (x) {} }
          if (hdrs) {
            const g = (k) => (typeof hdrs.get === "function" ? hdrs.get(k) : (hdrs[k] || hdrs[k.toLowerCase()] || ""));
            actor = String(g("x-actor") || "");
          }
          if (!actor) {
            try { const ri2 = e.requestInfo ? e.requestInfo() : null; if (ri2 && ri2.auth && ri2.auth.get) actor = String(ri2.auth.get("email") || ri2.auth.get("name") || ""); } catch (x) {}
          }
        } catch (x) {}
        // 没有操作人 = 用管理员 token 直连 API 的脚本（2026-11-27 改 74 张票号就是这种）。
        // 以前留空，事后追不到是谁干的；现在至少标出「不是人手点的」。
        if (actor) { try { actor = decodeURIComponent(actor); } catch (x) {} a.set("user_name", actor.slice(0, 500)); }
        else { a.set("user_name", "系统/API（无账号）"); }
        a.set("metadata", JSON.stringify({ collection: cname, record_id: rec.id, action: "delete" }));
        app.save(a);
      }
    }
  } catch (err) {
    console.log("[audit] delete 失败(已忽略): " + err);
  }
  e.next();
});

// ============================================================================
// 凭证编号：一张票一个号 —— 发票 / 收款 / 收据 共用同一串数字
//   发票 INV-202612-093 → 收款 RCV-202612-093 → 收据 RCP-202612-093
//   2026-12-04 院长：「发票号码和付款和收据能不能一样，全都不一样搞到这么乱」
//   以前三条流水各排各的（INV 按月、RCV 按月、RCP 按整年），同一个家长同一笔钱
//   手上三个不相关的号，没法对账。现在一律跟发票号走；一票多笔收款加 -2 / -3。
//   支出 EXP- / 退款 REF- 仍按当月流水（它们不挂发票）。
// ============================================================================
onRecordCreateRequest((e) => {
  try {
  function pad3(n) { let s = String(n); while (s.length < 3) { s = "0" + s; } return s; }

  // 从发票号里取「YYYYMM-###」（INV-202612-093 → 202612-093）
  function tailOfInvoice(inv) {
    try {
      const num = String(inv.get("invoiceNumber") || "");
      const m = num.match(/^INV-(\d{6})-(\d+)$/);
      if (m) return m[1] + "-" + m[2];
    } catch (x) {}
    return "";
  }

  function takenIn(col, field, value) {
    try {
      const f = field + ' = "' + value + '"';
      const rows = $app.findRecordsByFilter(col, f, "", 1, 0);
      return rows && rows.length > 0;
    } catch (x) { return false; }
  }

  // 同一张票的第 n 张单据：093 → 093-2 → 093-3
  function uniqueTail(col, field, base) {
    let cand = base, i = 1;
    while (takenIn(col, field, cand)) {
      i = i + 1;
      cand = base + "-" + i;
      if (i > 50) break;
    }
    return cand;
  }
    const rec = e.record;
    let cname = "";
    try { cname = rec && rec.collection ? rec.collection().name : ""; } catch (x0) {}

    if (rec && (cname === "payments" || cname === "receipts")) {
      // 1) 找出这张单据挂在哪张发票上
      let invId = "";
      if (cname === "payments") {
        try { invId = String(rec.get("invoiceId") || ""); } catch (xa) {}
      } else {
        try {
          const pid = String(rec.get("paymentId") || "");
          if (pid) {
            const pay = $app.findRecordById("payments", pid);
            if (pay) invId = String(pay.get("invoiceId") || "");
          }
        } catch (xb) {}
      }

      // 2) 有发票 → 用发票的后半段；没有 → 走原来的当月流水
      let inv = null;
      if (invId) {
        try { inv = $app.findRecordById("invoices", invId); } catch (xc) {}
      }
      const tail = inv ? tailOfInvoice(inv) : "";

      if (cname === "payments") {
        let cur = "";
        try { cur = String(rec.get("voucher_no") || ""); } catch (xd) {}
        if (tail !== "") {
          // 有发票：一律用发票号（客户端算出来的当月流水号会被覆盖）
          rec.set("voucher_no", uniqueTail("payments", "voucher_no", "RCV-" + tail));
        } else if (cur === "") {
          const d = new Date();
          let mm = String(d.getMonth() + 1);
          if (mm.length < 2) { mm = "0" + mm; }
          const head = "RCV-" + String(d.getFullYear()) + mm + "-";
          let n = 0;
          try {
            const list = $app.findRecordsByFilter("payments", "voucher_no ~ '" + head + "'", "-voucher_no", 1, 0);
            if (list && list.length > 0) {
              const last = String(list[0].get("voucher_no") || "");
              const num = parseInt(last.substring(head.length), 10);
              if (!isNaN(num)) { n = num; }
            }
          } catch (xe) {}
          rec.set("voucher_no", head + pad3(n + 1));
        }
      } else {
        // receipts：号跟发票走
        if (tail !== "") {
          rec.set("receiptNumber", uniqueTail("receipts", "receiptNumber", "RCP-" + tail));
        }
      }
    } else if (rec && cname) {
      // 支出 / 退款：沿用当月流水
      let prefix = "";
      if (cname === "expenses") { prefix = "EXP"; }
      else if (cname === "refunds") { prefix = "REF"; }
      if (prefix !== "") {
        let cur = "";
        try { cur = String(rec.get("voucher_no") || ""); } catch (xg) {}
        if (cur === "") {
          const d = new Date();
          let mm = String(d.getMonth() + 1);
          if (mm.length < 2) { mm = "0" + mm; }
          const head = prefix + "-" + String(d.getFullYear()) + mm + "-";
          let n = 0;
          try {
            const list = $app.findRecordsByFilter(cname, "voucher_no ~ '" + head + "'", "-voucher_no", 1, 0);
            if (list && list.length > 0) {
              const last = String(list[0].get("voucher_no") || "");
              const num = parseInt(last.substring(head.length), 10);
              if (!isNaN(num)) { n = num; }
            }
          } catch (x2) {}
          rec.set("voucher_no", head + pad3(n + 1));
        }
      }
    }
  } catch (err) {
    console.log("[voucher] 生成失败(已忽略): " + err);
  }
  e.next();
});
