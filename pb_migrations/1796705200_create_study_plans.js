/// <reference path="../pb_data/types.d.ts" />
/**
 * 学生学习计划（打勾计划），2026-12-11
 *
 * 来源：老板发的「30 天烘焙打勾计划」PDF —— 每天一个小任务，学生自己打勾，家长和老师看得到进度。
 * 一个学生一条：items 存任务清单（含周分组），progress 存「第 N 天 → 打勾日期」，
 * 这样以后换别的计划（钢琴 30 天、阅读 21 天…）只改 items，不用动表结构。
 */
migrate((app) => {
  const collection = new Collection({
    id: "pbc_studyplans1",
    name: "study_plans",
    type: "base",
    system: false,
    fields: [
      { id: "spsstudent", name: "student", type: "relation", required: true, maxSelect: 1, collectionId: "yot737rl8uqqnh8", cascadeDelete: false },
      { id: "spstitle", name: "title", type: "text", required: false, max: 160 },
      { id: "spstemplate", name: "template", type: "text", required: false, max: 60 },
      { id: "spsstart", name: "start_date", type: "date", required: false },
      { id: "spsitems", name: "items", type: "json", required: false, maxSize: 200000 },
      { id: "spsprogress", name: "progress", type: "json", required: false, maxSize: 50000 },
      { id: "spsnote", name: "note", type: "text", required: false, max: 500 },
      { id: "spsby", name: "assigned_by", type: "text", required: false, max: 160 },
      { id: "spsactive", name: "active", type: "bool", required: false },
      { id: "spscreated", name: "created", type: "autodate", onCreate: true },
      { id: "spsupdated", name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("study_plans")
  return app.delete(collection)
})
