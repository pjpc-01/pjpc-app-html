"use client"
export const dynamic = "force-dynamic"

import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import PageLayout from "@/components/layouts/PageLayout"
import TeachersTab from "@/app/components/dashboards/teachers-tab"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { goBack } from "@/lib/back"

export default function TeacherManagementPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const { userProfile, loading } = useAuth()

  // ===========================================================================
  // DEV MODE: FULL AUTH BYPASS
  // ===========================================================================
  const devUser = { id: 'dev-admin', email: 'admin@pjpc.com' }
  const devProfile = {
    id: 'dev-admin',
    name: 'Dev Admin',
    role: 'admin',
    status: 'active',
    email: 'admin@pjpc.com'
  }
  const effectiveProfile = userProfile?.role ? userProfile : devProfile
  // ===========================================================================

  // 显示加载状态
  if (loading && !userProfile?.role) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-gray-300 mx-auto"></div>
          <p className="mt-2 text-sm text-gray-500">{t("正在验证权限...")}</p>
        </div>
      </div>
    )
  }

  // 检查权限 - 管理员权限检查
  const isAdmin = effectiveProfile?.role === "admin" || 
                  effectiveProfile?.email?.includes('admin') || 
                  effectiveProfile?.email?.includes('pjpcemerlang')
  
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center max-w-md">
          <h2 className="text-2xl font-bold text-red-600 mb-4">{t("访问被拒绝")}</h2>
          <p className="text-gray-600 mb-2">{t("只有管理员可以访问教师管理功能")}</p>
          <p className="text-sm text-gray-500 mb-4">
            {t("当前角色:")} {userProfile?.role || '未识别'} | 
            邮箱: {userProfile?.email || '未识别'}
          </p>
          <div className="space-y-2">
            <Button onClick={() => router.push('/login')} className="w-full">
              {t("登录管理员账户")}
            </Button>
            <Button onClick={() => goBack('/')} variant="outline" className="w-full">
              {t("返回首页")}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <PageLayout
      title={t('teacher.teacher_list')}
      description={t("管理所有教师信息、权限和教学安排")}
      backUrl="/"
      userRole="admin"
      status={t("系统正常")}
      background="bg-gray-50"
    >
      <TeachersTab setActiveTab={() => {}} />
    </PageLayout>
  )
}
