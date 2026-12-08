/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("act_col_0000001")

  // add field
  collection.fields.addAt(12, new Field({
    "help": "",
    "hidden": false,
    "id": "bool2207710231",
    "name": "reg_enabled",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "bool"
  }))

  // add field
  collection.fields.addAt(13, new Field({
    "help": "",
    "hidden": false,
    "id": "json56278292",
    "maxSize": 20000,
    "name": "reg_options",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "json"
  }))

  // add field
  collection.fields.addAt(14, new Field({
    "help": "",
    "hidden": false,
    "id": "date3734165835",
    "max": "",
    "min": "",
    "name": "reg_deadline",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "date"
  }))

  // add field
  collection.fields.addAt(15, new Field({
    "autogeneratePattern": "",
    "help": "",
    "hidden": false,
    "id": "text3766920878",
    "max": 1000,
    "min": 0,
    "name": "reg_instructions",
    "pattern": "",
    "presentable": false,
    "primaryKey": false,
    "required": false,
    "system": false,
    "type": "text"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("act_col_0000001")

  // remove field
  collection.fields.removeById("bool2207710231")

  // remove field
  collection.fields.removeById("json56278292")

  // remove field
  collection.fields.removeById("date3734165835")

  // remove field
  collection.fields.removeById("text3766920878")

  return app.save(collection)
})
