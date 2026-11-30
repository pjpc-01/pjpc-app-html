/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("28nx1zgejhuh9xs")

  // add field
  collection.fields.addAt(22, new Field({
    "autogeneratePattern": "",
    "help": "",
    "hidden": false,
    "id": "text1771766251",
    "max": 20,
    "min": 0,
    "name": "timetable_month",
    "pattern": "",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("28nx1zgejhuh9xs")

  // remove field
  collection.fields.removeById("text1771766251")

  return app.save(collection)
})
