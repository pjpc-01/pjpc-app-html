/// <reference path="../pb_data/types.d.ts" />
/**
 * 银行月结单（2026-12-17 老板：经营支出页加个可以放 bank statement 的地方）
 * 一个月一张（也可以多张，比如两个银行账户）：月份 + 标题 + 文件（PDF/图片）+ 备注。
 * 读写全走服务端 API（规则全 null，superuser 才碰得到）。
 */
migrate((app) => {
  const collection = new Collection({
    name: "bank_statements",
    type: "base",
    system: false,
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { id: "bs_month", name: "month", type: "text", required: true, max: 10 },
      { id: "bs_title", name: "title", type: "text", required: false, max: 120 },
      { id: "bs_note", name: "note", type: "text", required: false, max: 500 },
      {
        id: "bs_file",
        name: "file",
        type: "file",
        required: true,
        maxSelect: 1,
        maxSize: 15728640,
        mimeTypes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
      },
      { id: "bs_uploaded_by", name: "uploaded_by", type: "text", required: false, max: 120 },
      { id: "bs_created", name: "created", type: "autodate", onCreate: true },
      { id: "bs_updated", name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
  })
  return app.save(collection)
}, (app) => {
  return app.delete(app.findCollectionByNameOrId("bank_statements"))
})
