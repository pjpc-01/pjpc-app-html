import { NextRequest, NextResponse } from 'next/server'
import { pbFetchRaw, PB_URL } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'


export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const token = await getAdminToken()
    
    // Get centers via fetch
    const centersRes = await pbFetchRaw(`${PB_URL}/api/collections/centers/records?sort=name&perPage=100`, { token: token })
    if (!centersRes.ok) {
      const text = await centersRes.text()
      return NextResponse.json({ success: false, error: text.slice(0, 200) }, { status: 500 })
    }
    const centersData = await centersRes.json()
    const records = centersData.items || []
    
    // Get student counts
    const studentsRes = await pbFetchRaw(`${PB_URL}/api/collections/students/records?perPage=500&fields=id,centerId,center,status`, { token: token })
    const studentsData = await studentsRes.json()
    const students = studentsData.items || []

    const countMap: Record<string, number> = {}
    students.forEach((s: any) => {
      const id = s.centerId || s.center
      if (id && s.status === 'active') {
        countMap[id] = (countMap[id] || 0) + 1
      }
    })

    const data = records.map((r: any) => ({
      ...r,
      studentCount: countMap[r.id] || 0,
    }))

    return NextResponse.json({ success: true, data })
  } catch (error: any) {
    console.error('[centers] GET error:', error?.message, error?.stack?.slice(0, 200))
    return NextResponse.json(
      { success: false, error: error?.message || '未知错误' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const token = await getAdminToken()
    const body = await request.json()
    
    const res = await pbFetchRaw(`${PB_URL}/api/collections/centers/records`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), token: token })
    
    if (!res.ok) {
      const text = await res.text()
      throw new Error(text.slice(0, 200))
    }
    
    const record = await res.json()
    return NextResponse.json({ success: true, data: record })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const token = await getAdminToken()
    const body = await request.json()
    const { id, ...fields } = body
    if (!id) return NextResponse.json({ success: false, error: '缺少ID' }, { status: 400 })
    
    const res = await pbFetchRaw(`${PB_URL}/api/collections/centers/records/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields), token: token })
    
    if (!res.ok) {
      const text = await res.text()
      throw new Error(text.slice(0, 200))
    }
    
    const record = await res.json()
    return NextResponse.json({ success: true, data: record })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const token = await getAdminToken()
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    if (!id) return NextResponse.json({ success: false, error: '缺少ID' }, { status: 400 })
    
    const res = await pbFetchRaw(`${PB_URL}/api/collections/centers/records/${id}`, { method: 'DELETE', token: token })
    
    if (!res.ok) {
      const text = await res.text()
      throw new Error(text.slice(0, 200))
    }
    
    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message }, { status: 500 })
  }
}
