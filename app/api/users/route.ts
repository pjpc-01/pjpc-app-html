import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import PocketBase from 'pocketbase'
import { authenticateAdmin } from '@/lib/auth-utils'

const pb = new PocketBase(process.env.POCKETBASE_URL || 'http://pjpc.tplinkdns.com:8090')

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin'])
  if ('error' in gate) return gate.error

  try {
    
    // 管理员认证
    try {
      await authenticateAdmin(pb)
    } catch (authError) {
      console.error('❌ 管理员认证失败:', authError)
      return NextResponse.json(
        { error: '认证失败', details: authError instanceof Error ? authError.message : '未知错误' },
        { status: 401 }
      )
    }

    // 获取用户数据
    try {
      // 原来写死 100：账号过百以后第 101 个之后的人（含家长、老师）整批从页面消失，
      // 看起来像「账号丢了」。PB 上限 500，够用；再多就上 perPage/page。
      const sp = request.nextUrl.searchParams
      const perPage = Math.min(500, Math.max(1, Number(sp.get('perPage')) || 500))
      const page = Math.max(1, Number(sp.get('page')) || 1)
      const usersResult = await pb.collection('users').getList(page, perPage, {
        sort: '-created'
      })
      
      
      return NextResponse.json({
        success: true,
        users: usersResult.items,
        totalItems: usersResult.totalItems,
        page: usersResult.page,
        perPage: usersResult.perPage,
        totalPages: usersResult.totalPages
      })
    } catch (fetchError: any) {
      console.error('❌ 获取用户数据失败:', fetchError)
      
      // 如果集合不存在，返回空结果
      if (fetchError.status === 400 || fetchError.status === 404) {
        return NextResponse.json({
          success: true,
          users: [],
          totalItems: 0,
          page: 1,
          perPage: 100,
          totalPages: 0
        })
      }
      
      return NextResponse.json(
        { 
          success: false, 
          error: '获取用户数据失败', 
          details: fetchError.message || '未知错误' 
        },
        { status: 500 }
      )
    }
  } catch (error) {
    console.error('❌ API错误:', error)
    return NextResponse.json(
      { 
        success: false, 
        error: '服务器内部错误', 
        details: error instanceof Error ? error.message : '未知错误' 
      },
      { status: 500 }
    )
  }
}
