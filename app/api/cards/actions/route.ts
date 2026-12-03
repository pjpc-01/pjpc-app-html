import { NextRequest, NextResponse } from 'next/server'
import { PB_URL, pbFetchRaw } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { normalizeCardUid } from '@/lib/utils'
import { getAdminToken } from '@/lib/pb-admin-token'


// POST — 发卡
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const token = await getAdminToken()
    const body = await request.json()
    const { card_uid, type, personId, notes } = body

    if (!card_uid || !personId) {
      return NextResponse.json({ error: '缺少 card_uid 或 personId' }, { status: 400 })
    }

    // Normalize to canonical format
    const normalizedUid = normalizeCardUid(card_uid)

    const payload: any = { card_uid: normalizedUid, type: type || 'student', status: 'active', notes: notes || '手动发卡' }
    if (type === 'teacher') payload.teacherId = personId
    else payload.studentId = personId

    const res = await pbFetchRaw(`${PB_URL}/api/collections/nfc_cards/records`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), token: token })
    const card = await res.json()

    // Also update profile cardNumber (use normalized)
    const collection = type === 'teacher' ? 'teachers' : 'students'
    await pbFetchRaw(`${PB_URL}/api/collections/${collection}/records/${personId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardNumber: normalizedUid }), token: token })

    return NextResponse.json({ success: true, card })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

// PATCH — 停用/恢复卡片 或 转绑
export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const token = await getAdminToken()
    const body = await request.json()
    const { cardId, status, action } = body
    if (!cardId) return NextResponse.json({ error: '缺少 cardId' }, { status: 400 })

    // Transfer card to new person
    if (action === 'transfer') {
      const { newPersonId, newType, newPersonType } = body
      if (!newPersonId) return NextResponse.json({ error: '缺少 newPersonId' }, { status: 400 })

      // Get current card to find old person
      const getRes = await pbFetchRaw(`${PB_URL}/api/collections/nfc_cards/records/${cardId}`, { token: token })
      const currentCard = await getRes.json()

      // Clear old person's cardNumber
      if (currentCard.studentId) {
        await pbFetchRaw(`${PB_URL}/api/collections/students/records/${currentCard.studentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardNumber: '' }), token: token })
      }
      if (currentCard.teacherId) {
        await pbFetchRaw(`${PB_URL}/api/collections/teachers/records/${currentCard.teacherId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardNumber: '' }), token: token })
      }

      const type = newType || currentCard.type
      const payload: any = { type }
      if (type === 'teacher') payload.teacherId = newPersonId
      else payload.studentId = newPersonId
      // Clear the other field
      if (type === 'teacher') payload.studentId = ''
      else payload.teacherId = ''

      const updateRes = await pbFetchRaw(`${PB_URL}/api/collections/nfc_cards/records/${cardId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), token: token })
      const updatedCard = await updateRes.json()

      // Set new person's cardNumber
      const collection = type === 'teacher' ? 'teachers' : 'students'
      const normUid = currentCard.card_uid || ''
      await pbFetchRaw(`${PB_URL}/api/collections/${collection}/records/${newPersonId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardNumber: normUid }), token: token })

      return NextResponse.json({ success: true, card: updatedCard })
    }

    const res = await pbFetchRaw(`${PB_URL}/api/collections/nfc_cards/records/${cardId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: status || 'inactive' }), token: token })

    return NextResponse.json({ success: true, card: await res.json() })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}

// DELETE — 删除卡片
export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const token = await getAdminToken()
    const { searchParams } = new URL(request.url)
    const cardId = searchParams.get('id')
    if (!cardId) return NextResponse.json({ error: '缺少 id' }, { status: 400 })

    await pbFetchRaw(`${PB_URL}/api/collections/nfc_cards/records/${cardId}`, { method: 'DELETE', token: token })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
