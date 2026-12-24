/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("j6lv4dk26e5hn2j")

  // add field
  collection.fields.addAt(17, new Field({
    "help": "",
    "hidden": false,
    "id": "number2317008269",
    "max": 24,
    "min": 0,
    "name": "hours",
    "onlyInt": false,
    "presentable": true,
    "required": false,
    "system": false,
    "type": "number"
  }))

  // update field
  collection.fields.addAt(2, new Field({
    "help": "",
    "hidden": false,
    "id": "q9kun9kn",
    "maxSelect": 1,
    "name": "leave_type",
    "presentable": false,
    "required": true,
    "system": false,
    "type": "select",
    "values": [
      "annual",
      "sick",
      "emergency",
      "maternity",
      "paternity",
      "unpaid",
      "time_off"
    ]
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("j6lv4dk26e5hn2j")

  // remove field
  collection.fields.removeById("number2317008269")

  // update field
  collection.fields.addAt(2, new Field({
    "help": "",
    "hidden": false,
    "id": "q9kun9kn",
    "maxSelect": 1,
    "name": "leave_type",
    "presentable": false,
    "required": true,
    "system": false,
    "type": "select",
    "values": [
      "annual",
      "sick",
      "emergency",
      "maternity",
      "paternity",
      "unpaid"
    ]
  }))

  return app.save(collection)
})
