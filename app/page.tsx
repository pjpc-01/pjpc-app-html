"use client"

import React, { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { GraduationCap, Bell, Settings, LogOut, UserCheck, Wifi, WifiOff, AlertTriangle, CreditCard, Menu, X, Loader2 } from "lucide-react"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"
// 后台看板带整套 recharts（~300 KB），且只有 admin 登录后才渲染。
// 静态 import 会让所有人（含教师、家长）首屏都先下载图表引擎。
const ModernAdminDashboard = dynamic(() => import("./components/dashboards/modern-admin-dashboard"), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 items-center justify-center text-gray-400">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  ),
})
import AccountantDashboard from "./components/dashboards/accountant-dashboard"
import ErrorBoundary from "@/components/shared/error-boundary"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle as AlertTriangleIcon, Mail, Clock } from "lucide-react"
import ConnectionStatus from "@/components/ConnectionStatus"
import TeacherNavigation from "@/components/shared/TeacherNavigation"
import dynamic from "next/dynamic"

// Dynamically import TeacherWorkspace to avoid hydration issues
const TeacherWorkspace = dynamic(() => import('./teacher-workspace/page'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <img src="/logo.png" alt="logo" className="h-16 w-16 mx-auto mb-4 rounded-xl animate-pulse object-contain" />
        <p className="text-gray-600">Loading Teacher Workspace...</p>
      </div>
    </div>
  )
})

export default function Dashboard() {
  const { user, userProfile, loading, connectionStatus, error, logout, resendVerification, clearError } = useAuth()
  const { t } = useLanguage()
  const router = useRouter()
  const [activeTab, setActiveTab] = useState("overview")
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // 会话是否真的存在：同步读 SDK 写好的 localStorage，避免「首帧抢在会话恢复之前踢人」
  const hasStoredSession = () => {
    try {
      const raw = localStorage.getItem("pocketbase_auth")
      if (!raw) return false
      return !!JSON.parse(raw)?.token
    } catch {
      return false
    }
  }

  // 未认证用户重定向到登录页
  // ⚠️ 必须带 hasStoredSession()：loading 默认 false 且 user 是异步恢复的，
  //    只判 !loading && !user 会在首帧就把已登录用户踢去 /login（刷新即登出）。
  useEffect(() => {
    if (!loading && !user && !userProfile && !hasStoredSession()) {
      router.replace("/login")
    }
  }, [loading, user, userProfile, router])

  // 家长角色重定向到家长门户
  useEffect(() => {
    if (!loading && userProfile?.role === "parent") {
      router.replace("/parent/dashboard")
    }
  }, [loading, userProfile?.role, router])

  // 教师角色：首页就是工作台，统一落到 /teacher-workspace（导航高亮才对得上）
  useEffect(() => {
    if (!loading && userProfile?.role === "teacher") {
      router.replace("/teacher-workspace")
    }
  }, [loading, userProfile?.role, router])

  // 家长角色：首页对他们没意义，直接进家长门户
  useEffect(() => {
    if (!loading && userProfile?.role === "parent") {
      router.replace("/parent/dashboard")
    }
  }, [loading, userProfile?.role, router])

  // 学生角色：首页没他们的东西，直接去学生中心（/my）
  useEffect(() => {
    if (!loading && userProfile?.role === "student") {
      router.replace("/my")
    }
  }, [loading, userProfile?.role, router])

  const renderDashboard = () => {
    if (!userProfile) {
      return (
        <div className="flex items-center justify-center h-64">
          <div className="text-gray-500">
            <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin" />
            <p>Preparing dashboard...</p>
          </div>
        </div>
      )
    }
    switch (userProfile.role) {
      case "admin":
        return <ModernAdminDashboard activeTab={activeTab} setActiveTab={setActiveTab} />
      case "teacher":
        return <TeacherWorkspace />
      case "parent":
        // 家长一律走 /parent/dashboard（见上方 useEffect redirect）
        return (
          <div className="flex items-center justify-center h-64">
            <div className="text-gray-500">
              <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin" />
              <p>{t("正在跳转家长门户...")}</p>
            </div>
          </div>
        )
      case "accountant":
        return <AccountantDashboard activeTab={activeTab} setActiveTab={setActiveTab} />
      case "student":
        return (
          <div className="flex items-center justify-center h-64">
            <div className="text-gray-500">
              <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin" />
              <p>{t("正在跳转学生中心...")}</p>
            </div>
          </div>
        )
      case "pending":
        return (
          <div className="text-center py-16 max-w-md mx-auto">
            <Clock className="h-12 w-12 text-amber-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">{t("账号待审核")}</h2>
            <p className="text-gray-600 mb-1">{t("注册已提交，等管理员在「用户管理」里给你分配角色后才能使用。")}</p>
            <p className="text-sm text-gray-500 mb-6">{t("急用可直接联系院长或办公室。")}</p>
            <Button variant="outline" onClick={() => logout()}>{t("退出登录")}</Button>
          </div>
        )
      default:
        return (
          <div className="text-center py-12">
            <img src="/logo.png" alt="logo" className="h-16 w-16 mx-auto mb-4 rounded-xl object-contain" />
            <p className="text-gray-600">{t("这个账号还没分配角色，请联系管理员。")}</p>
            <Button variant="outline" className="mt-4" onClick={() => logout()}>{t("退出登录")}</Button>
          </div>
        )
    }
  }

  const getRoleTitle = () => {
    switch (userProfile?.role) {
      case "admin": return "Admin Console"
      case "teacher": return "Teacher Workspace"
      case "parent": return "Parent Portal"
      case "accountant": return "Accountant Workspace"
      default: return "Management System"
    }
  }

  const getRoleLabel = () => {
    switch (userProfile?.role) {
      case "admin": return "Administrator"
      case "teacher": return "Teacher"
      case "parent": return "Parent"
      case "accountant": return "Accountant"
      default: return userProfile?.role || ""
    }
  }

  const handleLogout = async () => {
    try {
      await logout()
    } catch (err) {
      console.error("Logout failed:", err)
    }
  }

  // 加载中 — 显示全屏等待，避免卡在 "Preparing dashboard..."
  if (loading) {
    return (
      <div className="glass-body min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-10 w-10 mx-auto mb-3 animate-spin text-amber-600" />
          <p className="text-amber-800/60 text-sm">{t("正在验证身份...")}</p>
        </div>
      </div>
    )
  }

  // 未认证 — 立即跳转（兜底，正常 useEffect 已处理）
  if (!user && !userProfile) {
    return (
      <div className="glass-body min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-10 w-10 mx-auto mb-3 animate-spin text-amber-600" />
          <p className="text-amber-800/60 text-sm">{t("跳转登录...")}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="glass-body min-h-screen">
      {error && (
        <Alert variant="destructive" className="mb-6 border-red-200 bg-red-50/80">
          <AlertTriangleIcon className="h-4 w-4" />
          <AlertDescription className="flex items-center justify-between">
            <span>{error}</span>
            <Button variant="ghost" size="sm" onClick={clearError} className="text-red-600 hover:text-red-700">
              Close
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <ErrorBoundary>
        {renderDashboard()}
      </ErrorBoundary>
    </div>
  )
}
