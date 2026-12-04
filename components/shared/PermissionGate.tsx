"use client"

import React from "react"
import type { Permission, UserRole } from "@/lib/perm-keys"
import { useRolePerms } from "@/hooks/useRolePerms"
import { useLanguage } from "@/contexts/language-context";

interface PermissionGateProps {
  permission: Permission
  role?: UserRole
  children: React.ReactNode
  fallback?: React.ReactNode
  showDisabled?: boolean
}

export default function PermissionGate({
  permission,
  role = 'admin',
  children,
  fallback = null,
  showDisabled = false,
}: PermissionGateProps) {
  const { t } = useLanguage();
  // 权限只从 role_permissions 表来（lib/permissions.ts 那张写死的矩阵已删）
  const { canAction } = useRolePerms(role)
  const hasPermission = canAction(permission)

  if (!hasPermission) {
    if (showDisabled) {
      return (
        <span className="opacity-30 cursor-not-allowed inline-block" title={t("无权执行此操作")}>
          {children}
        </span>
      )
    }
    return <>{fallback}</>
  }

  return <>{children}</>
}
