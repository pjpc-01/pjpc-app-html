/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("pbc_2894519764")

  // add field
  collection.fields.addAt(11, new Field({
    "help": "false = 已屏蔽（学生已停/退学/删档），页面不显示；由 codex-sync 自动维护",
    "hidden": false,
    "id": "bool2058414169",
    "name": "visible",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "bool"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_2894519764")

  // remove field
  collection.fields.removeById("bool2058414169")

  return app.save(collection)
})
