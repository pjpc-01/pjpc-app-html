import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { paginateAll } from '@/lib/paginate'

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const origin = new URL(request.url).origin.replace('https://', 'http://')
    // 导出必须完整 —— 以前 perPage=500，学生超过 500 人时导出的 CSV 会静默少人
    const students = await paginateAll<any>(async (page, perPage) => {
      const response = await fetch(`${origin}/api/pocketbase-proxy/api/collections/students/records?page=${page}&perPage=${perPage}`, {
        headers: { 'x-pjpc-internal': process.env.PROXY_INTERNAL_KEY || '' },
      })
      if (!response.ok) throw new Error(`Proxy error ${response.status}`)
      return await response.json()
    })
    
    // Convert to CSV
    const headers = ["Name", "Student ID", "Grade", "DOB", "Parent Phone", "Address", "Gender", "Status"]
    const csvRows = [headers.join(",")]
    
    for (const s of students) {
      const row = [
        `"${s.name || ''}"`,
        `"${s.student_id || ''}"`,
        `"${s.grade || ''}"`,
        `"${s.dob || ''}"`,
        `"${s.parentPhone || ''}"`,
        `"${s.address || ''}"`,
        `"${s.gender || ''}"`,
        `"${s.status || ''}"`
      ]
      csvRows.push(row.join(","))
    }
    
    const csvContent = csvRows.join("\\n")
    
    return new NextResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename=students_export.csv'
      }
    })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
