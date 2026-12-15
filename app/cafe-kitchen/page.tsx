import CafeKitchen from "@/components/cafe/CafeKitchen"

/** 咖啡馆厨房屏（后台入口）；学生端在 /my/cafe 里也能用同一份（2026-12-15） */
export default function CafeKitchenPage() {
  return (
    <div className="min-h-screen bg-neutral-50 px-4 py-4">
      <CafeKitchen />
    </div>
  )
}
