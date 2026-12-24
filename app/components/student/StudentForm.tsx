"use client"
import { localDateKey } from '@/lib/date-utils'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Calendar } from '@/components/ui/calendar'
import { User, Upload, Edit, UserPlus, CalendarIcon, AlertTriangle, FileText } from 'lucide-react'
import { format } from 'date-fns'
import { cn } from '@/lib/utils'
import AvatarCropDialog from '@/components/shared/AvatarCropDialog'
import { gradeCanon } from '@/lib/grades'
import { Student } from '@/hooks/useStudents'
import { validateEmail, validatePhone, validateStudentId, sanitizeText } from '@/lib/validation'
import { useLanguage } from "@/contexts/language-context"

// 学校名称标准清单（下拉选项）
export const SCHOOL_CANONICAL = [
  'SJKC Han Ming',
  'SJKC Sin Ming',
  'SMK PU1',
  'SMK Batu 14',
  'SMK Puchong Permai',
  'SMK Puchong Perdana',
  'SJKC Yak Chee',
  'Bright Robin',
] as const

// 手动输入时常见的错拼/前缀词 — 比对校名前先剔除
const SCHOOL_PREFIX_WORDS = new Set([
  'sjk', 'sjkc', 'sjkt', 'sjkr', 'srj', 'srjkc', 'smk', 'sma', 'smjk', 'sri',
  'sekolah', 'rendah', 'menengah', 'jenis', 'kebangsaan', 'cina', 'chinese',
  'national', 'type', 's', 'c',
])

// 去掉连写形式的前缀（"smkpu1"、"sjkchanming"）— 长的先匹配
const SCHOOL_PREFIX_RE =
  /^(sjkc|sjkt|sjkr|srjkc|smjk|sjk|srj|sri|smk|sma|sekolah|rendah|menengah|jenis|kebangsaan|cina|chinese|national)+/

// 校名核心词 → 标准名称
const SCHOOL_CORE_MAP: Record<string, string> = {
  hanming: 'SJKC Han Ming',
  sinming: 'SJKC Sin Ming',
  pu1: 'SMK PU1',
  pu: 'SMK PU1',
  batu14: 'SMK Batu 14',
  batu: 'SMK Batu 14',
  puchongpermai: 'SMK Puchong Permai',
  puchongperdana: 'SMK Puchong Perdana',
  perdana: 'SMK Puchong Perdana',
  yakchee: 'SJKC Yak Chee',
  brightrobin: 'Bright Robin',
}

/**
 * 学校名称自动纠错：
 * "SRJ Han Ming" / "SJKC HAN MING" / "SJK (C) Han Ming" / "Han Ming" → "SJKC Han Ming"
 * 认不出的写法原样保留，不擅自改动用户输入的新学校。
 */
export function normalizeSchoolName(raw: string): string {
  const value = (raw || '').trim()
  if (!value) return value
  if ((SCHOOL_CANONICAL as readonly string[]).includes(value)) return value

  const words = value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  if (words.length === 0) return value

  const collapsed = words.join('')
  const core = words.filter(w => !SCHOOL_PREFIX_WORDS.has(w)).join('')
  const candidates = [core, collapsed, core.replace(SCHOOL_PREFIX_RE, ''), collapsed.replace(SCHOOL_PREFIX_RE, '')]

  for (const key of candidates) {
    if (key && SCHOOL_CORE_MAP[key]) return SCHOOL_CORE_MAP[key]
  }
  return value
}

interface StudentFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  student?: Student | null
  onSubmit: (studentData: Partial<Student>) => Promise<void>
  existingStudents?: Student[]
}

export default function StudentForm({
  open,
  onOpenChange,
  student,
  onSubmit,
  existingStudents = []
}: StudentFormProps) {
  const { t } = useLanguage()
  const [formData, setFormData] = useState<Partial<Student>>({
    student_name: '',
    student_id: '',
    standard: '',
    is_peralihan: false,
    fatherName: '',
    motherName: '',
    fatherPhone: '',
    motherPhone: '',
    email: '',
    status: 'active',
    center: 'PU1',
    centerId: '',
    gender: 'male',
    serviceType: 'afterschool',
    dob: '',
    leave_date: '',
    // 新增字段
    nric: '',
    enrichment_classes: '',
    school: '',
    emergencyContact: '',
    emergencyPhone: '',
    emergency_contacts: [] as { name: string; phone: string; relation: string }[],
    healthInfo: '',
    pickupMethod: 'parent',
    pickup_persons: [] as { name: string; phone: string; relation: string }[],
    // 接送安排 - 已改由 /pickup 页面管理（不再在表单填写）
    registrationDate: localDateKey(),
    tuitionStatus: 'pending',
            birthCertificate: null,
        avatar: null
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [centers, setCenters] = useState<{id:string,name:string,code:string}[]>([])

  // Fetch centers for dropdown
  useEffect(() => {
    fetch('/api/centers').then(r=>r.json()).then(d => { if(d.success) setCenters(d.data || []) }).catch(()=>{})
  }, [])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCalendarOpen, setIsCalendarOpen] = useState(false)
  const [isRegistrationCalendarOpen, setIsRegistrationCalendarOpen] = useState(false)
  const [showQuickYears, setShowQuickYears] = useState(false)
  const [submitError, setSubmitError] = useState<string>('')
  const [birthCertificateFile, setBirthCertificateFile] = useState<File | null>(null)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [cropAvatarFile, setCropAvatarFile] = useState<File | null>(null)
  const [isOtherSchool, setIsOtherSchool] = useState(false)
  const [schoolFixNote, setSchoolFixNote] = useState('')
  const SCHOOL_OPTIONS: string[] = [...SCHOOL_CANONICAL]

  const isEditing = !!student

  useEffect(() => {
    if (student) {
      
      setFormData({
        student_name: student.student_name || '',
        student_id: student.student_id || '',
        standard: gradeCanon(student.standard || student.grade || ''),
        class_name: (student as any).class_name || '',
        fatherName: student.fatherName || student.father_name || '',
        motherName: student.motherName || student.mother_name || '',
        fatherPhone: student.fatherPhone || student.father_phone || '',
        motherPhone: student.motherPhone || student.mother_phone || '',
        email: student.email || '',
        status: student.status || 'active',
        center: student.center || 'PU1',
        centerId: student.centerId || '',
        gender: student.gender || 'male',
        serviceType: student.serviceType || 'afterschool',
        dob: student.dob || '',
        leave_date: (student as any).leave_date ? String((student as any).leave_date).slice(0,10) : '',
        is_peralihan: student.is_peralihan || false,
        // 新增字段
        nric: student.nric || '',
        enrichment_classes: (student as any).enrichment_classes || '',
        school: student.school || '',
        emergencyContact: student.emergencyContact || '',
        emergencyPhone: student.emergencyPhone || '',
        emergency_contacts: student.emergency_contacts || [],
        healthInfo: student.healthInfo || '',
        pickupMethod: student.pickupMethod || 'parent',
        pickup_persons: student.pickup_persons || [],
        // 接送安排 - 已改由 /pickup 页面管理（不再在表单填写）
        registrationDate: student.registrationDate || localDateKey(),
        tuitionStatus: student.tuitionStatus || 'pending',
        points_enabled: student.points_enabled ?? true,
        birthCertificate: student.birthCertificate || null,
        avatar: student.avatar || null
      })
      // 编辑模式：若学校不在预设选项列表内，自动切换到"其他"输入
      if (student.school && !SCHOOL_OPTIONS.includes(student.school)) {
        setIsOtherSchool(true)
      } else {
        setIsOtherSchool(false)
      }
    } else {
      setFormData({
        student_name: '',
        student_id: '',
        standard: '',
        class_name: '',
        fatherName: '',
        motherName: '',
        fatherPhone: '',
        motherPhone: '',
        email: '',
        status: 'active',
        center: 'PU1',
        gender: 'male',
        serviceType: 'afterschool',
        dob: '',
        // 新增字段
        nric: '',
        school: '',
        emergencyContact: '',
        emergencyPhone: '',
        emergency_contacts: [] as { name: string; phone: string; relation: string }[],
        healthInfo: '',
        pickupMethod: 'parent',
        registrationDate: localDateKey(),
        tuitionStatus: 'pending',
        points_enabled: true,
        birthCertificate: null
      })
    }
    setErrors({})
    setSchoolFixNote('')
    setSubmitError('')
    setBirthCertificateFile(null)
    
  }, [student, open])

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {}

    if (!formData.student_name?.trim()) {
      newErrors.student_name = '姓名是必填项'
    } else if (formData.student_name.length > 50) {
      newErrors.student_name = '姓名不能超过50个字符'
    }

    const sidNorm = String(formData.student_id || '').trim().toUpperCase().replace(/\s+/g, ' ')
    if (!sidNorm) {
      newErrors.student_id = '学号是必填项'
    } else if (!validateStudentId(String(formData.student_id || ''))) {
      newErrors.student_id = '学号不能为空'
    } else {
      // 同一个编号不许两个人用（编辑自己那条不算冲突）
      const keyOf = (v: any) => {
        const parsed = parseStudentId(v)
        return parsed ? `${parsed.pre}|${parsed.type}|${parsed.num}` : String(v || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
      }
      const myKey = keyOf(formData.student_id)
      const clash = existingStudents.find((st: any) => {
        if (keyOf((st as any).student_id) !== myKey) return false
        return !(isEditing && st.id && (st.id === (student as any)?.id))
      })
      if (clash) {
        newErrors.student_id = `这个编号已经有人用了：${(clash as any).student_name || (clash as any).name || ''}`.trim()
      }
    }

    if (!formData.center?.trim()) {
      newErrors.center = '中心是必填项'
    }

    if (!formData.serviceType?.trim()) {
      newErrors.serviceType = '服务类型是必填项'
    }

    if (!formData.gender?.trim()) {
      newErrors.gender = '性别是必填项'
    }

    if (!formData.dob?.trim()) {
      newErrors.dob = '出生日期是必填项'
    }

    if (!formData.standard?.trim()) {
      newErrors.standard = '请选择年级'
    }

    if (!formData.school?.trim()) {
      newErrors.school = '学校是必填项'
    }

    // 紧急联络人改为可选，不再强制要求

    if (formData.email && !validateEmail(formData.email)) {
      newErrors.email = '邮箱格式不正确'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!validateForm()) return

    setIsSubmitting(true)
    setSubmitError('')
    try {
      // 清理和验证数据
      const cleanData: any = {
        ...formData,
        student_name: sanitizeText(formData.student_name || '', 50),
        student_id: sanitizeText(formData.student_id || '', 20),
        standard: formData.standard || '',
        center: formData.center || 'PU1',
        centerId: formData.centerId || '',
        serviceType: formData.serviceType || 'afterschool',
        gender: formData.gender || 'male',
        dob: formData.dob || '',
        fatherName: formData.fatherName || '',
        motherName: formData.motherName || '',
        fatherPhone: formData.fatherPhone || '',
        motherPhone: formData.motherPhone || '',
        email: formData.email || '',
        status: formData.status || 'active',
        leave_date: formData.leave_date || '',
        nric: formData.nric || '',
        school: normalizeSchoolName(formData.school || ''),
        emergencyContact: formData.emergencyContact || '',
        emergencyPhone: formData.emergencyPhone || '',
        emergency_contacts: formData.emergency_contacts || [],
        healthInfo: formData.healthInfo || '',
        pickupMethod: formData.pickupMethod || 'parent',
        pickup_persons: formData.pickup_persons || [],
        registrationDate: formData.registrationDate || localDateKey(),
        tuitionStatus: formData.tuitionStatus || 'pending',
      }
      // Pass the actual File object if a new avatar was selected
      if (avatarFile) cleanData._avatarFile = avatarFile
      
      await onSubmit(cleanData)
      onOpenChange(false)
    } catch (error: unknown) {
      console.error('Error submitting form:', error)
      setSubmitError(error instanceof Error ? error.message : '提交失败，请重试')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value || '' }))
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }))
    }
    // NRIC 自动解析出生日期 (马来西亚 IC 格式: YYMMDD-XX-XXXX)
    if (field === 'nric' && value.length >= 6) {
      const match = value.match(/^(\d{2})(\d{2})(\d{2})/)
      if (match) {
        const yy = parseInt(match[1])
        const mm = parseInt(match[2])
        const dd = parseInt(match[3])
        if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
          const year = yy >= 50 ? 1900 + yy : 2000 + yy
          const dob = `${year}-${String(mm).padStart(2,'0')}-${String(dd).padStart(2,'0')}`
          setFormData(prev => {
            if (prev.dob) return prev // don't override manually set DOB
            return { ...prev, dob }
          })
        }
      }
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setBirthCertificateFile(file)
      setFormData(prev => ({ ...prev, birthCertificate: file.name }))
    }
  }

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const original = e.target.files?.[0]
    if (!original) return
    if (!original.type.startsWith('image/')) { alert(t("请选择图片文件")); return }
    if (original.size > 30 * 1024 * 1024) { alert(t("图片太大（最大 30MB）")); return }
    // 先开调整弹窗：拖动位置 + 缩放，确认后才设头像（老板 2026-12-22）
    setCropAvatarFile(original)
    e.target.value = ''
  }

  const handleAvatarCropConfirm = (file: File) => {
    setAvatarFile(file)
    setCropAvatarFile(null)
    const reader = new FileReader()
    reader.onload = (ev) => setAvatarPreview(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  const removeAvatar = () => {
    setAvatarFile(null)
    setAvatarPreview(null)
    setFormData(prev => ({ ...prev, avatar: null }))
  }

  // 编号规则（2026-12-11 修）：中心前缀 + B/G/T + 号码，取「最大号之前的最小空号」
  // 旧实现只认 B/G/T 前缀、parseInt('PU B17'.slice(1)) → NaN，PU1 的编号全被漏掉，
  // 于是每次都从 B1 开始算，助理那边手填成 PU B17 也没人拦。
  const centerPrefix = (center?: string) => ({ PU1: 'PU', BATU14: 'BT', BK: 'BK' } as Record<string, string>)[String(center || '')] || ''

  const parseStudentId = (raw?: string) => {
    const v = String(raw || '').trim().toUpperCase()
    const m = v.match(/^([A-Z]{2,3})?\s*([BGT])\s*(\d+)$/)
    if (!m) return null
    return { pre: (m[1] || '').toUpperCase(), type: m[2], num: Number(m[3]) }
  }

  const generateStudentId = useCallback(() => {
    const { gender, serviceType, center } = formData

    let type = ''
    if (serviceType === 'tuition') type = 'T'
    else if (gender === 'male') type = 'B'
    else if (gender === 'female') type = 'G'
    else return ''

    const pre = centerPrefix(center)
    const used = new Set<number>()
    for (const st of existingStudents) {
      if (centerPrefix((st as any).center) !== pre) continue
      const parsed = parseStudentId((st as any).student_id)
      if (parsed && parsed.type === type) used.add(parsed.num)
    }

    let n = 1
    while (used.has(n)) n++
    return `${pre ? pre + ' ' : ''}${type}${n}`
  }, [formData.gender, formData.serviceType, formData.center, existingStudents])

  /** 现在系统里「应该用」的编号（给界面上提示用） */
  const suggestedId = (() => {
    if (!formData.gender || !formData.serviceType || !formData.center) return ''
    return generateStudentId()
  })()

  // 新增模式：编号空着就自动补「最小空号」；人工改过（非空）就不动他
  useEffect(() => {
    if (isEditing) return
    if (!formData.gender || !formData.serviceType || !formData.center) return
    if (formData.student_id && formData.student_id.trim()) return
    if (!existingStudents || existingStudents.length === 0) return

    const timer = setTimeout(() => {
      const next = generateStudentId()
      if (!next) return
      setFormData(prev => (prev.student_id && prev.student_id.trim() ? prev : { ...prev, student_id: next }))
    }, 300)

    return () => clearTimeout(timer)
  }, [formData.gender, formData.serviceType, formData.center, formData.student_id, isEditing, generateStudentId, existingStudents])

  // 根据出生日期计算年级（马来西亚完整教育体系）
  const calculateGradeFromDob = (dob: string, isPeralihan: boolean = false) => {
    if (!dob) return ''
    
    const birthYear = new Date(dob).getFullYear()
    const currentYear = new Date().getFullYear()
    
    // 马来西亚学年：1月开始，12月结束
    // 年级计算：当前年份 - 出生年份
    const grade = currentYear - birthYear
    
    
    let result = ''
    // 根据马来西亚教育体系标准计算年级
    // 7岁 = Standard 1, 8岁 = Standard 2, 以此类推
    if (grade >= 7 && grade <= 12) {
      result = `Standard ${grade - 6}`
    } else if (grade >= 13 && grade <= 17) {
      result = `Form ${grade - 12}`
    } else if (grade >= 18 && grade <= 19) {
      result = 'Form 6'
    }
    
    return result
  }

  // Peralihan（过渡班）= 比同年龄低一级：Form N → 上一级，Form 1 → Peralihan 班
  // ⚠️ 原来这里写的是数字（'Form 2': '7'）→ 会往 students.grade 写 '7'/'8'，是全库年级数据混乱的源头
  const PERALIHAN_SHIFT_FROM: Record<string, string> = {
    'Form 1': 'Peralihan', 'Form 2': 'Form 1', 'Form 3': 'Form 2',
    'Form 4': 'Form 3', 'Form 5': 'Form 4', 'Form 6': 'Form 5',
  }

  // 当出生日期改变时，自动计算年级
  useEffect(() => {
    if (formData.dob) {
      let grade = calculateGradeFromDob(formData.dob)
      // Apply peralihan shift
      if (formData.is_peralihan && PERALIHAN_SHIFT_FROM[grade]) {
        grade = PERALIHAN_SHIFT_FROM[grade]
      }
      setFormData(prev => ({ ...prev, standard: grade }))
    }
  }, [formData.dob, formData.is_peralihan])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEditing ? <Edit className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
            {isEditing ? '编辑学生' : '添加学生'}
          </DialogTitle>
          <DialogDescription>
            {isEditing ? '修改学生信息' : '录入新学生信息'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 基本信息 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t('report.basic_info')}</h3>
            
            {/* 头像上传 */}
            <div className="flex items-center gap-6 p-4 bg-gray-50 rounded-lg border-2 border-dashed border-gray-300">
              <div className="flex-shrink-0">
                <div className="relative">
                  {avatarPreview || student?.avatar ? (
                    <img 
                      src={avatarPreview || (student?.avatar || '')} 
                      alt={t("学生头像预览")}
                      className="w-20 h-20 rounded-full object-cover border-2 border-white shadow-lg"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-gray-200 flex items-center justify-center border-2 border-white shadow-lg">
                      <User className="h-8 w-8 text-gray-400" />
                    </div>
                  )}
                  {avatarPreview && (
                    <button
                      type="button"
                      onClick={removeAvatar}
                      className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center text-xs hover:bg-red-600 transition-colors"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
              
              <div className="flex-1">
                <Label htmlFor="avatar" className="text-sm font-medium text-gray-700 mb-2 block">
                  {t("学生头像")}
                </Label>
                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => document.getElementById('avatar')?.click()}
                    className="flex items-center gap-2"
                  >
                    <Upload className="h-4 w-4" />
                    {avatarPreview || student?.avatar ? '更换头像' : '上传头像'}
                  </Button>
                  <input
                    id="avatar"
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                  <p className="text-xs text-gray-500">
                    {t("支持 JPG、PNG；超过 2MB 会自动压缩")}
                  </p>
                </div>
                {avatarPreview && (
                  <p className="text-xs text-green-600 mt-1">{t("✓ 头像已选择")}</p>
                )}
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="student_name">{t("学生姓名 *")}</Label>
                <Input
                  id="student_name"
                  value={formData.student_name || ''}
                  onChange={(e) => handleInputChange('student_name', e.target.value)}
                  placeholder={t('student.student_name')}
                  className={errors.student_name ? 'border-red-500' : ''}
                />
                {errors.student_name && <p className="text-red-500 text-sm mt-1">{errors.student_name}</p>}
              </div>

                             <div>
                 <Label htmlFor="student_id">{t("学号 *")}</Label>
                 <div className="flex gap-2">
                   <Input
                     id="student_id"
                     value={formData.student_id || ''}
                     onChange={(e) => handleInputChange('student_id', e.target.value)}
                     placeholder={t('student.student_no')}
                     className={errors.student_id ? 'border-red-500' : ''}
                   />
                   {!isEditing && (
                     <Button
                       type="button"
                       variant="outline"
                       size="sm"
                                               onClick={() => {
                          if (formData.gender && formData.serviceType && formData.center) {
                            const newStudentId = generateStudentId()
                            setFormData(prev => ({ ...prev, student_id: newStudentId }))
                          } else {
                            alert(t("请先选择性别、服务类型和中心"))
                          }
                        }}
                       className="whitespace-nowrap"
                     >
                       {t("生成学号")}
                     </Button>
                   )}
                 </div>
                 {!isEditing && <p className="text-xs text-gray-500 mt-1">{t("学号将根据性别、服务类型和中心自动生成，或点击\"生成学号\"按钮手动生成")}</p>}
                 {!isEditing && suggestedId && String(formData.student_id || '').trim().toUpperCase() !== suggestedId.toUpperCase() && (
                   <p className="text-xs text-gray-500 mt-1">
                     {t("建议用这个编号")}
                     <button type="button" className="ml-1 underline" onClick={() => setFormData(prev => ({ ...prev, student_id: suggestedId }))}>{suggestedId}</button>
                     {t("（")}{t("当前最小空号")}{t("）")}
                   </p>
                 )}
                 {isEditing && <p className="text-xs text-gray-500 mt-1">{t("编辑模式下学号不可修改")}</p>}
                 {errors.student_id && <p className="text-red-500 text-sm mt-1">{errors.student_id}</p>}
               </div>

              <div>
                <Label htmlFor="nric">{t("NRIC/护照")}</Label>
                <Input
                  id="nric"
                  value={formData.nric || ''}
                  onChange={(e) => {
                    const nricVal = e.target.value.replace(/[^0-9]/g, '')
                    handleInputChange('nric', e.target.value)
                    // Auto-fill birth date from NRIC (Malaysia format: YYMMDD-PB-###G)
                    if (nricVal.length >= 6 && !formData.dob) {
                      const yy = parseInt(nricVal.substring(0, 2))
                      const mm = parseInt(nricVal.substring(2, 4))
                      const dd = parseInt(nricVal.substring(4, 6))
                      const year = yy >= 0 && yy <= 25 ? 2000 + yy : 1900 + yy
                      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
                        const dobStr = `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
                        handleInputChange('dob', dobStr)
                      }
                    }
                  }}
                  placeholder={t("NRIC号码或护照号码")}
                  className={errors.nric ? 'border-red-500' : ''}
                />
                {errors.nric && <p className="text-red-500 text-sm mt-1">{errors.nric}</p>}
              </div>

              <div>
                <Label htmlFor="enrichment_classes">{t("Enrichment 补习科目")}</Label>
                <Input
                  id="enrichment_classes"
                  value={formData.enrichment_classes || ''}
                  onChange={(e) => handleInputChange('enrichment_classes' as any, e.target.value)}
                  placeholder={t("例如: BM Lvl 1 · BC · BI（多科用 · 分隔，没有就留空）")}
                />
                <p className="text-xs text-gray-500 mt-1">{t("学生报告会按这里写的科目逐科显示，以前是靠代码里的名单")}</p>
              </div>

              <div>
                <Label htmlFor="dob">{t("出生日期 *")}</Label>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !formData.dob && "text-muted-foreground"
                  )}
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsCalendarOpen(true)
                  }}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {formData.dob ? format(new Date(formData.dob), "PPP") : <span>{t("选择出生日期")}</span>}
                </Button>
                {errors.dob && <p className="text-red-500 text-sm mt-1">{errors.dob}</p>}
              </div>

              <div>
                <Label htmlFor="gender">{t("性别 *")}</Label>
                <Select value={formData.gender} onValueChange={(value) => handleInputChange('gender', value)}>
                  <SelectTrigger className={errors.gender ? 'border-red-500' : ''}>
                    <SelectValue placeholder={t("选择性别")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">{t('student.male')}</SelectItem>
                    <SelectItem value="female">{t('student.female')}</SelectItem>
                  </SelectContent>
                </Select>
                {errors.gender && <p className="text-red-500 text-sm mt-1">{errors.gender}</p>}
              </div>

              <div>
                <Label htmlFor="standard">{t('student.grade')}</Label>
                <Select value={formData.standard} onValueChange={(value) => handleInputChange('standard', value)}>
                  <SelectTrigger className={errors.standard ? 'border-red-500' : ''}>
                    <SelectValue placeholder={t("选择年级")} />
                  </SelectTrigger>
                  <SelectContent>
                    {/* ⚠️ value 必须是 canonical 字符串：以前这里是 "1".."12"，
                        选了 Form 2 就存成 grade="8"，全库年级混乱（凯文课表空）就是这里种下的 */}
                    <SelectItem value="明年新生">{t("明年新生")}</SelectItem>
                    <SelectItem value="Standard 1">Standard 1</SelectItem>
                    <SelectItem value="Standard 2">Standard 2</SelectItem>
                    <SelectItem value="Standard 3">Standard 3</SelectItem>
                    <SelectItem value="Standard 4">Standard 4</SelectItem>
                    <SelectItem value="Standard 5">Standard 5</SelectItem>
                    <SelectItem value="Standard 6">Standard 6</SelectItem>
                    <SelectItem value="Form 1">Form 1</SelectItem>
                    <SelectItem value="Form 2">Form 2</SelectItem>
                    <SelectItem value="Form 3">Form 3</SelectItem>
                    <SelectItem value="Form 4">Form 4</SelectItem>
                    <SelectItem value="Form 5">Form 5</SelectItem>
                    <SelectItem value="Form 6">Form 6</SelectItem>
                    <SelectItem value="Peralihan">{t("中学预备班")}</SelectItem>
                  </SelectContent>
                </Select>
                {formData.dob && formData.standard && (
                  <p className="text-xs text-green-600 mt-1">{t("✓ 年级已根据出生日期自动计算，也可手动选择")}</p>
                )}
                {errors.standard && <p className="text-red-500 text-sm mt-1">{errors.standard}</p>}
              </div>

              {/* 停学日期：到了这天系统自动转停学（积分/卡片一起关），用于读到某个学期就走的 */}
              <div>
                <Label htmlFor="leave_date">{t("停学日期（选填）")}</Label>
                <Input
                  id="leave_date"
                  type="date"
                  value={formData.leave_date || ''}
                  onChange={(e) => handleInputChange('leave_date' as any, e.target.value)}
                />
                <p className="mt-1 text-xs text-neutral-500">
                  {formData.leave_date
                    ? t("到这一天系统自动把学生转成停学（状态 withdrawn、积分关闭），不用人工再动")
                    : t("留空就不自动停学。六年级读完就不来的，填 12/31 或最后一天")}
                </p>
              </div>

              <div>
                <Label htmlFor="class_name">{t("班级 Class")}</Label>
                <Input
                  id="class_name"
                  value={formData.class_name || ''}
                  onChange={(e) => handleInputChange('class_name' as any, e.target.value)}
                  placeholder={t("如 1H / 5B（学校班级）")}
                />
              </div>

              {/* Peralihan checkbox */}
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="checkbox"
                  id="is_peralihan"
                  checked={formData.is_peralihan || false}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setFormData(prev => {
                      const updated = { ...prev, is_peralihan: checked }
                      // When toggling, recalculate grade
                      if (prev.dob && checked) {
                        const grade = calculateGradeFromDob(prev.dob)
                        if (PERALIHAN_SHIFT_FROM[grade]) {
                          updated.standard = PERALIHAN_SHIFT_FROM[grade]
                        }
                      } else if (prev.dob && !checked) {
                        updated.standard = calculateGradeFromDob(prev.dob)
                      }
                      return updated
                    })
                  }}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <Label htmlFor="is_peralihan" className="text-sm text-slate-600 cursor-pointer">{t("Peralihan / Remove 班")}</Label>
              </div>
            </div>
          </div>

          {/* 学校信息 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t('report.school_info')}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="school">{t("学校 *")}</Label>
                <Select value={isOtherSchool ? '__other__' : (formData.school || '')} onValueChange={(value) => {
                    if (value === '__other__') {
                      setIsOtherSchool(true)
                      handleInputChange('school', '')
                    } else {
                      setIsOtherSchool(false)
                      handleInputChange('school', value)
                    }
                  }}>
                  <SelectTrigger className={errors.school ? 'border-red-500' : ''}>
                    <SelectValue placeholder={isOtherSchool ? t("请输入学校名称") : t("选择学校")} />
                  </SelectTrigger>
                  <SelectContent>
                    {SCHOOL_OPTIONS.map((sc) => (
                      <SelectItem key={sc} value={sc}>{sc}</SelectItem>
                    ))}
                    <SelectItem value="__other__">{t("其他")}</SelectItem>
                  </SelectContent>
                </Select>
                {isOtherSchool && (
                  <Input
                    id="school"
                    value={formData.school || ''}
                    onChange={(e) => {
                      setSchoolFixNote('')
                      handleInputChange('school', e.target.value)
                    }}
                    onBlur={(e) => {
                      const raw = e.target.value
                      const fixed = normalizeSchoolName(raw)
                      if (fixed && fixed !== raw) {
                        handleInputChange('school', fixed)
                        if (SCHOOL_OPTIONS.includes(fixed)) {
                          setSchoolFixNote(fixed)
                          setIsOtherSchool(false)
                        }
                      }
                    }}
                    placeholder={t("请输入学校名称")}
                    className={`mt-2 ${errors.school ? 'border-red-500' : ''}`}
                  />
                )}
                {schoolFixNote && (
                  <p className="text-emerald-600 text-sm mt-1">✓ {t("已自动纠正为")} {schoolFixNote}</p>
                )}
                {errors.school && <p className="text-red-500 text-sm mt-1">{errors.school}</p>}
              </div>

              <div>
                <Label htmlFor="center">{t("中心 *")}</Label>
                <Select value={formData.center} onValueChange={(value) => {
                    handleInputChange('center', value)
                    // Also set centerId when center selection changes
                    const matched = centers.find(c => c.code === value)
                    if (matched) handleInputChange('centerId', matched.id)
                  }}>
                  <SelectTrigger className={errors.center ? 'border-red-500' : ''}>
                    <SelectValue placeholder={t("选择中心")} />
                  </SelectTrigger>
                  <SelectContent>
                    {centers.map((c) => (
                      <SelectItem key={c.id} value={c.code}>{c.name}</SelectItem>
                    ))}
                    {centers.length === 0 && (
                      <SelectItem value="PU1">{t("PU1 分院")}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                {errors.center && <p className="text-red-500 text-sm mt-1">{errors.center}</p>}
              </div>

              <div>
                <Label htmlFor="serviceType">{t("服务类型 *")}</Label>
                <Select value={formData.serviceType} onValueChange={(value) => handleInputChange('serviceType', value)}>
                  <SelectTrigger className={errors.serviceType ? 'border-red-500' : ''}>
                    <SelectValue placeholder={t("选择服务类型")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="afterschool">{t("安亲")}</SelectItem>
                    <SelectItem value="tuition">{t("补习")}</SelectItem>
                  </SelectContent>
                </Select>
                {errors.serviceType && <p className="text-red-500 text-sm mt-1">{errors.serviceType}</p>}
              </div>
            </div>
          </div>

          {/* 父母信息 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t("父母信息")}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="fatherName">{t("父亲姓名")}</Label>
                <Input
                  id="fatherName"
                  value={formData.fatherName || ''}
                  onChange={(e) => handleInputChange('fatherName', e.target.value)}
                  placeholder={t("父亲姓名")}
                />
              </div>

              <div>
                <Label htmlFor="motherName">{t("母亲姓名")}</Label>
                <Input
                  id="motherName"
                  value={formData.motherName || ''}
                  onChange={(e) => handleInputChange('motherName', e.target.value)}
                  placeholder={t("母亲姓名")}
                />
              </div>

              <div>
                <Label htmlFor="fatherPhone">{t("父亲电话")}</Label>
                <Input
                  id="fatherPhone"
                  value={formData.fatherPhone || ''}
                  onChange={(e) => handleInputChange('fatherPhone', e.target.value)}
                  placeholder={t("父亲联系电话")}
                />
              </div>

              <div>
                <Label htmlFor="motherPhone">{t("母亲电话")}</Label>
                <Input
                  id="motherPhone"
                  value={formData.motherPhone || ''}
                  onChange={(e) => handleInputChange('motherPhone', e.target.value)}
                  placeholder={t("母亲联系电话")}
                />
              </div>

              <div>
                <Label htmlFor="email">{t('report.email')}</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email || ''}
                  onChange={(e) => handleInputChange('email', e.target.value)}
                  placeholder={t('student.email_address')}
                  className={errors.email ? 'border-red-500' : ''}
                />
                {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email}</p>}
              </div>
            </div>
          </div>

          {/* 紧急联络人 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t("紧急联络人")}</h3>
            <div className="space-y-3">
              {(formData.emergency_contacts || []).map((ec: any, idx: number) => (
                <div key={idx} className="border rounded-lg p-3 space-y-2">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <Label>{t("姓名")}</Label>
                      <Input
                        value={ec.name || ''}
                        onChange={(e) => {
                          const list = [...(formData.emergency_contacts || [])]
                          list[idx] = { ...list[idx], name: e.target.value }
                          setFormData((prev: any) => ({ ...prev, emergency_contacts: list }))
                        }}
                        placeholder={t("联系人姓名")}
                      />
                    </div>
                    <div>
                      <Label>{t("电话")}</Label>
                      <Input
                        value={ec.phone || ''}
                        onChange={(e) => {
                          const list = [...(formData.emergency_contacts || [])]
                          list[idx] = { ...list[idx], phone: e.target.value }
                          setFormData((prev: any) => ({ ...prev, emergency_contacts: list }))
                        }}
                        placeholder={t("联系电话")}
                      />
                    </div>
                    <div>
                      <Label>{t("关系")}</Label>
                      <Input
                        value={ec.relation || ''}
                        onChange={(e) => {
                          const list = [...(formData.emergency_contacts || [])]
                          list[idx] = { ...list[idx], relation: e.target.value }
                          setFormData((prev: any) => ({ ...prev, emergency_contacts: list }))
                        }}
                        placeholder={t("与学生关系")}
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-red-500 hover:text-red-700"
                    onClick={() => {
                      const list = (formData.emergency_contacts || []).filter((_: any, i: number) => i !== idx)
                      setFormData((prev: any) => ({ ...prev, emergency_contacts: list }))
                    }}
                  >
                    {t("移除")}
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const list = [...(formData.emergency_contacts || []), { name: '', phone: '', relation: '' }]
                  setFormData((prev: any) => ({ ...prev, emergency_contacts: list }))
                }}
              >
                {t("+ 添加紧急联系人")}
              </Button>
            </div>
          </div>

          {/* 健康信息 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t("健康信息")}</h3>
            <div>
              <Label htmlFor="healthInfo">{t("健康/过敏记录")}</Label>
              <Textarea
                id="healthInfo"
                value={formData.healthInfo || ''}
                onChange={(e) => handleInputChange('healthInfo', e.target.value)}
                placeholder={t("请详细描述学生的健康状况、过敏史、特殊需求等")}
                rows={3}
              />
            </div>
          </div>

          {/* 接送信息 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t("接送信息")}</h3>
            <div className="space-y-4">
              <div>
                <Label htmlFor="pickupMethod">{t("接送方式")}</Label>
                <Select value={formData.pickupMethod} onValueChange={(value) => handleInputChange('pickupMethod', value)}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("选择接送方式")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="parent">{t("父母接送")}</SelectItem>
                    <SelectItem value="guardian">{t("监护人接送")}</SelectItem>
                    <SelectItem value="authorized">{t("授权人接送")}</SelectItem>
                    <SelectItem value="public">{t("公共交通")}</SelectItem>
                    <SelectItem value="walking">{t("步行")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* 载送人资料：选监护人或授权人时显示 */}
              {(formData.pickupMethod === 'guardian' || formData.pickupMethod === 'authorized') && (
                <div className="space-y-3 border rounded-lg p-3 bg-gray-50">
                  <Label className="text-sm font-medium">
                    {formData.pickupMethod === 'guardian' ? '监护人资料' : '授权人资料'}
                  </Label>
                  {(formData.pickup_persons || []).map((pp: any, idx: number) => (
                    <div key={idx} className="border rounded-lg p-3 space-y-2 bg-white">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <Label>{t("姓名")}</Label>
                          <Input
                            value={pp.name || ''}
                            onChange={(e) => {
                              const list = [...(formData.pickup_persons || [])]
                              list[idx] = { ...list[idx], name: e.target.value }
                              setFormData((prev: any) => ({ ...prev, pickup_persons: list }))
                            }}
                            placeholder={t("载送人姓名")}
                          />
                        </div>
                        <div>
                          <Label>{t("电话")}</Label>
                          <Input
                            value={pp.phone || ''}
                            onChange={(e) => {
                              const list = [...(formData.pickup_persons || [])]
                              list[idx] = { ...list[idx], phone: e.target.value }
                              setFormData((prev: any) => ({ ...prev, pickup_persons: list }))
                            }}
                            placeholder={t("联系电话")}
                          />
                        </div>
                        <div>
                          <Label>{t("关系")}</Label>
                          <Input
                            value={pp.relation || ''}
                            onChange={(e) => {
                              const list = [...(formData.pickup_persons || [])]
                              list[idx] = { ...list[idx], relation: e.target.value }
                              setFormData((prev: any) => ({ ...prev, pickup_persons: list }))
                            }}
                            placeholder={t("与学生关系")}
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-red-500 hover:text-red-700"
                        onClick={() => {
                          const list = (formData.pickup_persons || []).filter((_: any, i: number) => i !== idx)
                          setFormData((prev: any) => ({ ...prev, pickup_persons: list }))
                        }}
                      >
                        {t("移除")}
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const list = [...(formData.pickup_persons || []), { name: '', phone: '', relation: '' }]
                      setFormData((prev: any) => ({ ...prev, pickup_persons: list }))
                    }}
                  >
                    {t("+ 添加载送人")}
                  </Button>
                  <p className="text-xs text-gray-500">{t("每天接送记录请在「接送管理」页面登记")}</p>
                </div>
              )}
            </div>
          </div>

          {/* 注册和学费信息 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t("注册和学费信息")}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="registrationDate">{t("注册日期")}</Label>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !formData.registrationDate && "text-muted-foreground"
                  )}
                  onClick={() => setIsRegistrationCalendarOpen(true)}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {formData.registrationDate ? format(new Date(formData.registrationDate), "PPP") : <span>{t("选择注册日期")}</span>}
                </Button>
              </div>

              <div>
                <Label htmlFor="tuitionStatus">{t("学费状态")}</Label>
                <Select value={formData.tuitionStatus} onValueChange={(value) => handleInputChange('tuitionStatus', value)}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("选择学费状态")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">{t('student.pending_payment')}</SelectItem>
                    <SelectItem value="paid">{t('student.paid')}</SelectItem>
                    <SelectItem value="partial">{t("部分付款")}</SelectItem>
                    <SelectItem value="overdue">{t('student.overdue')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* 积分系统 */}
          <div className="flex items-center justify-between p-3 bg-amber-50 rounded-lg border border-amber-200">
            <div>
              <Label className="text-sm font-medium">{t("积分系统")}</Label>
              <p className="text-xs text-amber-600">{t("关闭后该学生不出现在排行榜和积分操作中")}</p>
            </div>
            <select
              value={formData.points_enabled ? '1' : '0'}
              onChange={(e) => setFormData((prev: any) => ({ ...prev, points_enabled: e.target.value === '1' }))}
              className="text-sm rounded-md border border-amber-300 bg-white px-3 py-1.5 font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              <option value="1">{t("启用")}</option>
              <option value="0">{t("关闭")}</option>
            </select>
          </div>

          {/* 报生纸副本 */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b pb-2">{t("报生纸副本")}</h3>
            <div>
              <Label htmlFor="birthCertificate">{t("上传报生纸副本")}</Label>
              <div className="mt-2">
                <Input
                  id="birthCertificate"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={handleFileChange}
                  className="cursor-pointer"
                />
                <p className="text-xs text-gray-500 mt-1">{t("支持 PDF、JPG、JPEG、PNG 格式，最大 5MB")}</p>
                {birthCertificateFile && (
                  <div className="flex items-center gap-2 mt-2 p-2 bg-green-50 border border-green-200 rounded">
                    <FileText className="h-4 w-4 text-green-600" />
                    <span className="text-sm text-green-700">{birthCertificateFile.name}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 日历对话框 - 出生日期 */}
          <Dialog open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>{t("选择学生出生日期")}</DialogTitle>
              </DialogHeader>
              
              <div className="space-y-4">
                {/* 快速年份选择 */}
                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs h-6 p-1 w-full justify-between"
                    onClick={() => setShowQuickYears(!showQuickYears)}
                  >
                    <span>{t("快速选择年份")}</span>
                    <span>{showQuickYears ? '▼' : '▶'}</span>
                  </Button>
                  
                  {showQuickYears && (
                    <div className="space-y-3 border-t pt-3">
                      {/* 小学年份 */}
                      <div className="space-y-2">
                        <p className="text-xs text-blue-600 font-medium">{t("小学 (7-12岁):")}</p>
                        <div className="grid grid-cols-6 gap-1">
                          {[2018, 2017, 2016, 2015, 2014, 2013].map((year) => (
                            <Button
                              key={year}
                              variant="outline"
                              size="sm"
                              className="text-xs h-6 bg-blue-50 hover:bg-blue-100 px-1"
                              onClick={() => {
                                const dateString = `${year}-01-01`
                                handleInputChange('dob', dateString)
                                setIsCalendarOpen(false)
                              }}
                            >
                              {year}
                            </Button>
                          ))}
                        </div>
                      </div>
                      
                      {/* 中学年份 */}
                      <div className="space-y-2">
                        <p className="text-xs text-green-600 font-medium">{t("中学 (13-17岁):")}</p>
                        <div className="grid grid-cols-5 gap-1">
                          {[2012, 2011, 2010, 2009, 2008].map((year) => (
                            <Button
                              key={year}
                              variant="outline"
                              size="sm"
                              className="text-xs h-6 bg-green-50 hover:bg-green-100 px-1"
                              onClick={() => {
                                const dateString = `${year}-01-01`
                                handleInputChange('dob', dateString)
                                setIsCalendarOpen(false)
                              }}
                            >
                              {year}
                            </Button>
                          ))}
                        </div>
                      </div>
                      
                      {/* 预科年份 */}
                      <div className="space-y-2">
                        <p className="text-xs text-purple-600 font-medium">{t("预科 (18-19岁):")}</p>
                        <div className="grid grid-cols-1 gap-1">
                          {[2007].map((year) => (
                            <Button
                              key={year}
                              variant="outline"
                              size="sm"
                              className="text-xs h-6 bg-purple-50 hover:bg-purple-100 px-1"
                              onClick={() => {
                                const dateString = `${year}-01-01`
                                handleInputChange('dob', dateString)
                                setIsCalendarOpen(false)
                              }}
                            >
                              {year}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                
                {/* 日历组件 */}
                <Calendar
                  mode="single"
                  selected={formData.dob ? new Date(formData.dob) : undefined}
                  onSelect={(date) => {
                    if (date) {
                      const year = date.getFullYear()
                      const month = String(date.getMonth() + 1).padStart(2, '0')
                      const day = String(date.getDate()).padStart(2, '0')
                      const dateString = `${year}-${month}-${day}`
                      handleInputChange('dob', dateString)
                    } else {
                      handleInputChange('dob', '')
                    }
                    setIsCalendarOpen(false)
                  }}
                  disabled={(date) => {
                    const today = new Date()
                    const minDate = new Date("1990-01-01")
                    const maxDate = new Date()
                    return date > maxDate || date < minDate
                  }}
                  className="rounded-md border"
                  captionLayout="dropdown"
                  fromYear={1990}
                  toYear={new Date().getFullYear()}
                />
                
                {/* 底部操作 */}
                <div className="flex justify-between items-center pt-2 border-t">
                  <p className="text-sm text-gray-600">
                    {formData.dob ? `已选择: ${format(new Date(formData.dob), "yyyy年MM月dd日")}` : '请选择日期'}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      handleInputChange('dob', '')
                      setIsCalendarOpen(false)
                    }}
                  >
                    {t("清除")}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* 日历对话框 - 注册日期 */}
          <Dialog open={isRegistrationCalendarOpen} onOpenChange={setIsRegistrationCalendarOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>{t("选择注册日期")}</DialogTitle>
              </DialogHeader>
              
              <Calendar
                mode="single"
                selected={formData.registrationDate ? new Date(formData.registrationDate) : undefined}
                onSelect={(date) => {
                  if (date) {
                    const year = date.getFullYear()
                    const month = String(date.getMonth() + 1).padStart(2, '0')
                    const day = String(date.getDate()).padStart(2, '0')
                    const dateString = `${year}-${month}-${day}`
                    handleInputChange('registrationDate', dateString)
                  } else {
                    handleInputChange('registrationDate', '')
                  }
                  setIsRegistrationCalendarOpen(false)
                }}
                disabled={(date) => {
                  const today = new Date()
                  return date > today
                }}
                className="rounded-md border"
                captionLayout="dropdown"
                fromYear={2020}
                toYear={new Date().getFullYear()}
              />
            </DialogContent>
          </Dialog>

          {Object.keys(errors).length > 0 && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                {t("请检查并修正表单中的错误信息")}
              </AlertDescription>
            </Alert>
          )}

          {submitError && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                {submitError}
              </AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {t("取消")}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? '保存中...' : (isEditing ? '更新' : '添加')}
            </Button>
          </div>
        </form>
      </DialogContent>
      <AvatarCropDialog
        file={cropAvatarFile}
        open={Boolean(cropAvatarFile)}
        onClose={() => setCropAvatarFile(null)}
        onConfirm={handleAvatarCropConfirm}
      />
    </Dialog>
  )
} 