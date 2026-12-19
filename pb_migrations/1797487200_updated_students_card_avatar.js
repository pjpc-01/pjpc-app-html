/// <reference path="../pb_data/types.d.ts" />
/**
 * 学生卡自定义头像（2026-12-17 老板：学生端 profile 卡牌的头像可以自己设，默认用已有头像）
 * 新字段 card_avatar（文件），旧 avatar 不动；卡片优先显示 card_avatar，空就回落 avatar。
 */
migrate((app) => {
  const collection = app.findCollectionByNameOrId("students")
  collection.fields.add(new Field({
    id: "ca_avatar",
    name: "card_avatar",
    type: "file",
    required: false,
    maxSelect: 1,
    maxSize: 5242880,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
    thumbs: ["400x400"],
  }))
  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("students")
  collection.fields.removeById("ca_avatar")
  return app.save(collection)
})
