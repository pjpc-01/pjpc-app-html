export default function Loading() {
  return (
    <div data-loading-screen className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <img src="/logo.png" alt="logo" className="h-16 w-16 mx-auto mb-4 rounded-xl animate-pulse object-contain" />
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
        <p className="text-gray-600">系统加载中...</p>
      </div>
    </div>
  )
}
