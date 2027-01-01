"use client"

import React, { useState, useMemo } from "react"
import { useSearchParams } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { RowActions } from "@/components/ui/row-actions"
import { Search, Edit, Trash2, UserPlus, DollarSign, UserX, RefreshCw } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useTeachers } from "@/hooks/useTeachers"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import TeacherForm from "@/components/teacher/TeacherForm"
import TeacherDetails from "@/components/teacher/TeacherDetails"
import TeacherSalaryManagement from "@/components/teacher/TeacherSalaryManagement"

interface TeachersTabProps {
  setActiveTab: (tab: string) => void
}

export default function TeachersTab({ setActiveTab }: TeachersTabProps) {
  const { t } = useLanguage()
  const { teachers, loading: teachersLoading, refetch: refetchTeachers, addTeacher, updateTeacher, deleteTeacher } = useTeachers(true)
  const { userProfile } = useAuth()

  // 状态管理
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('all')
  const [selectedStatus, setSelectedStatus] = useState('active')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize] = useState(10)
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [editingTeacher, setEditingTeacher] = useState<any>(null)
  const [viewingTeacher, setViewingTeacher] = useState<any>(null)
  const [salaryTeacher, setSalaryTeacher] = useState<any>(null)

  const searchParams = useSearchParams()
  const centerFilter = searchParams.get('center')

  // 筛选教师
  const filteredTeachers = useMemo(() => {
    let filtered = teachers

    if (searchTerm) {
      filtered = filtered.filter(teacher =>
        teacher.teacher_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        teacher.teacher_id?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        teacher.nric?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        teacher.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        teacher.department?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        teacher.position?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        teacher.phone?.toLowerCase().includes(searchTerm.toLowerCase())
      )
    }

    if (selectedDepartment !== 'all') {
      filtered = filtered.filter(teacher => teacher.department === selectedDepartment)
    }

    if (selectedStatus !== 'all') {
      filtered = filtered.filter(teacher => teacher.status === selectedStatus)
    }

    if (centerFilter) {
      filtered = filtered.filter(teacher => teacher.centerId === centerFilter)
    }

    return filtered
  }, [teachers, searchTerm, selectedDepartment, selectedStatus, centerFilter])

  // 获取部门选项
  const departmentOptions = useMemo(() => {
    const departments = Array.from(new Set(teachers.map(t => t.department).filter(Boolean))).sort() as string[]
    return departments
  }, [teachers])

  // 分页逻辑
  const paginatedTeachers = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize
    const endIndex = startIndex + pageSize
    return filteredTeachers.slice(startIndex, endIndex)
  }, [filteredTeachers, currentPage, pageSize])

  const totalPages = Math.ceil(filteredTeachers.length / pageSize)

  // 处理页码变化
  const handlePageChange = (page: number) => {
    setCurrentPage(page)
  }

  // 当筛选条件改变时，重置到第一页
  const handleFilterChange = () => {
    setCurrentPage(1)
  }

  // 处理添加教师
  const handleAddTeacher = async (teacherData: any) => {
    try {
      await addTeacher(teacherData)
      setIsAddDialogOpen(false)
      refetchTeachers()
    } catch (error) {
      console.error("Error adding teacher:", error)
    }
  }

  // 处理更新教师
  const handleUpdateTeacher = async (teacherData: any) => {
    if (!editingTeacher) return
    try {
      await updateTeacher(editingTeacher.id, teacherData)
      setEditingTeacher(null)
      refetchTeachers()
    } catch (error) {
      console.error("Error updating teacher:", error)
      alert('保存失败: ' + (error instanceof Error ? error.message : '未知错误'))
      throw error // re-throw so the dialog stays open
    }
  }

  // 处理删除教师
  const handleDeleteTeacher = async (teacherId: string) => {
    if (!confirm(t("确定要删除此教师？此操作不可撤销。"))) return
    try {
      await deleteTeacher(teacherId)
      refetchTeachers()
    } catch (error) {
      console.error("Error deleting teacher:", error)
      alert("删除失败: " + (error instanceof Error ? error.message : "未知错误"))
    }
  }

  // 设为离职
  const handleResignTeacher = async (teacher: any) => {
    if (!confirm(`确定要将 ${teacher.teacher_name} 设为离职吗？`)) return
    try {
      await updateTeacher(teacher.id, { status: 'inactive' })
      refetchTeachers()
    } catch (e: any) {
      alert('操作失败: ' + (e.message || '未知错误'))
    }
  }

  // 状态：在职普通文字，请假/离职才标色
  const statusText = (status?: string) =>
    status === 'active' ? t('teacher.active') : status === 'on_leave' ? t('teacher.leave') : t('teacher.resigned')
  const statusClass = (status?: string) =>
    status === 'active' ? 'text-gray-500' : status === 'on_leave' ? 'text-amber-700' : 'text-red-600'

  // 行内操作（表格与手机列表共用）
  const rowActions = (teacher: any) => [
    { label: t("编辑"), icon: Edit, onClick: () => setEditingTeacher(teacher) },
    { label: t('teacher.payroll_management'), icon: DollarSign, onClick: () => setSalaryTeacher(teacher) },
    { label: t('teacher.resigned'), icon: UserX, onClick: () => handleResignTeacher(teacher), hidden: teacher.status === 'inactive' },
    { label: t("删除"), icon: Trash2, onClick: () => handleDeleteTeacher(teacher.id), destructive: true },
  ]

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          {/* 搜索和筛选 */}
          <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-2.5 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
              <Input
                placeholder={t("搜索教师姓名、工号、NRIC、邮箱、部门、职位或电话...")}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value)
                  handleFilterChange()
                }}
                className="pl-9 h-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <Select value={selectedDepartment} onValueChange={(value) => {
                setSelectedDepartment(value)
                handleFilterChange()
              }}>
                <SelectTrigger className="h-9 flex-1 md:w-40 md:flex-none">
                  <SelectValue placeholder={t("选择部门")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("所有部门")}</SelectItem>
                  {departmentOptions.map((dept: string) => (
                    <SelectItem key={dept} value={dept}>{dept}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={selectedStatus} onValueChange={(value) => {
                setSelectedStatus(value)
                handleFilterChange()
              }}>
                <SelectTrigger className="h-9 w-28 md:w-32">
                  <SelectValue placeholder={t("选择状态")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("所有状态")}</SelectItem>
                  <SelectItem value="active">{t('teacher.active')}</SelectItem>
                  <SelectItem value="on_leave">{t('teacher.leave')}</SelectItem>
                  <SelectItem value="inactive">{t('teacher.resigned')}</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 w-9 p-0 shrink-0"
                onClick={() => refetchTeachers()}
                title={t("刷新")}
                aria-label={t("刷新")}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
              <Button size="sm" className="h-9 shrink-0" onClick={() => setIsAddDialogOpen(true)}>
                <UserPlus className="h-4 w-4 mr-1.5" />
                {t("添加教师")}
              </Button>
            </div>
          </div>

          {/* 教师表格（桌面） */}
          <div className="hidden md:block mt-3 border rounded-md overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("教师信息")}</TableHead>
                  <TableHead>{t("部门职位")}</TableHead>
                  <TableHead className="w-24">{t('teacher.center')}</TableHead>
                  <TableHead>{t('teacher.contact_info')}</TableHead>
                  <TableHead className="w-16">{t("教龄")}</TableHead>
                  <TableHead className="w-20">{t('teacher.status')}</TableHead>
                  <TableHead className="w-12"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {teachersLoading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell className="py-2">
                        <div className="h-4 w-28 rounded bg-gray-100" />
                        <div className="mt-1.5 h-3 w-16 rounded bg-gray-100" />
                      </TableCell>
                      <TableCell className="py-2"><div className="h-4 w-24 rounded bg-gray-100" /></TableCell>
                      <TableCell className="py-2"><div className="h-4 w-12 rounded bg-gray-100" /></TableCell>
                      <TableCell className="py-2"><div className="h-3.5 w-32 rounded bg-gray-100" /></TableCell>
                      <TableCell className="py-2"><div className="h-4 w-8 rounded bg-gray-100" /></TableCell>
                      <TableCell className="py-2"><div className="h-4 w-10 rounded bg-gray-100" /></TableCell>
                      <TableCell />
                    </TableRow>
                  ))
                ) : paginatedTeachers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-sm text-gray-500">
                      {t("暂无教师数据")}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedTeachers.map((teacher) => (
                    <TableRow
                      key={teacher.id}
                      className="cursor-pointer"
                      onClick={() => setViewingTeacher(teacher)}
                    >
                      <TableCell className="py-2">
                        <div className="font-medium text-sm whitespace-nowrap">{teacher.teacher_name || t('teacher.not_set')}</div>
                        {teacher.teacher_id && (
                          <div className="text-xs text-gray-500 font-mono">{teacher.teacher_id}</div>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        <div className="text-sm truncate max-w-[220px]" title={teacher.department || ''}>
                          {teacher.department || t('teacher.not_set')}
                        </div>
                        {teacher.position && <div className="text-xs text-gray-500">{teacher.position}</div>}
                      </TableCell>
                      <TableCell className="py-2 text-sm text-gray-600 whitespace-nowrap">
                        {teacher.center || teacher.centerId ? (teacher.center || '已分配') : t('未分配')}
                      </TableCell>
                      <TableCell className="py-2">
                        <div className="text-sm whitespace-nowrap">{teacher.phone || teacher.email || '—'}</div>
                        {teacher.phone && teacher.email && (
                          <div className="text-xs text-gray-500 truncate max-w-[200px]" title={teacher.email}>{teacher.email}</div>
                        )}
                      </TableCell>
                      <TableCell className="py-2 text-sm text-gray-600 whitespace-nowrap">
                        {teacher.experience || 0} {t("年")}
                      </TableCell>
                      <TableCell className="py-2">
                        <span className={`text-sm whitespace-nowrap ${statusClass(teacher.status)}`}>
                          {statusText(teacher.status)}
                        </span>
                      </TableCell>
                      <TableCell className="py-2 text-right" onClick={(e) => e.stopPropagation()}>
                        <RowActions actions={rowActions(teacher)} />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* 教师列表（手机） */}
          <div className="md:hidden mt-3 border rounded-md divide-y">
            {teachersLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="px-3 py-2.5">
                  <div className="h-4 w-32 rounded bg-gray-100" />
                  <div className="mt-2 h-3 w-44 rounded bg-gray-100" />
                </div>
              ))
            ) : paginatedTeachers.length === 0 ? (
              <div className="px-3 py-8 text-center text-sm text-gray-500">{t("暂无教师数据")}</div>
            ) : (
              paginatedTeachers.map((teacher) => (
                <div key={teacher.id} className="flex items-start justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setViewingTeacher(teacher)}>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm truncate">{teacher.teacher_name || t('teacher.not_set')}</span>
                      <span className={`text-xs shrink-0 ${statusClass(teacher.status)}`}>{statusText(teacher.status)}</span>
                    </div>
                    <div className="text-xs text-gray-500 truncate">
                      {[teacher.department, teacher.position, teacher.center].filter(Boolean).join(' · ') || t('teacher.not_set')}
                    </div>
                    {(teacher.phone || teacher.email) && (
                      <div className="text-xs text-gray-500 truncate">
                        {[teacher.phone, teacher.email].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                    <RowActions actions={rowActions(teacher)} />
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 数量 + 分页 */}
          <div className="flex items-center justify-between gap-2 mt-3">
            <div className="text-xs text-gray-500">
              {filteredTeachers.length === 0
                ? `${t("共")} 0 ${t("条记录")}`
                : `${t("显示第")} ${((currentPage - 1) * pageSize) + 1} - ${Math.min(currentPage * pageSize, filteredTeachers.length)} ${t("条记录")} · ${t("共")} ${filteredTeachers.length} ${t("条记录")}`}
            </div>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                >
                  {t("上一页")}
                </Button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum
                    if (totalPages <= 5) {
                      pageNum = i + 1
                    } else if (currentPage <= 3) {
                      pageNum = i + 1
                    } else if (currentPage >= totalPages - 2) {
                      pageNum = totalPages - 4 + i
                    } else {
                      pageNum = currentPage - 2 + i
                    }

                    return (
                      <Button
                        key={pageNum}
                        variant={currentPage === pageNum ? "default" : "outline"}
                        size="sm"
                        onClick={() => handlePageChange(pageNum)}
                        className="w-8 h-8 p-0"
                      >
                        {pageNum}
                      </Button>
                    )
                  })}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                >
                  {t("下一页")}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 添加教师对话框 */}
      <TeacherForm
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        onSubmit={handleAddTeacher}
        title={t('teacher.add_teacher')}
      />

      {/* 编辑教师对话框 */}
      <TeacherForm
        open={!!editingTeacher}
        onOpenChange={(open) => !open && setEditingTeacher(null)}
        onSubmit={handleUpdateTeacher}
        teacher={editingTeacher}
        title={t('teacher.edit_teacher')}
      />

      {/* 查看教师详情对话框 */}
      <TeacherDetails
        open={!!viewingTeacher}
        onOpenChange={(open) => !open && setViewingTeacher(null)}
        teacher={viewingTeacher}
      />

      {/* 薪资管理对话框 */}
      <Dialog open={!!salaryTeacher} onOpenChange={(open) => !open && setSalaryTeacher(null)}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("薪资管理 —")} {salaryTeacher?.teacher_name || salaryTeacher?.name || '教师'}</DialogTitle>
          </DialogHeader>
          <TeacherSalaryManagement />
        </DialogContent>
      </Dialog>
    </div>
  )
}
