/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("djvae07iufj859g")

  // add field
  collection.fields.addAt(29, new Field({
    "help": "",
    "hidden": false,
    "id": "bool2738858309",
    "name": "parentChatEnabled",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "bool"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("djvae07iufj859g")

  // remove field
  collection.fields.removeById("bool2738858309")

  return app.save(collection)
})
