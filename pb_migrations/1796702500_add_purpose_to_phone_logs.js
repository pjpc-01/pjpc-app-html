/// <reference path="../pb_data/types.d.ts" />
/**
 * 手机使用记录表：加「使用目的 / Purpose」（2026-12-08）
 * 纸本格式：No | Date | Taken At | Returned At | Duration | Purpose(✓) | Remarks
 * Purpose 五个选项：玩 Play / 上网 Internet / 回家 Go Home / 功课 Homework / 找资料 Research
 */
migrate((app) => {
  const collection = app.findCollectionByNameOrId("phone_logs")

  collection.fields.add(new Field({
    id: "pl_purpose",
    name: "purpose",
    type: "select",
    required: false,
    maxSelect: 1,
    values: ["play", "internet", "go_home", "homework", "research"],
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("phone_logs")
  collection.fields.removeById("pl_purpose")
  return app.save(collection)
})
