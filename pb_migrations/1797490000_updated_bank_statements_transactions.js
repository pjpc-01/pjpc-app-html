/// <reference path="../pb_data/types.d.ts" />
/**
 * 银行月结单自动读交易行（2026-12-19 老板：bank statement 放进去要自己读取）
 * bank_statements 加 transactions（json：date/description/amount/direction/balance/category 数组）
 * 与 parse_error（text）。文件上传/重读时由服务端写入，前端只读。
 */
migrate((app) => {
  const collection = app.findCollectionByNameOrId("bank_statements")
  collection.fields.add(new Field({
    id: "bs_tx",
    name: "transactions",
    type: "json",
    required: false,
    maxSize: 2000000,
  }))
  collection.fields.add(new Field({
    id: "bs_perr",
    name: "parse_error",
    type: "text",
    required: false,
    max: 500,
  }))
  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("bank_statements")
  collection.fields.removeById("bs_tx")
  collection.fields.removeById("bs_perr")
  return app.save(collection)
})
