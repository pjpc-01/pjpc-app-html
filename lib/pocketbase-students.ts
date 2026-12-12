import PocketBase from 'pocketbase'
import { getPocketBase } from './pocketbase'

// 获取智能PocketBase实例
const getPb = async () => await getPocketBase()

// Helper: convert avatar filename to full PB file URL (via proxy)
type PbFileRecord = {
  id?: string
  collectionId?: string
  collectionName?: string
  photo?: string
  avatar?: string
}

const getAvatarUrl = (record: PbFileRecord): string | undefined => {
  const avatar = record.photo || record.avatar
  if (!avatar) return undefined
  if (avatar.startsWith('http')) return avatar
  // ?thumb=100x100：列表头像只要小图。不加就是原图，单张能到 2MB（2026-11-22 实测列表卡 15.8 秒）
  // 顺手去掉每个学生一条 console.log —— 120 个学生就是 120 条日志
  return `/api/pocketbase-proxy/api/files/${record.collectionName || record.collectionId || 'students'}/${record.id}/${avatar}?thumb=100x100`
}

// 统一的学生数据接口 - 所有数据来自 students 集合
export interface Student {
  id: string
  
  // 基本信息（PB students 集合实际字段是 camelCase，snake_case 只为兼容老代码保留）
  student_id?: string
  student_name?: string
  name?: string
  grade?: string
  /** 班级（如 1H / 5B）——2026-11 新增 PB 字段 class_name */
  class_name?: string
  is_peralihan?: boolean
  dob?: string
  /** 停学日期（YYYY-MM-DD）：到了这天自动转 withdrawn，积分/卡片关闭；留空=不停学 */
  leave_date?: string
  fatherName?: string
  motherName?: string
  fatherPhone?: string
  motherPhone?: string
  father_name?: string
  mother_name?: string
  father_phone?: string
  mother_phone?: string
  home_address?: string
  gender?: string
  serviceType?: 'afterschool' | 'tuition'
  services?: 'Daycare' | 'Tuition'
  register_form_url?: string
  standard?: string
  level?: 'primary' | 'secondary'
  
  // 🔄 中心关联 — 新系统使用 centerId (relation)，旧版兼容用 center (text)
  centerId?: string
  center?: string
  /** Enrichment（补习班）科目，多科用 · 分隔；学生报告按它逐科显示 */
  enrichment_classes?: string

  // 扩展信息
  nric?: string
  school?: string
  parentPhone?: string
  emergencyContact?: string
  emergencyPhone?: string
  // 紧急联系人动态列表 [{name, phone, relation}]
  emergency_contacts?: { name: string; phone: string; relation: string }[]
  healthInfo?: string
  pickupMethod?: 'parent' | 'guardian' | 'authorized' | 'public' | 'walking'
  // 载送人动态列表 [{name, phone, relation}]
  pickup_persons?: { name: string; phone: string; relation: string }[]
  
  // 接送安排
  authorizedPickup1Name?: string
  authorizedPickup1Phone?: string
  authorizedPickup1Relation?: string
  authorizedPickup2Name?: string
  authorizedPickup2Phone?: string
  authorizedPickup2Relation?: string
  authorizedPickup3Name?: string
  authorizedPickup3Phone?: string
  authorizedPickup3Relation?: string
  
  // 注册和费用信息
  registrationDate?: string
  tuitionStatus?: 'pending' | 'paid' | 'partial' | 'overdue'
  birthCertificate?: string | null
  avatar?: string | null
  
  // 考勤相关字段（新增到students集合）
  cardNumber?: string
  cardType?: 'NFC' | 'RFID'
  studentUrl?: string
  balance?: number
  status?: 'active' | 'inactive' | 'lost' | 'graduated' | 'withdrawn' | 'transferred'
  issuedDate?: string
  expiryDate?: string
  enrollmentDate?: string
  phone?: string
  email?: string
  parentName?: string
  address?: string
  medicalInfo?: string
  notes?: string
  collectionId?: string
  collectionName?: string
  usageCount?: number
  lastUsed?: string
  points?: number
  points_enabled?: boolean
  
  // 系统字段
  created: string
  updated: string
}

export interface StudentCreateData {
  // 基本信息
  student_id?: string
  student_name?: string
  dob?: string
  father_phone?: string
  mother_phone?: string
  home_address?: string
  gender?: string
  serviceType?: 'afterschool' | 'tuition'
  services?: 'Daycare' | 'Tuition'
  register_form_url?: string
  standard?: string
  level?: 'primary' | 'secondary'
  center?: 'WX 01' | 'WX 02' | 'WX 03' | 'WX 04'

  // 扩展信息
  nric?: string
  school?: string
  parentPhone?: string
  emergencyContact?: string
  emergencyPhone?: string
  // 紧急联系人动态列表 [{name, phone, relation}]
  emergency_contacts?: { name: string; phone: string; relation: string }[]
  healthInfo?: string
  pickupMethod?: 'parent' | 'guardian' | 'authorized' | 'public' | 'walking'
  // 载送人动态列表 [{name, phone, relation}]
  pickup_persons?: { name: string; phone: string; relation: string }[]
  
  // 接送安排
  authorizedPickup1Name?: string
  authorizedPickup1Phone?: string
  authorizedPickup1Relation?: string
  authorizedPickup2Name?: string
  authorizedPickup2Phone?: string
  authorizedPickup2Relation?: string
  authorizedPickup3Name?: string
  authorizedPickup3Phone?: string
  authorizedPickup3Relation?: string
  
  // 注册和费用信息
  registrationDate?: string
  tuitionStatus?: 'pending' | 'paid' | 'partial' | 'overdue'
  birthCertificate?: string | null
  avatar?: string | null
  
  // 考勤相关字段
  cardNumber?: string
  cardType?: 'NFC' | 'RFID'
  studentUrl?: string
  balance?: number
  status?: 'active' | 'inactive' | 'lost' | 'graduated' | 'withdrawn' | 'transferred'
  issuedDate?: string
  expiryDate?: string
  enrollmentDate?: string
  phone?: string
  email?: string
  parentName?: string
  address?: string
  medicalInfo?: string
  notes?: string
  usageCount?: number
  lastUsed?: string

  // ── 表单别名（2026-12-03 补：这些是注册表单真传的字段名，以前因为参数是 any 所以没人发现）───
  /** 表单用 name，库里是 student_name */
  name?: string
  grade?: string
  class_name?: string
  fatherName?: string
  father_name?: string
  motherName?: string
  mother_name?: string
  fatherPhone?: string
  motherPhone?: string
  /** 表单传 centerId（UUID），库里 center 存的是 code（PU1 / BATU14）—— 两个都要能收 */
  centerId?: string
  /** 头像文件：前端临时字段，写入前转 FormData，不进库 */
  _avatarFile?: File | null
}

export type StudentUpdateData = Partial<StudentCreateData> // 不包含 id：id 通过参数传递

// ── 列表查询的唯一实现：四个公开函数都走它 ──────────────────────────
const fetchStudentsFromApi = async (query = '', label = '获取学生'): Promise<Student[]> => {
  try {
    const response = await fetch(`/api/students${query}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    const data = await response.json()
    if (data?.success === false) throw new Error(data.error || `${label}失败`)
    const rows: Record<string, any>[] = data?.students || []
    return rows.map(mapStudent)
  } catch (error) {
    console.error(`[students] ${label}失败:`, error)
    throw error instanceof Error ? error : new Error(`${label}失败`)
  }
}

// 获取所有学生 - 通过API路由获取，避免客户端认证问题
// ── 单一映射函数（2026-12-03 结构整改）──────────────────────────────
// 原来 getAllStudents / searchStudents / getStudentsByCenter / getStudentsByStatus
// 各自抄了一份 60 多行的字段映射（合计约 400 行），改一个字段要改四处，漏一处就静默少字段。
// 现在只留这一份；新增字段只改这里。
// 注意：入参是 /api/students 的**原始返回**（camelCase 混 PB 字段名），不是 PB 记录本身。
const mapStudent = (r: Record<string, any>): Student => ({
      id: r.id,
      
      // 基本信息
      student_id: r.student_id,
      student_name: r.name,
      name: r.name,
      dob: r.dob,
      leave_date: r.leave_date || '',
      father_name: r.fatherName,
      mother_name: r.motherName,
      father_phone: r.fatherPhone,
      mother_phone: r.motherPhone,
      home_address: r.address,
      gender: r.gender,
      serviceType: r.serviceType,
      register_form_url: r.registrationLink,
      standard: r.grade,
      grade: r.grade,
      class_name: r.class_name || '',
      level: r.level,
      center: r.expand?.centerId?.code || r.center || '',
      centerId: r.centerId || '',

      // 扩展信息
      nric: r.nric,
      school: r.school,
      parentPhone: r.parentPhone,
      emergencyContact: r.emergencyContact,
      emergencyPhone: r.emergencyPhone,
      healthInfo: r.healthInfo,
      pickupMethod: r.pickupMethod,
      pickup_persons: r.pickup_persons,
      
      // 接送安排
      authorizedPickup1Name: r.authorizedPickup1Name,
      authorizedPickup1Phone: r.authorizedPickup1Phone,
      authorizedPickup1Relation: r.authorizedPickup1Relation,
      authorizedPickup2Name: r.authorizedPickup2Name,
      authorizedPickup2Phone: r.authorizedPickup2Phone,
      authorizedPickup2Relation: r.authorizedPickup2Relation,
      authorizedPickup3Name: r.authorizedPickup3Name,
      authorizedPickup3Phone: r.authorizedPickup3Phone,
      authorizedPickup3Relation: r.authorizedPickup3Relation,
      
      // 注册和费用信息
      registrationDate: r.registrationDate,
      tuitionStatus: r.tuitionStatus,
      birthCertificate: r.birthCert || r.birthCertificate,
      avatar: getAvatarUrl(r),
      
      // 考勤相关字段
      cardNumber: r.cardNumber,
      cardType: r.cardType,
      studentUrl: r.studentUrl,
      balance: r.balance,
      status: r.status || 'active',
      issuedDate: r.issuedDate,
      expiryDate: r.expiryDate,
      enrollmentDate: r.enrollmentDate,
      phone: r.phone,
      email: r.email,
      parentName: r.parentName,
      address: r.address,
      medicalInfo: r.medicalInfo,
      notes: r.notes,
      usageCount: r.usageCount || 0,
      lastUsed: r.lastUsed,
      points: r.points,
      points_enabled: r.points_enabled,
      
      // 系统字段
      created: r.created,
      updated: r.updated,
})

export const getAllStudents = async (): Promise<Student[]> =>
  // 全量（含 withdrawn / 已删），过滤交给 useStudents(isActiveStudent)；
  // 学生管理页要历史名单，所以这里必须带 includeInactive=1
  fetchStudentsFromApi('?includeInactive=1', '获取学生数据')

// 添加学生
export const addStudent = async (studentData: StudentCreateData): Promise<Student> => {
  try {
    
    // 准备要保存的数据（映射到 PB 的字段名）
    const dataToSave: Record<string, any> = {
      name: studentData.student_name || studentData.name || '未命名学生',
      student_id: studentData.student_id || '',
      grade: studentData.standard || studentData.grade || '',
      class_name: studentData.class_name || '',
      fatherName: studentData.fatherName || studentData.father_name || '',
      motherName: studentData.motherName || studentData.mother_name || '',
      fatherPhone: studentData.fatherPhone || studentData.father_phone || '',
      motherPhone: studentData.motherPhone || studentData.mother_phone || '',
      center: studentData.center || '',
      centerId: studentData.centerId || '',
      status: studentData.status || 'active',
      address: studentData.home_address || studentData.address || '',
      gender: studentData.gender || '',
      nric: studentData.nric || '',
      school: studentData.school || '',
      dob: studentData.dob || '',
      leave_date: (studentData as any).leave_date || '',
      email: studentData.email || '',
      phone: studentData.phone || '',
    }
    
    
    // 使用API路由添加学生
    const response = await fetch('/api/students', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(dataToSave),
    })
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }
    
    const data = await response.json()
    
    if (!data.success) {
      throw new Error(data.error || '添加学生失败')
    }
    
    
    // 返回添加后的学生数据
    const newStudent: Student = {
      id: data.student.id,
      student_id: data.student.student_id,
      student_name: data.student.name,
      center: data.student.expand?.centerId?.code || data.student.center || '',
      centerId: data.student.centerId || '',
      status: data.student.status,
      standard: data.student.grade,
      father_name: data.student.fatherName,
      mother_name: data.student.motherName,
      studentUrl: data.student.studentUrl,
      created: data.student.created,
      updated: data.student.updated,
      // 添加其他默认字段
      dob: studentData.dob,
      father_phone: data.student.fatherPhone || studentData.father_phone,
      mother_phone: data.student.motherPhone || studentData.mother_phone,
      home_address: studentData.home_address,
      gender: studentData.gender,
      serviceType: studentData.serviceType,
      register_form_url: studentData.register_form_url,
      level: studentData.level,
      nric: studentData.nric,
      school: studentData.school,
      parentPhone: studentData.parentPhone,
      emergencyContact: studentData.emergencyContact,
      emergencyPhone: studentData.emergencyPhone,
      healthInfo: studentData.healthInfo,
      pickupMethod: studentData.pickupMethod,
      authorizedPickup1Name: studentData.authorizedPickup1Name,
      authorizedPickup1Phone: studentData.authorizedPickup1Phone,
      authorizedPickup1Relation: studentData.authorizedPickup1Relation,
      authorizedPickup2Name: studentData.authorizedPickup2Name,
      authorizedPickup2Phone: studentData.authorizedPickup2Phone,
      authorizedPickup2Relation: studentData.authorizedPickup2Relation,
      authorizedPickup3Name: studentData.authorizedPickup3Name,
      authorizedPickup3Phone: studentData.authorizedPickup3Phone,
      authorizedPickup3Relation: studentData.authorizedPickup3Relation,
      registrationDate: studentData.registrationDate,
      tuitionStatus: studentData.tuitionStatus,
      birthCertificate: studentData.birthCertificate,
      avatar: studentData.avatar,
      cardNumber: studentData.cardNumber,
      cardType: studentData.cardType,
      balance: studentData.balance,
      issuedDate: studentData.issuedDate,
      expiryDate: studentData.expiryDate,
      enrollmentDate: studentData.enrollmentDate,
      phone: studentData.phone,
      email: studentData.email,
      parentName: studentData.parentName,
      address: studentData.address,
      medicalInfo: studentData.medicalInfo,
      notes: studentData.notes,
      usageCount: studentData.usageCount || 0,
      lastUsed: studentData.lastUsed,
    }
    
    return newStudent
    
  } catch (error: any) {
    console.error('添加学生失败:', error)
    throw new Error(`添加学生失败: ${error.message}`)
  }
}

// 更新学生
export const updateStudent = async (id: string, studentData: StudentUpdateData): Promise<Student> => {
  try {

    // If a new avatar file was attached, upload it directly via multipart PATCH
    if (studentData._avatarFile instanceof File) {
      const fd = new FormData()
      fd.append('avatar', studentData._avatarFile)
      const avatarRes = await fetch(`/api/pocketbase-proxy/api/collections/students/records/${id}`, {
        method: 'PATCH', body: fd,
      })
      if (!avatarRes.ok) {
        const err = await avatarRes.json().catch(() => ({}))
        throw new Error(err?.message || '头像上传失败')
      }
      delete studentData._avatarFile
    }
    // Don't pass avatar as string — only upload via file
    delete studentData.avatar
    
    // 映射到 PB 字段名（兼容 camelCase + snake_case）
    const get = (...keys: string[]) => {
      for (const k of keys) {
        const v = (studentData as any)[k]
        if (v !== undefined) return v
      }
      return undefined
    }
    const pbData: Record<string, any> = {}
    
    // Core fields with known PB mapping
    if (get('student_name', 'name') !== undefined) pbData.name = get('student_name', 'name')
    if (get('student_id') !== undefined) pbData.student_id = get('student_id')
    if (get('standard', 'grade') !== undefined) pbData.grade = get('standard', 'grade')
    if (get('class_name', 'className', 'class') !== undefined) pbData.class_name = get('class_name', 'className', 'class')
    
    // Parent fields — form sends camelCase, but also support snake_case
    if (get('fatherName', 'father_name') !== undefined) pbData.fatherName = get('fatherName', 'father_name')
    if (get('motherName', 'mother_name') !== undefined) pbData.motherName = get('motherName', 'mother_name')
    if (get('fatherPhone', 'father_phone') !== undefined) pbData.fatherPhone = get('fatherPhone', 'father_phone')
    if (get('motherPhone', 'mother_phone') !== undefined) pbData.motherPhone = get('motherPhone', 'mother_phone')
    
    // Contact / personal
    if (get('email') !== undefined) pbData.email = get('email')
    if (get('phone') !== undefined) pbData.phone = get('phone')
    if (get('nric') !== undefined) pbData.nric = get('nric')
    if (get('school') !== undefined) pbData.school = get('school')
    if (get('dob') !== undefined) pbData.dob = get('dob')
    if (get('leave_date', 'leaveDate') !== undefined) pbData.leave_date = get('leave_date', 'leaveDate')
    if (get('gender') !== undefined) pbData.gender = get('gender')
    if (get('status') !== undefined) pbData.status = get('status')
    
    // Center / enrollment
    if (get('center') !== undefined) pbData.center = get('center')
    if (get('centerId') !== undefined) pbData.centerId = get('centerId')
    if (get('serviceType') !== undefined) pbData.serviceType = get('serviceType')
    if (get('registrationDate') !== undefined) pbData.registrationDate = get('registrationDate')
    if (get('tuitionStatus') !== undefined) pbData.tuitionStatus = get('tuitionStatus')
    if (get('points_enabled') !== undefined) pbData.points_enabled = get('points_enabled')
    if (get('is_peralihan') !== undefined) pbData.is_peralihan = get('is_peralihan')
    
    // Emergency / health
    if (get('emergencyContact') !== undefined) pbData.emergencyContact = get('emergencyContact')
    if (get('emergencyPhone') !== undefined) pbData.emergencyPhone = get('emergencyPhone')
    if (get('emergency_contacts') !== undefined) pbData.emergency_contacts = get('emergency_contacts')
    if (get('healthInfo') !== undefined) pbData.healthInfo = get('healthInfo')
    if (get('pickupMethod') !== undefined) pbData.pickupMethod = get('pickupMethod')
    if (get('pickup_persons') !== undefined) pbData.pickup_persons = get('pickup_persons')
    
    // Address
    if (get('address', 'home_address') !== undefined) pbData.address = get('address', 'home_address')
    
    // Authorized pickup persons (1-3)
    for (const n of [1, 2, 3]) {
      if (get(`authorizedPickup${n}Name`) !== undefined) pbData[`authorizedPickup${n}Name`] = get(`authorizedPickup${n}Name`)
      if (get(`authorizedPickup${n}Phone`) !== undefined) pbData[`authorizedPickup${n}Phone`] = get(`authorizedPickup${n}Phone`)
      if (get(`authorizedPickup${n}Relation`) !== undefined) pbData[`authorizedPickup${n}Relation`] = get(`authorizedPickup${n}Relation`)
    }
    
    
    const response = await fetch('/api/students', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id,
        ...pbData
      })
    })
    
    if (!response.ok) {
      const errorData = await response.json()
      throw new Error(errorData.error || '更新学生失败')
    }
    
    const result = await response.json()
    
    return result.student
  } catch (error) {
    console.error('❌ 更新学生失败:', error)
    throw new Error(`更新学生失败: ${error instanceof Error ? error.message : '未知错误'}`)
  }
}

// 删除学生 - 通过 proxy API 调用 PocketBase DELETE
export const deleteStudent = async (id: string): Promise<void> => {
  try {
    const response = await fetch(`/api/pocketbase-proxy/api/collections/students/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'deleted' })
    })
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}))
      throw new Error(errData?.message || `HTTP ${response.status}`)
    }
  } catch (error) {
    console.error('❌ 删除学生失败:', error)
    throw new Error(`删除学生失败: ${error instanceof Error ? error.message : '未知错误'}`)
  }
}

// 已删除（2026-12-03 结构整改）：searchStudents / getStudentsByCenter /
// getStudentsByStatus / getStudentById —— 全仓 0 处调用。而且它们从来就没起作用：
// `/api/students` 只是把 query 原样拼给 PB，而 PB 不认 `search=` / `center=` / `status=`
// 这些非 PB 参数（PB 只认 filter=），所以"搜索"实际一直返回全部 149 人。
// 页面侧的筛选（formatGrade、年级/中心下拉）本来就是在客户端做的，用不到这些函数。

