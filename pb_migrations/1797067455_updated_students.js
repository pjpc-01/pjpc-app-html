/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("yot737rl8uqqnh8")

  // update field
  collection.fields.addAt(3, new Field({
    "autogeneratePattern": "",
    "help": "写 Peralihan / Standard 1-6 / Form 1-6 / 明年新生。填 8 这类旧写法会被系统自动改成 Form 2；乱填会被拒绝。",
    "hidden": false,
    "id": "3wbmmtug",
    "max": 0,
    "min": 0,
    "name": "grade",
    "pattern": "",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("yot737rl8uqqnh8")

  // update field
  collection.fields.addAt(3, new Field({
    "autogeneratePattern": "",
    "help": "可填：Peralihan / Standard 1-6 / Form 1-6 / 明年新生（或留空）。不接受数字或中文年级名，防止再出现「8」这种脏值。",
    "hidden": false,
    "id": "3wbmmtug",
    "max": 0,
    "min": 0,
    "name": "grade",
    "pattern": "^(Peralihan|Standard [1-6]|Form [1-6]|明年新生)?$",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }))

  return app.save(collection)
})
