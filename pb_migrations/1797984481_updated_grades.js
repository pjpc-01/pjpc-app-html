/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("mr6yhd5vbvh5whs")

  // update field
  collection.fields.addAt(2, new Field({
    "help": "",
    "hidden": false,
    "id": "0xzaaefw",
    "maxSelect": 1,
    "name": "subject",
    "presentable": false,
    "required": true,
    "system": false,
    "type": "select",
    "values": [
      "华文",
      "国文",
      "英文",
      "数学",
      "科学",
      "历史",
      "地理",
      "道德",
      "美术",
      "音乐",
      "体育",
      "其他",
      "电脑",
      "RBT",
      "伊斯兰教育",
      "阿拉伯文",
      "淡米尔文",
      "物理",
      "高级数学",
      "生物",
      "化学"
    ]
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("mr6yhd5vbvh5whs")

  // update field
  collection.fields.addAt(2, new Field({
    "help": "",
    "hidden": false,
    "id": "0xzaaefw",
    "maxSelect": 1,
    "name": "subject",
    "presentable": false,
    "required": true,
    "system": false,
    "type": "select",
    "values": [
      "华文",
      "国文",
      "英文",
      "数学",
      "科学",
      "历史",
      "地理",
      "道德",
      "美术",
      "音乐",
      "体育",
      "其他",
      "电脑",
      "RBT",
      "伊斯兰教育",
      "阿拉伯文",
      "淡米尔文"
    ]
  }))

  return app.save(collection)
})
