/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const ci = app.findCollectionByNameOrId("pbc_3997175317")
  ci.fields.addAt(ci.fields.length, new Field({
    "autogeneratePattern": "", "help": "", "hidden": false, "id": "citempropby",
    "max": 0, "min": 0, "name": "proposed_by", "pattern": "", "presentable": true,
    "primaryKey": false, "required": false, "system": false, "type": "text"
  }))
  ci.fields.addAt(ci.fields.length, new Field({
    "autogeneratePattern": "", "help": "", "hidden": false, "id": "citempropnm",
    "max": 0, "min": 0, "name": "proposed_by_name", "pattern": "", "presentable": true,
    "primaryKey": false, "required": false, "system": false, "type": "text"
  }))
  ci.fields.addAt(ci.fields.length, new Field({
    "autogeneratePattern": "", "help": "", "hidden": false, "id": "citemreqid",
    "max": 0, "min": 0, "name": "request_id", "pattern": "", "presentable": true,
    "primaryKey": false, "required": false, "system": false, "type": "text"
  }))
  app.save(ci)

  const ri = app.findCollectionByNameOrId("pbc_3512399383")
  ri.fields.addAt(ri.fields.length, new Field({
    "autogeneratePattern": "", "help": "", "hidden": false, "id": "ritempropby",
    "max": 0, "min": 0, "name": "proposed_by", "pattern": "", "presentable": true,
    "primaryKey": false, "required": false, "system": false, "type": "text"
  }))
  ri.fields.addAt(ri.fields.length, new Field({
    "autogeneratePattern": "", "help": "", "hidden": false, "id": "ritempropnm",
    "max": 0, "min": 0, "name": "proposed_by_name", "pattern": "", "presentable": true,
    "primaryKey": false, "required": false, "system": false, "type": "text"
  }))
  ri.fields.addAt(ri.fields.length, new Field({
    "autogeneratePattern": "", "help": "", "hidden": false, "id": "ritemreqid",
    "max": 0, "min": 0, "name": "request_id", "pattern": "", "presentable": true,
    "primaryKey": false, "required": false, "system": false, "type": "text"
  }))
  return app.save(ri)
}, (app) => {
  const ci = app.findCollectionByNameOrId("pbc_3997175317")
  ci.fields.removeById("citempropby")
  ci.fields.removeById("citempropnm")
  ci.fields.removeById("citemreqid")
  app.save(ci)

  const ri = app.findCollectionByNameOrId("pbc_3512399383")
  ri.fields.removeById("ritempropby")
  ri.fields.removeById("ritempropnm")
  ri.fields.removeById("ritemreqid")
  return app.save(ri)
})
