"use client"

import { useState, useCallback, useEffect, useMemo } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { useLanguage } from "@/contexts/language-context"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { 
  Calendar, 
  Clock, 
  User, 
  Plus, 
  Edit, 
  Trash2, 
  CheckCircle, 
  XCircle,
  AlertCircle,
  Search,
  Filter,
  FileText,
  TrendingUp,
  PieChart
} from "lucide-react"

import { useAuth } from "@/contexts/pocketbase-auth-context"
import { formatDate, pbDateTime } from "@/lib/utils"
import { toast } from "sonner"

// Types
export interface TeacherLeaveRecord {
  id: string
  teacher_id: string
  leave_type: 'annual' | 'sick' | 'emergency' | 'maternity' | 'paternity' | 'unpaid' | 'time_off'
  start_date: string
  end_date: string
  total_days: number
  hours?: number
  reason: string
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  applied_date: string
  approved_by?: string
  approved_date?: string
  rejection_reason?: string
  substitute_teacher?: string
  period?: 'full_day' | 'morning' | 'afternoon'
  notes?: string
  expand?: {
    teacher_id: {
      name: string
      email: string
    }
    approved_by?: {
      name: string
      email: string
    }
    substitute_teacher?: {
      name: string
      email: string
    }
  }
}

interface Teacher {
  id: string
  name: string
  email: string
  department?: string
  position?: string
}

export default function TeacherLeaveManagement() {
  const { t } = useLanguage()
  const { userProfile } = useAuth()
  
  // State
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [leaveRecords, setLeaveRecords] = useState<TeacherLeaveRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [balances, setBalances] = useState<any[]>([])
  
  // Dialog states
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false)
  const [approvalDialogOpen, setApprovalDialogOpen] = useState(false)
  const [editingLeave, setEditingLeave] = useState<TeacherLeaveRecord | null>(null)
  
  // Form states
  const [leaveForm, setLeaveForm] = useState({
    teacher_id: '',
    leave_type: 'annual' as TeacherLeaveRecord['leave_type'],
    start_date: '',
    end_date: '',
    reason: '',
    substitute_teacher: '',
    notes: '',
    period: 'full_day' as 'full_day' | 'morning' | 'afternoon',
    hours: '' as string | number
  })
  
  const [approvalForm, setApprovalForm] = useState<{
    status: 'approved' | 'rejected'
    rejection_reason: string
    notes: string
  }>({
    status: 'approved',
    rejection_reason: '',
    notes: ''
  })
  
  // Filters
  const [filters, setFilters] = useState({
    teacher_id: '',
    status: '',
    year: '' as number | '',   // 空 = 全部年份（默认当年会把明年 1 月的年假藏起来）
    month: ''
  })

  // 数据获取
  const fetchTeachers = useCallback(async () => {
    try {
      const response = await fetch('/api/teachers')
      const result = await response.json()
      // API returns: { success: true, data: [...teachers], total: N }
      if (result.success && result.data && Array.isArray(result.data)) {
        setTeachers(result.data)
      } else {
        console.error('获取教师列表失败:', result.error || '数据格式错误')
        setTeachers([])
      }
    } catch (error) {
      console.error('获取教师列表失败:', error)
      setTeachers([])
    }
  }, [])

  const fetchLeaveRecords = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (filters.teacher_id && filters.teacher_id !== 'all') params.append('teacher_id', filters.teacher_id)
      if (filters.status && filters.status !== 'all') params.append('status', filters.status)
      if (filters.year !== '' && filters.year !== null && filters.year !== undefined) params.append('year', String(filters.year))
      if (filters.month && filters.month !== 'all') params.append('month', filters.month)
      
      const response = await fetch(`/api/teacher-leave?${params}`)
      const result = await response.json()
      if (result.success) {
        setLeaveRecords(result.data)
      }
    } catch (error) {
      console.error('获取请假记录失败:', error)
      setError(t("获取请假记录失败"))
    }
  }, [filters])

  const fetchBalances = useCallback(async () => {
    try {
      const yearQ = filters.year ? `&year=${filters.year}` : ''
      const r = await fetch(`/api/teacher-leave/balance?all=1${yearQ}`, { cache: 'no-store' })
      const d = await r.json().catch(() => ({}))
      if (r.ok && d?.success) setBalances(Array.isArray(d.teachers) ? d.teachers : [])
    } catch { /* 余额拉不到不挡请假列表 */ }
  }, [filters.year])

  useEffect(() => {
    const loadData = async () => {
      setLoading(true)
      await Promise.all([
        fetchTeachers(),
        fetchLeaveRecords(),
        fetchBalances(),
      ])
      setLoading(false)
    }
    loadData()
  }, [fetchTeachers, fetchLeaveRecords, fetchBalances])

  // 计算请假天数
  const calculateLeaveDays = useCallback((startDate: string, endDate: string) => {
    const start = new Date(startDate)
    const end = new Date(endDate)
    const timeDiff = end.getTime() - start.getTime()
    return Math.ceil(timeDiff / (1000 * 3600 * 24)) + 1
  }, [])

  // 处理请假申请表单
  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const response = await fetch('/api/teacher-leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leaveForm)
      })
      
      const result = await response.json()
      if (result.success) {
        setLeaveDialogOpen(false)
        setLeaveForm({
          teacher_id: '',
          leave_type: 'annual',
          start_date: '',
          end_date: '',
          reason: '',
          substitute_teacher: '',
          notes: '',
          period: 'full_day',
          hours: ''
        })
        fetchLeaveRecords()
      } else {
        setError(result.error)
      }
    } catch (error) {
      setError(t("创建请假申请失败"))
    }
  }

  // 处理审批表单
  const handleApprovalSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingLeave) return

    try {
      const response = await fetch('/api/teacher-leave', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingLeave.id,
          status: approvalForm.status,
          approved_by: userProfile?.id,
          rejection_reason: approvalForm.status === 'rejected' ? approvalForm.rejection_reason : undefined,
          notes: approvalForm.notes
        })
      })
      
      const result = await response.json()
      if (result.success) {
        setApprovalDialogOpen(false)
        setEditingLeave(null)
        setApprovalForm({
          status: 'approved',
          rejection_reason: '',
          notes: ''
        })
        fetchLeaveRecords()
      } else {
        setError(result.error)
      }
    } catch (error) {
      setError(t("处理审批失败"))
    }
  }

  // 删除请假记录
  const handleDeleteLeave = async (recordId: string) => {
    if (!confirm(t("确定要删除这条请假记录吗？此操作不可恢复。"))) return
    try {
      const response = await fetch(`/api/teacher-leave?id=${recordId}`, {
        method: 'DELETE'
      })
      const result = await response.json()
      if (result.success) {
        toast.success(t("删除成功"))
        fetchLeaveRecords()
      } else {
        toast.error(t("删除失败"), { description: result.error })
      }
    } catch (error) {
      toast.error(t("删除失败"), { description: "网络错误，请重试" })
    }
  }

  // 统计数据
  const stats = useMemo(() => {
    const totalLeaves = leaveRecords.length
    const pendingLeaves = leaveRecords.filter(record => record.status === 'pending').length
    const approvedLeaves = leaveRecords.filter(record => record.status === 'approved').length
    const rejectedLeaves = leaveRecords.filter(record => record.status === 'rejected').length
    
    const totalDays = leaveRecords.reduce((sum, record) => sum + record.total_days, 0)
    const averageDays = totalLeaves > 0 ? totalDays / totalLeaves : 0
    
    const leaveTypeStats = leaveRecords.reduce((acc, record) => {
      acc[record.leave_type] = (acc[record.leave_type] || 0) + 1
      return acc
    }, {} as Record<string, number>)

    return {
      totalLeaves,
      pendingLeaves,
      approvedLeaves,
      rejectedLeaves,
      totalDays,
      averageDays,
      leaveTypeStats
    }
  }, [leaveRecords])

  // 获取请假类型中文名称
  const getLeaveTypeName = (type: string) => {
    const typeMap: Record<string, string> = {
      'annual': '年假',
      'sick': '病假',
      'emergency': '紧急事假',
      'maternity': '产假',
      'paternity': '陪产假',
      'unpaid': '无薪假',
      'time_off': 'Time Off'
    }
    return typeMap[type] || type
  }

  // 获取状态颜色
  const getStatusColor = (status: string) => {
    const colorMap: Record<string, string> = {
      'pending': 'bg-yellow-100 text-yellow-800',
      'approved': 'bg-green-100 text-green-800',
      'rejected': 'bg-red-100 text-red-800',
      'cancelled': 'bg-gray-100 text-gray-800'
    }
    return colorMap[status] || 'bg-gray-100 text-gray-800'
  }

  // 获取状态中文名称
  const getStatusName = (status: string) => {
    const statusMap: Record<string, string> = {
      'pending': '待审批',
      'approved': '已批准',
      'rejected': '已拒绝',
      'cancelled': '已取消'
    }
    return statusMap[status] || status
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-2 text-gray-600">{t('teacher.loading')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* 标题和操作 */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{t("教师请假管理")}</h1>
          <p className="text-gray-600">{t("管理教师请假申请和审批流程")}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setLeaveDialogOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            {t("新建请假申请")}
          </Button>
        </div>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <FileText className="h-8 w-8 text-blue-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t("总请假申请")}</p>
                <p className="text-2xl font-bold text-gray-900">{stats.totalLeaves}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <Clock className="h-8 w-8 text-yellow-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t("待审批")}</p>
                <p className="text-2xl font-bold text-gray-900">{stats.pendingLeaves}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <CheckCircle className="h-8 w-8 text-green-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t('attendance.approved')}</p>
                <p className="text-2xl font-bold text-gray-900">{stats.approvedLeaves}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <Calendar className="h-8 w-8 text-purple-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t("总请假天数")}</p>
                <p className="text-2xl font-bold text-gray-900">{stats.totalDays}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 老师假期余额 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>{t("假期余额")}</CardTitle>
          <CardDescription>
            {t("剩余")} = {t("共")} − {t("已批准")} − {t("待批")} · {t("按老师各自的年假周期")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {balances.length === 0 ? (
            <p className="py-3 text-sm text-gray-500">{t("暂无数据")}</p>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>{t("老师")}</TableHead>
                    <TableHead>{t("年假余额")}</TableHead>
                    <TableHead>{t("病假余额")}</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {balances.map((b) => {
                      const a = b.balances?.annual, sk = b.balances?.sick
                      if (!a || !sk) return null
                      return (
                        <TableRow key={b.teacher_id}>
                          <TableCell className="font-medium">
                            {b.name}
                            {b.cycle ? <div className="mt-0.5 text-[10px] font-normal text-gray-400">{b.cycle.start} → {b.cycle.end}</div> : null}
                          </TableCell>
                          <TableCell>
                            <span className="font-semibold tabular-nums">{a.remaining}</span>
                            <span className="ml-1 text-xs text-gray-500">/ {a.quota} {t("天")}</span>
                            <span className="ml-2 text-[11px] text-gray-400">{t("已用")} {a.approved} · {t("待批")} {a.pending}</span>
                          </TableCell>
                          <TableCell>
                            <span className="font-semibold tabular-nums">{sk.remaining}</span>
                            <span className="ml-1 text-xs text-gray-500">/ {sk.quota} {t("天")}</span>
                            <span className="ml-2 text-[11px] text-gray-400">{t("已用")} {sk.approved} · {t("待批")} {sk.pending}</span>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              <div className="divide-y divide-gray-100 md:hidden">
                {balances.map((b) => {
                  const a = b.balances?.annual, sk = b.balances?.sick
                  if (!a || !sk) return null
                  return (
                    <div key={b.teacher_id} className="py-2.5">
                      <div className="text-sm font-medium">{b.name}</div>
                      {b.cycle ? <div className="text-[10px] text-gray-400">{b.cycle.start} → {b.cycle.end}</div> : null}
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                        <span>{t("年假")}: <b className="tabular-nums">{a.remaining}</b> / {a.quota} {t("天")} <span className="text-gray-400">({t("已用")} {a.approved} · {t("待批")} {a.pending})</span></span>
                        <span>{t("病假")}: <b className="tabular-nums">{sk.remaining}</b> / {sk.quota} {t("天")} <span className="text-gray-400">({t("已用")} {sk.approved} · {t("待批")} {sk.pending})</span></span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* 筛选器 */}
      <Card>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <Label htmlFor="teacher_filter">{t('teacher.teacher')}</Label>
              <Select value={filters.teacher_id} onValueChange={(value) => 
                setFilters(prev => ({ ...prev, teacher_id: value }))
              }>
                <SelectTrigger>
                  <SelectValue placeholder={t('teacher.select_teacher')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('teacher.all_teachers')}</SelectItem>
                    {Array.isArray(teachers) && teachers.map((teacher) => (
                      <SelectItem key={teacher.id} value={teacher.id}>
                        {teacher.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            
            <div>
              <Label htmlFor="status_filter">{t('teacher.status')}</Label>
              <Select value={filters.status} onValueChange={(value) => 
                setFilters(prev => ({ ...prev, status: value }))
              }>
                <SelectTrigger>
                  <SelectValue placeholder={t("选择状态")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('common.all_status')}</SelectItem>
                  <SelectItem value="pending">{t("待审批")}</SelectItem>
                  <SelectItem value="approved">{t('attendance.approved')}</SelectItem>
                  <SelectItem value="rejected">{t('attendance.rejected')}</SelectItem>
                  <SelectItem value="cancelled">{t('teacher.cancelled')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            <div>
              <Label htmlFor="year_filter">{t('teacher.year')}</Label>
              <Input
                id="year_filter"
                type="number"
                value={filters.year}
                placeholder={t("全部年份")}
                onChange={(e) => setFilters(prev => ({ 
                  ...prev, 
                  year: e.target.value === '' ? '' : parseInt(e.target.value) 
                }))}
              />
            </div>
            
            <div>
              <Label htmlFor="month_filter">{t("月份")}</Label>
              <Select value={filters.month} onValueChange={(value) => 
                setFilters(prev => ({ ...prev, month: value }))
              }>
                <SelectTrigger>
                  <SelectValue placeholder={t("选择月份")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("全部月份")}</SelectItem>
                  {Array.from({ length: 12 }, (_, i) => (
                    <SelectItem key={i + 1} value={(i + 1).toString()}>
                      {i + 1}{t("月")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 请假记录列表 */}
      <Card>
        <CardHeader>
          <CardTitle>{t("请假记录列表")}</CardTitle>
          <CardDescription>{t("查看和管理教师的请假申请")}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* 桌面表格；手机走下面的卡片 */}
          <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('teacher.teacher')}</TableHead>
                <TableHead>{t("请假类型")}</TableHead>
                <TableHead>{t("请假期间")}</TableHead>
                <TableHead>{t("天数")}</TableHead>
                <TableHead>{t("原因")}</TableHead>
                <TableHead>{t('teacher.status')}</TableHead>
                <TableHead>{t("申请时间")}</TableHead>
                <TableHead>{t('teacher.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaveRecords.map((record) => (
                <TableRow key={record.id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">
                        {Array.isArray(record.expand?.teacher_id)
                          ? record.expand?.teacher_id[0]?.name
                          : record.expand?.teacher_id?.name}
                      </p>
                      <p className="text-sm text-gray-500">
                        {Array.isArray(record.expand?.teacher_id)
                          ? record.expand?.teacher_id[0]?.email
                          : record.expand?.teacher_id?.email}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {getLeaveTypeName(record.leave_type)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div>
                      <p className="font-medium">{formatDate(record.start_date)}</p>
                      <p className="text-sm text-gray-500">{t("至")} {formatDate(record.end_date)}</p>
                      {record.period && record.period !== 'full_day' && (
                        <Badge variant="secondary" className="mt-1 text-[10px]">
                          {record.period === 'morning' ? t("早上半天") : t("下午半天")}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {record.leave_type === 'time_off'
                      ? <div><p className="font-medium">{record.hours ?? 0} {t("小时")}</p><p className="text-xs text-gray-500">≈ {record.total_days} {t("天")}</p></div>
                      : <>{record.total_days} {t("天")}</>}
                  </TableCell>
                  <TableCell className="max-w-xs truncate">{record.reason || ""}</TableCell>
                  <TableCell>
                    <Badge className={getStatusColor(record.status)}>
                      {getStatusName(record.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{pbDateTime(record.applied_date)}</TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      {record.status === 'pending' && (
                        <Button 
                          size="sm" 
                          variant="outline"
                          onClick={() => {
                            setEditingLeave(record)
                            setApprovalDialogOpen(true)
                          }}
                        >
                          <CheckCircle className="w-4 h-4" />
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => {
                        setEditingLeave(record)
                        setLeaveForm({
                          teacher_id: record.teacher_id,
                          leave_type: record.leave_type,
                          start_date: record.start_date,
                          end_date: record.end_date,
                          reason: record.reason,
                          substitute_teacher: record.substitute_teacher || '',
                          notes: record.notes || '',
                          period: record.period || 'full_day',
                          hours: record.hours ?? ''
                        })
                        setLeaveDialogOpen(true)
                      }}>
                        <Edit className="w-4 h-4" />
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleDeleteLeave(record.id)}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>

          {/* 手机：一条请假一张卡 */}
          <div className="divide-y divide-gray-100 md:hidden">
            {leaveRecords.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-500">{t("暂无申请")}</p>
            ) : leaveRecords.map((record) => (
              <div key={record.id} className="px-3 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-800">
                      {Array.isArray(record.expand?.teacher_id) ? record.expand?.teacher_id[0]?.name : record.expand?.teacher_id?.name}
                    </p>
                    <p className="truncate text-[11px] text-gray-500">
                      {Array.isArray(record.expand?.teacher_id) ? record.expand?.teacher_id[0]?.email : record.expand?.teacher_id?.email}
                    </p>
                  </div>
                  <Badge className={`shrink-0 ${getStatusColor(record.status)}`}>{getStatusName(record.status)}</Badge>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-600">
                  <Badge variant="outline">{getLeaveTypeName(record.leave_type)}</Badge>
                  <span className="whitespace-nowrap">{formatDate(record.start_date)} {t("至")} {formatDate(record.end_date)}</span>
                  <span>{record.leave_type === 'time_off' ? `${record.hours ?? 0} ${t("小时")}（≈ ${record.total_days} ${t("天")}）` : `${record.total_days} ${t("天")}`}</span>
                  {record.period && record.period !== "full_day" && (
                    <Badge variant="secondary" className="text-[10px]">
                      {record.period === "morning" ? t("早上半天") : t("下午半天")}
                    </Badge>
                  )}
                </div>

                {record.reason ? <p className="mt-1 line-clamp-2 text-[11px] text-gray-500">{record.reason}</p> : null}
                <p className="mt-1 text-[10px] text-gray-400">{t("申请时间")} {pbDateTime(record.applied_date)}</p>

                <div className="mt-2 flex justify-end gap-1">
                  {record.status === "pending" && (
                    <Button size="sm" variant="outline" onClick={() => { setEditingLeave(record); setApprovalDialogOpen(true) }}>
                      <CheckCircle className="w-4 h-4" />
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => {
                    setEditingLeave(record)
                    setLeaveForm({
                      teacher_id: record.teacher_id,
                      leave_type: record.leave_type,
                      start_date: record.start_date,
                      end_date: record.end_date,
                      reason: record.reason,
                      substitute_teacher: record.substitute_teacher || '',
                      notes: record.notes || '',
                      period: record.period || 'full_day',
                      hours: record.hours ?? ''
                    })
                    setLeaveDialogOpen(true)
                  }}>
                    <Edit className="w-4 h-4" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleDeleteLeave(record.id)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 请假申请对话框 */}
      <Dialog open={leaveDialogOpen} onOpenChange={setLeaveDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("新建请假申请")}</DialogTitle>
            <DialogDescription>{t("提交教师的请假申请")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleLeaveSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="teacher_id">{t('teacher.select_teacher')}</Label>
                <Select value={leaveForm.teacher_id} onValueChange={(value) => 
                  setLeaveForm(prev => ({ ...prev, teacher_id: value }))
                }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('teacher.select_teacher')} />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.isArray(teachers) && teachers.map((teacher) => (
                      <SelectItem key={teacher.id} value={teacher.id}>
                        {teacher.name} - {teacher.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label htmlFor="leave_type">{t("请假类型")}</Label>
                <Select value={leaveForm.leave_type} onValueChange={(value: any) => 
                  setLeaveForm(prev => ({ ...prev, leave_type: value }))
                }>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="annual">{t("年假")}</SelectItem>
                    <SelectItem value="sick">{t("病假")}</SelectItem>
                    <SelectItem value="emergency">{t("紧急事假")}</SelectItem>
                    <SelectItem value="maternity">{t("产假")}</SelectItem>
                    <SelectItem value="paternity">{t("陪产假")}</SelectItem>
                    <SelectItem value="unpaid">{t("无薪假")}</SelectItem>
                    <SelectItem value="time_off">{t("Time Off（按小时）")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="start_date">{t('teacher.start_date')}</Label>
                <Input
                  id="start_date"
                  type="date"
                  value={leaveForm.start_date}
                  onChange={(e) => {
                    const newStartDate = e.target.value
                    setLeaveForm(prev => ({ 
                      ...prev, 
                      start_date: newStartDate,
                      end_date: newStartDate > prev.end_date ? newStartDate : prev.end_date
                    }))
                  }}
                />
              </div>
              
              {leaveForm.leave_type === 'time_off' ? (
                <div>
                  <Label htmlFor="hours">{t("小时数（hours）")}</Label>
                  <Input
                    id="hours"
                    type="number"
                    min={0.5}
                    max={24}
                    step={0.5}
                    value={leaveForm.hours}
                    onChange={(e) => setLeaveForm(prev => ({ ...prev, hours: e.target.value }))}
                    placeholder="2"
                  />
                  <p className="text-xs text-gray-500 mt-1">{t("1 天 = 8 小时（2 小时 = 0.25 天）")}</p>
                </div>
              ) : (
                <div>
                  <Label htmlFor="end_date">{t('teacher.end_date')}</Label>
                  <Input
                    id="end_date"
                    type="date"
                    value={leaveForm.end_date}
                    onChange={(e) => setLeaveForm(prev => ({ 
                      ...prev, 
                      end_date: e.target.value 
                    }))}
                    min={leaveForm.start_date}
                  />
                </div>
              )}
            </div>

            {leaveForm.leave_type !== 'time_off' && (
            <div>
              <Label htmlFor="period">{t("请假时段")}</Label>
              <Select value={leaveForm.period} onValueChange={(value: any) =>
                setLeaveForm(prev => ({ ...prev, period: value }))
              }>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full_day">{t("全天")}</SelectItem>
                  <SelectItem value="morning">{t("早上半天")}</SelectItem>
                  <SelectItem value="afternoon">{t("下午半天")}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500 mt-1">{t("选半天 = 天数算 0.5 天")}</p>
            </div>
            )}

            <div>
              <Label htmlFor="reason">{t("请假原因")}</Label>
              <Textarea
                id="reason"
                value={leaveForm.reason || ""}
                onChange={(e) => setLeaveForm(prev => ({ 
                  ...prev, 
                  reason: e.target.value 
                }))}
                rows={3}
                placeholder={t("请详细说明请假原因...")}
              />
            </div>

            <div>
              <Label htmlFor="substitute_teacher">{t("代课教师（可选）")}</Label>
              <Select value={leaveForm.substitute_teacher} onValueChange={(value) => 
                setLeaveForm(prev => ({ ...prev, substitute_teacher: value }))
              }>
                <SelectTrigger>
                  <SelectValue placeholder={t("选择代课教师")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("无需代课")}</SelectItem>
                  {teachers.map((teacher) => (
                    <SelectItem key={teacher.id} value={teacher.id}>
                      {teacher.name} - {teacher.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="notes">{t('teacher.notes')}</Label>
              <Textarea
                id="notes"
                value={leaveForm.notes}
                onChange={(e) => setLeaveForm(prev => ({ 
                  ...prev, 
                  notes: e.target.value 
                }))}
                rows={2}
                placeholder={t("其他需要说明的信息...")}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setLeaveDialogOpen(false)}>
                {t("取消")}
              </Button>
              <Button type="submit">{t("提交申请")}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* 审批对话框 */}
      <Dialog open={approvalDialogOpen} onOpenChange={setApprovalDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("审批请假申请")}</DialogTitle>
            <DialogDescription>
              {t("审批")} {Array.isArray(editingLeave?.expand?.teacher_id)
   ? editingLeave?.expand?.teacher_id[0]?.name
   : editingLeave?.expand?.teacher_id?.name} {t("的请假申请")}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleApprovalSubmit} className="space-y-4">
            <div>
              <Label htmlFor="approval_status">{t("审批结果")}</Label>
              <Select value={approvalForm.status} onValueChange={(value: any) => 
                setApprovalForm(prev => ({ ...prev, status: value }))
              }>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="approved">{t("批准")}</SelectItem>
                  <SelectItem value="rejected">{t('teacher.reject')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {approvalForm.status === 'rejected' && (
              <div>
                <Label htmlFor="rejection_reason">{t("拒绝原因")}</Label>
                <Textarea
                  id="rejection_reason"
                  value={approvalForm.rejection_reason}
                  onChange={(e) => setApprovalForm(prev => ({ 
                    ...prev, 
                    rejection_reason: e.target.value 
                  }))}
                  rows={3}
                  placeholder={t("请说明拒绝的原因...")}
                />
              </div>
            )}

            <div>
              <Label htmlFor="approval_notes">{t("审批备注")}</Label>
              <Textarea
                id="approval_notes"
                value={approvalForm.notes}
                onChange={(e) => setApprovalForm(prev => ({ 
                  ...prev, 
                  notes: e.target.value 
                }))}
                rows={2}
                placeholder={t("审批意见或备注...")}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setApprovalDialogOpen(false)}>
                {t("取消")}
              </Button>
              <Button type="submit" variant={approvalForm.status === 'approved' ? 'default' : 'destructive'}>
                {approvalForm.status === 'approved' ? '批准申请' : '拒绝申请'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
