/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("act_col_0000001")

  // add field
  collection.fields.addAt(11, new Field({
    "help": "",
    "hidden": false,
    "id": "file142008537",
    "maxSelect": 100,
    "maxSize": 10485760,
    "mimeTypes": null,
    "name": "photos",
    "presentable": false,
    "protected": false,
    "required": false,
    "system": false,
    "thumbs": null,
    "type": "file"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("act_col_0000001")

  // remove field
  collection.fields.removeById("file142008537")

  return app.save(collection)
})
