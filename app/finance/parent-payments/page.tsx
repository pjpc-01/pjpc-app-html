"use client"

import PageLayout from "@/components/layouts/PageLayout"
import ParentPaymentReview from "@/app/components/finance/ParentPaymentReview"
import { useLanguage } from "@/contexts/language-context"

export default function FinanceParentPaymentsPage() {
  const { t } = useLanguage()
  return (
    <PageLayout
      title={t("家长缴费")}
      description={t("家长上传的转账凭证，核对后点通过才正式入账")}
      userRole="admin"
      status="系统正常"
      background="bg-gray-50"
    >
      <ParentPaymentReview />
    </PageLayout>
  )
}
