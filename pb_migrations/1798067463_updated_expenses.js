/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("lcrhjo4xaluxd0q")

  // add field
  collection.fields.addAt(12, new Field({
    "hidden": false,
    "id": "del000000000001",
    "name": "deleted",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "bool"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("lcrhjo4xaluxd0q")

  // remove field
  collection.fields.removeById("del000000000001")

  return app.save(collection)
})
