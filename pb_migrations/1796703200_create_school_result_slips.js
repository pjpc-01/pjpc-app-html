/// <reference path="../pb_data/types.d.ts" />
/**
 * 学校期末成绩单（SMK PU1）存档表，2026-12-11
 *
 * 学校的成绩单在学校的 Google Apps Script 上，只能按「班级 + IC 后 4 位 + 名字 4 个字母」查。
 * 管理员在后台查一次、把 PDF 存到这里，家长和学生端直接看，不再让家长自己去学校站查。
 */
migrate((app) => {
  const collection = new Collection({
    id: "pbc_schoolresult1",
    name: "school_result_slips",
    type: "base",
    system: false,
    fields: [
      { id: "srsstudent", name: "student", type: "relation", required: true, maxSelect: 1, collectionId: "yot737rl8uqqnh8", cascadeDelete: false },
      { id: "srsname", name: "student_name", type: "text", required: false, max: 160 },
      { id: "srsexam", name: "exam_title", type: "text", required: false, max: 160 },
      { id: "srsform", name: "form", type: "text", required: false, max: 20 },
      { id: "srskelas", name: "kelas", type: "text", required: false, max: 60 },
      { id: "srsfile", name: "file", type: "file", required: false, maxSelect: 1, maxSize: 10485760, mimeTypes: ["application/pdf"] },
      { id: "srsby", name: "uploaded_by", type: "text", required: false, max: 160 },
      { id: "srsnote", name: "note", type: "text", required: false, max: 500 },
      { id: "srcreated", name: "created", type: "autodate", onCreate: true },
      { id: "srupdated", name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("school_result_slips")
  return app.delete(collection)
})
