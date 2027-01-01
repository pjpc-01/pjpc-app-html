"use client"
import { gradeLabel } from '@/lib/grades'

import { useState, useEffect, useCallback, Fragment } from 'react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { useAuth } from '@/contexts/pocketbase-auth-context'
import PageLayout from '@/components/layouts/PageLayout'
import { useDailyLogs, MEAL_LABELS, MOOD_LABELS, type DailyLogFormData } from '@/hooks/useDailyLogs'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import { Calendar, ChevronLeft, ChevronRight, Loader2, RefreshCw, Camera, PenLine } from 'lucide-react'
import { useLanguage } from "@/contexts/language-context"

// 获取今天日期
function today(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

const MEAL_OPTIONS = ['ate_all', 'ate_some', 'refused']
const MOOD_OPTIONS = ['happy', 'neutral', 'upset']
const MEAL_TEXT: Record<string, string> = { ate_all: '吃完', ate_some: '吃一半', refused: '不吃' }
const MOOD_TEXT: Record<string, string> = { happy: '开心', neutral: '一般', upset: '不开心' }

export default function DailyLogsPage() {
  const { t } = useLanguage()
  const { userProfile } = useAuth()
  const [selectedDate, setSelectedDate] = useState(today())
  const { logs, loading, error, refetch, createLog, updateLog } = useDailyLogs(selectedDate)

  const [students, setStudents] = useState<any[]>([])
  const [studentsLoading, setStudentsLoading] = useState(false)
  const [editingLog, setEditingLog] = useState<string | null>(null)
  // 手写表单（也方便以后 AI 调同一个接口填）
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formPhotos, setFormPhotos] = useState<File[]>([])
  const [uploadingFor, setUploadingFor] = useState<string | null>(null)
  const [showAllMissing, setShowAllMissing] = useState(false)
  const [form, setForm] = useState<DailyLogFormData>({
    studentId: '', teacherId: '', date: today(),
    homework_done: false, nap: false, meal: '', mood: '', behavior_note: '',
  })

  // 加载学生列表
  const loadStudents = useCallback(async () => {
    setStudentsLoading(true)
    try {
      const res = await fetch('/api/students?limit=200')
      const data = await res.json()
      if (data.success && Array.isArray(data.students)) {
        setStudents(data.students)
      }
    } catch {
      toast.error(t("加载学生失败"))
    } finally {
      setStudentsLoading(false)
    }
  }, [])

  useEffect(() => { loadStudents() }, [loadStudents])

  // 哪个学生还没日志
  const loggedIds = new Set(logs.map(l => l.studentId))
  const studentsWithout = students.filter(s => !loggedIds.has(s.id))
  const missingShown = showAllMissing ? studentsWithout : studentsWithout.slice(0, 24)

  // 快速创建日志
  const handleQuickCreate = async (studentId: string) => {
    // teacherId 是 teachers 表的关系字段：只能用绑定的 teacher_id，用 users.id 会被 PB 拒绝
    const teacherId = (userProfile as any)?.teacher_id || ''
    if (!teacherId) { toast.error(t("请先登录")); return }
    try {
      await createLog({
        studentId,
        teacherId,
        date: selectedDate,
        homework_done: false,
        nap: false,
        meal: '',
        mood: '',
        behavior_note: '',
      })
      toast.success(t("日志已创建"))
    } catch (err: any) {
      if (err.message === 'EXISTING_LOG') {
        toast(t("该学生已有今日日志"))
      } else {
        toast.error(err.message || '创建失败')
      }
    }
  }

  // 快速切换字段
  const handleQuickToggle = async (logId: string, field: string, value: any) => {
    try {
      await updateLog(logId, { [field]: value } as any)
    } catch (err: any) {
      toast.error(err.message || '更新失败')
    }
  }

  // 照片：老师端以前完全没入口，daily_logs 整张表 0 条（2026-12-06 补）
  const uploadPhotos = async (logId: string, files: File[], replace = false) => {
    const fd = new FormData()
    fd.set('id', logId)
    if (replace) fd.set('replace', '1')
    for (const f of files) fd.append('files', f)
    const res = await fetch('/api/daily-logs/photo', { method: 'POST', body: fd })
    const d = await res.json().catch(() => null)
    if (!res.ok || !d?.success) throw new Error(d?.error || '照片上传失败')
  }

  // 手写表单保存：同一学生同一天已有日志就更新，没有才新建
  const handleSaveForm = async () => {
    if (!form.studentId) { toast.error(t("先选学生")); return }
    const teacherId = form.teacherId || (userProfile as any)?.teacher_id || ''
    setSaving(true)
    try {
      const sameDay = logs.find(l => l.studentId === form.studentId && String(l.date || '').slice(0, 10) === form.date)
      let logId = sameDay?.id || ''
      if (sameDay) {
        await updateLog(sameDay.id, {
          homework_done: form.homework_done, nap: form.nap, meal: form.meal,
          mood: form.mood, behavior_note: form.behavior_note,
        } as any)
        toast.success(t("已更新这一天的日志"))
      } else {
        const created = await createLog({ ...form, teacherId })
        logId = created?.id || ''
        toast.success(t("日志已保存"))
      }
      if (formPhotos.length && logId) {
        try {
          await uploadPhotos(logId, formPhotos, true)
          toast.success(t("照片已上传"))
        } catch (e: any) {
          toast.error(String(e?.message || e))
        }
      }
      setFormPhotos([])
      setFormOpen(false)
      setForm({ studentId: '', teacherId: '', date: selectedDate, homework_done: false, nap: false, meal: '', mood: '', behavior_note: '' })
      refetch()
    } catch (err: any) {
      if (err.message === 'EXISTING_LOG') toast(t("该学生已有今日日志"))
      else toast.error(err.message || t("保存失败"))
    } finally {
      setSaving(false)
    }
  }

  const dateDisplay = format(new Date(selectedDate + 'T00:00:00'), 'yyyy年MM月dd日 EEEE', { locale: zhCN })
  const busy = loading || studentsLoading

  // 用餐 / 情绪：点文字改，选同一项 = 清掉
  const mealCell = (log: any) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={`text-xs ${log.meal ? 'text-gray-900' : 'text-gray-400'}`}>
          {log.meal ? t(MEAL_TEXT[log.meal] || log.meal) : t("未记餐")}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {MEAL_OPTIONS.map(v => (
          <DropdownMenuItem key={v} onClick={() => handleQuickToggle(log.id, 'meal', log.meal === v ? '' : v)}>{t(MEAL_TEXT[v])}</DropdownMenuItem>
        ))}
        <DropdownMenuItem onClick={() => handleQuickToggle(log.id, 'meal', '')}>{t("未记餐")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const moodCell = (log: any) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={`text-xs ${log.mood ? 'text-gray-900' : 'text-gray-400'}`}>
          {log.mood ? t(MOOD_TEXT[log.mood] || log.mood) : t("未记心情")}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {MOOD_OPTIONS.map(v => (
          <DropdownMenuItem key={v} onClick={() => handleQuickToggle(log.id, 'mood', log.mood === v ? '' : v)}>{t(MOOD_TEXT[v])}</DropdownMenuItem>
        ))}
        <DropdownMenuItem onClick={() => handleQuickToggle(log.id, 'mood', '')}>{t("未记心情")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  // 照片：已有缩略图 + 一个「拍照」入口
  const photoCell = (log: any) => (
    <div className="flex items-center gap-1.5">
      {(Array.isArray(log.photo) ? log.photo : []).slice(0, 3).map((fname: string) => (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          key={fname}
          src={`/api/pocketbase-proxy/api/files/daily_logs/${log.id}/${fname}`}
          alt=""
          className="h-8 w-8 rounded object-cover ring-1 ring-gray-200"
        />
      ))}
      <label className="flex h-8 cursor-pointer items-center gap-1 rounded-md border border-dashed border-gray-300 px-2 text-[11px] text-gray-500">
        {uploadingFor === log.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
        {t("拍照")}
        <input
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onClick={e => e.stopPropagation()}
          onChange={async (e) => {
            const files = Array.from(e.target.files || []).slice(0, 3)
            if (!files.length) return
            setUploadingFor(log.id)
            try {
              await uploadPhotos(log.id, files, true)
              toast.success(t("照片已上传"))
              refetch()
            } catch (err: any) {
              toast.error(String(err?.message || err))
            } finally {
              setUploadingFor(null)
              e.target.value = ''
            }
          }}
        />
      </label>
    </div>
  )

  const noteEditor = (log: any) => (
    <div>
      <Label className="text-xs text-gray-500">{t('teacher.notes')}</Label>
      <Textarea
        value={log.behavior_note}
        onChange={(e) => handleQuickToggle(log.id, 'behavior_note', e.target.value)}
        placeholder={t("行为表现、特别事项...")}
        rows={2}
        className="mt-1 text-sm"
      />
    </div>
  )

  return (
    <PageLayout
      title={t('dailylog.daily_logs')}
      description={t("记录学生每天的学习、用餐和情绪状态")}
      userRole={userProfile?.role || 'teacher'}
      status=""
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => {
            const d = new Date(selectedDate + 'T00:00:00')
            d.setDate(d.getDate() - 1)
            setSelectedDate(format(d, 'yyyy-MM-dd'))
          }}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant={selectedDate === today() ? "default" : "outline"} size="sm" onClick={() => setSelectedDate(today())}>
            <Calendar className="h-4 w-4 mr-1" />
            {/* 手机端用短日期，避免长日期把工具栏顶出屏幕 */}
            <span className="hidden sm:inline">{dateDisplay}</span>
            <span className="sm:hidden">{format(new Date(selectedDate + 'T00:00:00'), 'MM/dd EEE', { locale: zhCN })}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => {
            const d = new Date(selectedDate + 'T00:00:00')
            d.setDate(d.getDate() + 1)
            if (d <= new Date()) setSelectedDate(format(d, 'yyyy-MM-dd'))
          }}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={refetch}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* 汇总压一行 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-gray-500">
          <span className="text-sm text-gray-900 tabular-nums">{t("已记录")} {loggedIds.size}</span>
          <span className="tabular-nums">{t("待记录")} {studentsWithout.length}</span>
          <span className="tabular-nums">{t("功课完成")} {logs.filter(l => l.homework_done).length}</span>
          <span className="tabular-nums">{t("午睡了")} {logs.filter(l => l.nap).length}</span>
          <Button size="sm" variant={formOpen ? "secondary" : "outline"}
            className="ml-auto h-8"
            onClick={() => {
              setForm(f => ({ ...f, teacherId: (userProfile as any)?.teacher_id || '', date: selectedDate }))
              setFormOpen(o => !o)
            }}>
            <PenLine className="h-4 w-4 mr-1" />{t("写日志")}
          </Button>
        </div>

        {/* 手写表单 */}
        {formOpen && (
          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">{t("学生")}</Label>
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={form.studentId}
                    onChange={e => setForm(f => ({ ...f, studentId: e.target.value }))}
                  >
                    <option value="">{t("— 请选择 —")}</option>
                    {students.map(s => (
                      <option key={s.id} value={s.id}>{s.name}{s.grade ? ` · ${gradeLabel(s.grade)}` : ''}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t("日期")}</Label>
                  <input
                    type="date"
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={form.date}
                    max={today()}
                    onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4" checked={form.homework_done}
                    onChange={e => setForm(f => ({ ...f, homework_done: e.target.checked }))} />
                  {t("功课完成")}
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4" checked={form.nap}
                    onChange={e => setForm(f => ({ ...f, nap: e.target.checked }))} />
                  {t("午睡了")}
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">{t("用餐")}</Label>
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={form.meal}
                    onChange={e => setForm(f => ({ ...f, meal: e.target.value }))}
                  >
                    <option value="">{t("未记餐")}</option>
                    <option value="ate_all">{t("吃完")}</option>
                    <option value="ate_some">{t("吃一半")}</option>
                    <option value="refused">{t("不吃")}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t("情绪")}</Label>
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={form.mood}
                    onChange={e => setForm(f => ({ ...f, mood: e.target.value }))}
                  >
                    <option value="">{t("未记心情")}</option>
                    <option value="happy">{t("开心")}</option>
                    <option value="neutral">{t("一般")}</option>
                    <option value="upset">{t("不开心")}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t("行为表现、特别事项")}</Label>
                <Textarea
                  rows={3}
                  className="text-sm"
                  placeholder={t("例如：今天主动帮同学、写字有进步")}
                  value={form.behavior_note}
                  onChange={e => setForm(f => ({ ...f, behavior_note: e.target.value }))}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t("活动照片（最多 3 张，可不放）")}</Label>
                <div className="flex items-center gap-2">
                  <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-input px-3 text-sm text-gray-600">
                    <Camera className="h-4 w-4" />
                    {formPhotos.length ? `${formPhotos.length} ${t("张")}` : t("选照片")}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => setFormPhotos(Array.from(e.target.files || []).slice(0, 3))}
                    />
                  </label>
                  {formPhotos.length > 0 && (
                    <button type="button" className="text-xs text-gray-400" onClick={() => setFormPhotos([])}>
                      {t("清除")}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button size="sm" onClick={handleSaveForm} disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                  {t("保存日志")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setFormOpen(false)}>{t("取消")}</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {error && <p className="text-xs text-red-600">{error}</p>}

        {busy ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <div key={i} className="h-10 rounded bg-gray-100" />)}
          </div>
        ) : (
          <>
            {/* 已记录：桌面一张表，手机一行一个学生 */}
            {logs.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-medium text-gray-600">{t("已记录 (")}{logs.length})</h3>
                <Card>
                  <CardContent className="pt-2 pb-1">
                    <div className="hidden md:block overflow-x-auto">
                      <Table>
                        <TableHeader><TableRow>
                          <TableHead>{t("学生")}</TableHead>
                          <TableHead>{t("功课")}</TableHead>
                          <TableHead>{t("午睡")}</TableHead>
                          <TableHead>{t("用餐")}</TableHead>
                          <TableHead>{t("情绪")}</TableHead>
                          <TableHead>{t("备注")}</TableHead>
                          <TableHead>{t("照片")}</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>
                          {logs.map(log => {
                            const student = log.expand?.studentId
                            const isEditing = editingLog === log.id
                            return (
                              <Fragment key={log.id}>
                                <TableRow className="cursor-pointer hover:bg-gray-50"
                                  onClick={() => setEditingLog(isEditing ? null : log.id)}>
                                  <TableCell className="py-2 whitespace-nowrap">
                                    <span className="inline-block max-w-[150px] truncate align-bottom text-sm text-gray-900" title={student?.name || ''}>{student?.name || t("未知学生")}</span>
                                    {student?.grade && <span className="ml-2 text-xs text-gray-500">{gradeLabel(student.grade)}</span>}
                                  </TableCell>
                                  <TableCell className="py-2 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                    <button type="button"
                                      className={`text-xs ${log.homework_done ? 'text-gray-900' : 'text-gray-500'}`}
                                      onClick={() => handleQuickToggle(log.id, 'homework_done', !log.homework_done)}>
                                      {log.homework_done ? t("已完成") : t("未完成")}
                                    </button>
                                  </TableCell>
                                  <TableCell className="py-2 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                    <button type="button"
                                      className={`text-xs ${log.nap ? 'text-gray-900' : 'text-gray-500'}`}
                                      onClick={() => handleQuickToggle(log.id, 'nap', !log.nap)}>
                                      {log.nap ? t("午睡了") : t("没午睡")}
                                    </button>
                                  </TableCell>
                                  <TableCell className="py-2 whitespace-nowrap" onClick={e => e.stopPropagation()}>{mealCell(log)}</TableCell>
                                  <TableCell className="py-2 whitespace-nowrap" onClick={e => e.stopPropagation()}>{moodCell(log)}</TableCell>
                                  <TableCell className="py-2 text-xs text-gray-500 max-w-[220px] truncate" title={log.behavior_note || ''}>{log.behavior_note || '—'}</TableCell>
                                  <TableCell className="py-2 whitespace-nowrap" onClick={e => e.stopPropagation()}>{photoCell(log)}</TableCell>
                                </TableRow>
                                {isEditing && (
                                  <TableRow>
                                    <TableCell colSpan={7} className="bg-gray-50 pt-2 pb-3">
                                      {noteEditor(log)}
                                    </TableCell>
                                  </TableRow>
                                )}
                              </Fragment>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    <div className="divide-y divide-gray-100 md:hidden">
                      {logs.map(log => {
                        const student = log.expand?.studentId
                        const isEditing = editingLog === log.id
                        return (
                          <div key={log.id} className="py-2.5" onClick={() => setEditingLog(isEditing ? null : log.id)}>
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="min-w-0 truncate text-sm text-gray-900">
                                {student?.name || t("未知学生")}
                                {student?.grade && <span className="ml-1.5 text-xs text-gray-500">{gradeLabel(student.grade)}</span>}
                              </p>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1" onClick={e => e.stopPropagation()}>
                              <button type="button"
                                className={`text-xs ${log.homework_done ? 'text-gray-900' : 'text-gray-500'}`}
                                onClick={() => handleQuickToggle(log.id, 'homework_done', !log.homework_done)}>
                                {t("功课")}{t("：")}{log.homework_done ? t("已完成") : t("未完成")}
                              </button>
                              <button type="button"
                                className={`text-xs ${log.nap ? 'text-gray-900' : 'text-gray-500'}`}
                                onClick={() => handleQuickToggle(log.id, 'nap', !log.nap)}>
                                {t("午睡")}{t("：")}{log.nap ? t("午睡了") : t("没午睡")}
                              </button>
                              <span>{mealCell(log)}</span>
                              <span>{moodCell(log)}</span>
                            </div>
                            {log.behavior_note && !isEditing && (
                              <p className="mt-1 line-clamp-2 text-xs text-gray-500 whitespace-pre-wrap">{log.behavior_note}</p>
                            )}
                            <div className="mt-1.5" onClick={e => e.stopPropagation()}>{photoCell(log)}</div>
                            {isEditing && <div className="mt-2" onClick={e => e.stopPropagation()}>{noteEditor(log)}</div>}
                          </div>
                        )
                      })}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* 待记录：紧凑一行一个人，先给 24 个 */}
            {studentsWithout.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-medium text-gray-600">{t("待记录 (")}{studentsWithout.length})</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-1.5">
                  {missingShown.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="flex h-9 items-center gap-1.5 rounded-md border border-gray-200 px-2 text-left text-xs text-gray-700 hover:bg-gray-50"
                      onClick={() => handleQuickCreate(s.id)}
                    >
                      <span className="min-w-0 truncate">{s.name}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-gray-400">{gradeLabel(s.grade || s.standard)}</span>
                    </button>
                  ))}
                </div>
                {studentsWithout.length > missingShown.length && (
                  <Button variant="ghost" size="sm" className="mt-1 h-7 px-2 text-xs text-gray-500" onClick={() => setShowAllMissing(true)}>
                    {t("显示更多")} ({studentsWithout.length - missingShown.length})
                  </Button>
                )}
              </div>
            )}

            {/* 空状态 */}
            {logs.length === 0 && studentsWithout.length === 0 && (
              <p className="rounded border py-6 text-center text-sm text-gray-500">{t("暂无日志记录")}</p>
            )}
          </>
        )}
      </div>
    </PageLayout>
  )
}
