import { useMemo } from 'react'
import { buildStudentPoints } from '../utils/tvBoardData'

export function useStudentPoints(students: any[], points: any[], center: string) {
  return useMemo(() => {
    const result = buildStudentPoints(students, points, center)
    return result
  }, [students, points, center])
}
