/// <reference path="../pb_data/types.d.ts" />
/**
 * 手机签到簿（2026-12-08）
 *
 * 纸本格式：Date | Time | Sign | Time | Sign | Remark
 * 一天一个学生一条：交手机（in_time + in_sign）、领回（out_time + out_sign）、备注。
 * 写入一律走服务端 API（createRule/updateRule 为 null），学生/老师都不能直接改库。
 */
migrate((app) => {
  const collection = new Collection({
    id: "pbc_phonelogs1",
    name: "phone_logs",
    type: "base",
    system: false,
    listRule: '@request.auth.id != "" && @request.auth.role != "student"',
    viewRule: '@request.auth.id != "" && @request.auth.role != "student"',
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      {
        id: "pl_studentid",
        name: "studentId",
        type: "relation",
        required: true,
        maxSelect: 1,
        collectionId: "yot737rl8uqqnh8",
        cascadeDelete: false,
      },
      { id: "pl_stu_name", name: "student_name", type: "text", required: false, max: 120 },
      { id: "pl_center", name: "center", type: "text", required: false, max: 60 },
      { id: "pl_log_date", name: "log_date", type: "date", required: true },
      { id: "pl_in_time", name: "in_time", type: "text", required: false, max: 10 },
      { id: "pl_out_time", name: "out_time", type: "text", required: false, max: 10 },
      { id: "pl_in_sign", name: "in_sign", type: "text", required: false, max: 120 },
      { id: "pl_out_sign", name: "out_sign", type: "text", required: false, max: 120 },
      { id: "pl_remark", name: "remark", type: "text", required: false, max: 500 },
      { id: "pl_recorded_by", name: "recorded_by", type: "text", required: false, max: 120 },
      { id: "pl_created", name: "created", type: "autodate", onCreate: true },
      { id: "pl_updated", name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("phone_logs")
  return app.delete(collection)
})
