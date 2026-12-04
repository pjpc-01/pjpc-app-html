import { useState, useEffect, useCallback } from 'react'
import { getAllStudents, Student as PocketBaseStudent, addStudent as addStudentToPb, updateStudent as updateStudentInPb, deleteStudent as deleteStudentFromPb } from '@/lib/pocketbase-students'
import { formatGrade } from '@/lib/utils'

// 使用与 lib/pocketbase-students.ts 相同的 Student 接口
export type Student = PocketBaseStudent

// 默认只给「在读」学生（status=active）。
// 2026-12-04 院长反馈：停学/离校的学生还在学费表里出现 —— 根因是这里把全库
// 152 个学生（含 40 个 withdrawn、3 个 deleted）一股脑返回，各页面只过滤了 graduated。
// 需要历史名单的页面（学生管理）传 { includeInactive: true }。
const INACTIVE = new Set(['withdrawn', 'inactive', 'deleted', 'transferred', 'graduated'])

export const useStudents = (options?: { includeInactive?: boolean }) => {
  const includeInactive = options?.includeInactive === true
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchStudents = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      
      const allStudents = await getAllStudents()
      const visible = includeInactive
        ? allStudents
        : allStudents.filter((s: any) => !INACTIVE.has(String(s.status || 'active').toLowerCase()))
      // Normalize grade at source
      const normalized = visible.map((s: any) => ({
        ...s,
        grade: formatGrade(s.grade, s.is_peralihan),
        standard: formatGrade(s.standard || s.grade, s.is_peralihan),
      }))
      setStudents(normalized)
      
      if (visible.length > 0) {
        const centerCounts = normalized.reduce((acc: any, student: any) => {
          const center = student.center || 'WX 01'
          acc[center] = (acc[center] || 0) + 1
          return acc
        }, {} as Record<string, number>)
      } else {
        console.warn('⚠️ useStudents: 没有获取到学生数据')
      }
    } catch (err: any) {
      console.error('❌ useStudents: 获取学生数据失败:', err)
      setError(err.message || '获取学生数据失败')
    } finally {
      setLoading(false)
    }
  }, [includeInactive])

  const refetch = useCallback(() => {
    fetchStudents()
  }, [fetchStudents])

  // 添加学生
  const addStudent = useCallback(async (studentData: Partial<Student>) => {
    try {
      const newStudent = await addStudentToPb(studentData as any)
      await fetchStudents() // 刷新数据
      return newStudent
    } catch (err: any) {
      console.error('添加学生失败:', err)
      throw new Error(err.message || '添加学生失败')
    }
  }, [fetchStudents])

  // 更新学生
  const updateStudent = useCallback(async (studentId: string, studentData: Partial<Student>) => {
    try {
      const updatedStudent = await updateStudentInPb(studentId, studentData as any)
      await fetchStudents() // 刷新数据
      return updatedStudent
    } catch (err: any) {
      console.error('更新学生失败:', err)
      throw new Error(err.message || '更新学生失败')
    }
  }, [fetchStudents])

  // 删除学生
  const deleteStudent = useCallback(async (studentId: string) => {
    try {
      await deleteStudentFromPb(studentId)
      await fetchStudents() // 刷新数据
    } catch (err: any) {
      console.error('删除学生失败:', err)
      throw new Error(err.message || '删除学生失败')
    }
  }, [fetchStudents])

  // 初始数据获取
  useEffect(() => {
    fetchStudents()
  }, [fetchStudents])

  return {
    students,
    loading,
    error,
    fetchStudents,
    refetch,
    addStudent,
    updateStudent,
    deleteStudent
  }
}
