/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("lcrhjo4xaluxd0q")

  // add field
  collection.fields.addAt(11, new Field({
    "autogeneratePattern": "",
    "help": "同一张收据分摊到两个分行时，两条记录共用这个组号",
    "hidden": false,
    "id": "spgrp0000000001",
    "max": 100,
    "min": 0,
    "name": "split_group",
    "pattern": "",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("lcrhjo4xaluxd0q")

  // remove field
  collection.fields.removeById("spgrp0000000001")

  return app.save(collection)
})
