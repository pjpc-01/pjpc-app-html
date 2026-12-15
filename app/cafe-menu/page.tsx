import CafeMenuManager from "@/components/cafe/CafeMenuManager"

/** 咖啡馆菜单管理（后台入口）；学生端 /my/cafe 复用（2026-12-15） */
export default function CafeMenuPage() {
  return (
    <div className="min-h-screen bg-neutral-50 px-4 py-5">
      <CafeMenuManager />
    </div>
  )
}
