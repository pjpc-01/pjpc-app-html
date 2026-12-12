/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("yot737rl8uqqnh8")

  // add field
  collection.fields.addAt(33, new Field({
    "help": "停学日期：到这一天系统自动把学生转成停学（withdrawn），积分/卡片一并关闭。留空=不停学。",
    "hidden": false,
    "id": "date3304858562",
    "max": "",
    "min": "",
    "name": "leave_date",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "date"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("yot737rl8uqqnh8")

  // remove field
  collection.fields.removeById("date3304858562")

  return app.save(collection)
})
