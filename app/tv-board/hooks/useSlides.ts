import { useMemo } from 'react'
import { buildSlides } from '../utils/tvBoardData'

export function useSlides(sortedStudents: any[], monthBirthdays: any[], announcements: any[], transactions: any[] = [], studentsPerPage: number = 12, activities: any[] = []) {
  return useMemo(() => {
    const result = buildSlides(sortedStudents, monthBirthdays, announcements, transactions, studentsPerPage, activities)
    return result
  }, [sortedStudents, monthBirthdays, announcements, transactions, studentsPerPage, activities])
}
