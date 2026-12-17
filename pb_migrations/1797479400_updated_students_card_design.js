/// <reference path="../pb_data/types.d.ts" />
/**
 * 学生卡设计（2026-12-17）
 *  - card_theme：卡面主题 id（lib/card-themes.ts 里的预设，空 = 默认午夜蓝）
 *  - card_bg：学生自己上传的卡面背景图（不看主题，有图就用图）
 */
migrate((app) => {
  const collection = app.findCollectionByNameOrId("yot737rl8uqqnh8")

  // add field card_theme
  collection.fields.add(new Field({
    "autogeneratePattern": "",
    "help": "",
    "hidden": false,
    "id": "text_cdtheme1",
    "max": 40,
    "min": 0,
    "name": "card_theme",
    "pattern": "",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }))

  // add field card_bg (image)
  collection.fields.add(new Field({
    "help": "",
    "hidden": false,
    "id": "file_cdbg001",
    "maxSelect": 1,
    "maxSize": 5242880,
    "mimeTypes": [
      "image/jpeg",
      "image/png",
      "image/webp"
    ],
    "name": "card_bg",
    "presentable": false,
    "protected": false,
    "required": false,
    "system": false,
    "thumbs": [
      "600x600"
    ],
    "type": "file"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("yot737rl8uqqnh8")
  collection.fields.removeById("text_cdtheme1")
  collection.fields.removeById("file_cdbg001")
  return app.save(collection)
})
