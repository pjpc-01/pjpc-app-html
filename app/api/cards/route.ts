import { NextRequest, NextResponse } from 'next/server'
import { PB_URL, pbFetchRaw, pbListAll } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'


// GET — 获取所有卡片 + 学生/教师映射
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const token = await getAdminToken()

    // 真分页：卡 151 / 学生 152 / 教师 35，但这些都是会长的表，别再赌 500
    const [cards, studentRows, teacherRows] = await Promise.all([
      pbListAll('nfc_cards', 'sort=-created', { token }),
      pbListAll('students', 'fields=id,name,cardNumber,center,status,student_name,grade', { token }),
      pbListAll('teachers', 'fields=id,name,cardNumber', { token }),
    ])
    const studentsRes = { items: studentRows }
    const teachersRes = { items: teacherRows }

    const sMap: Record<string, { id: string; name: string; cardNumber?: string; center?: string; status?: string; grade?: string }> = {}
    for (const s of (studentsRes.items || [])) {
      sMap[s.id] = { id: s.id, name: s.student_name || s.name, cardNumber: s.cardNumber, center: s.center, status: s.status, grade: s.grade }
    }

    const tMap: Record<string, { id: string; name: string; cardNumber?: string }> = {}
    for (const t of (teachersRes.items || [])) {
      tMap[t.id] = { id: t.id, name: t.name, cardNumber: t.cardNumber }
    }

    return NextResponse.json({
      success: true,
      cards: cards || [],
      students: sMap,
      teachers: tMap,
    })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
