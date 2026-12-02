"use client"

/**
 * 薪资页的四个「删除」确认框：单条薪资结构、单条薪资记录、批量结构、批量记录。
 *
 * 从 TeacherSalaryManagement 里拆出来的第二块。全部是确认框，不含业务逻辑：
 * 点了确认就回调父组件（onConfirm），父组件负责真正删除。
 * 批量框里的明细由父组件算好传进来（labels），这里只负责显示。
 */
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { Loader2, Trash2 } from "lucide-react"

interface SingleDelete {
  open: boolean
  onCancel: () => void
  onConfirm: () => void
}

interface BatchDelete {
  open: boolean
  onOpenChange: (open: boolean) => void
  count: number
  labels: string[]
  deleting: boolean
  onConfirm: () => void
}

interface Props {
  structureDelete: SingleDelete
  recordDelete: SingleDelete
  structureBatch: BatchDelete
  recordBatch: BatchDelete
}

export default function SalaryDeleteDialogs({
  structureDelete,
  recordDelete,
  structureBatch,
  recordBatch,
}: Props) {
  const { t } = useLanguage()

  return (
    <>
      {/* 删除薪资结构确认对话框 */}
      <Dialog open={structureDelete.open} onOpenChange={(open) => {
        if (!open) structureDelete.onCancel()
      }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              {t("确认删除薪资结构")}
            </DialogTitle>
            <DialogDescription>
              <div className="space-y-2 mt-2">
                <p>{t("确定要删除这个薪资结构吗？此操作不可撤销。")}</p>
                <p className="text-xs text-red-500">{t("⚠️ 相关教师的薪资计算将受到此操作影响。")}</p>
              </div>
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={structureDelete.onCancel}>
              {t("取消")}
            </Button>
            <Button variant="destructive" onClick={structureDelete.onConfirm}>
              {t("删除")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 删除薪资记录确认对话框 */}
      <Dialog open={recordDelete.open} onOpenChange={(open) => {
        if (!open) recordDelete.onCancel()
      }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              {t("确认删除薪资记录")}
            </DialogTitle>
            <DialogDescription>
              <div className="space-y-2 mt-2">
                <p>{t("确定要删除这条薪资记录吗？此操作不可撤销。")}</p>
                <p className="text-xs text-red-500">{t("⚠️ 已删除的薪资记录将无法恢复。")}</p>
              </div>
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={recordDelete.onCancel}>
              {t("取消")}
            </Button>
            <Button variant="destructive" onClick={recordDelete.onConfirm}>
              {t("删除")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Batch Delete Structures Dialog */}
      <Dialog open={structureBatch.open} onOpenChange={structureBatch.onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              {t("批量删除薪资结构")}
            </DialogTitle>
            <DialogDescription>
              <div className="space-y-2 mt-2">
                <p className="text-sm">
                  {t("确定要删除选中的")} <span className="font-bold text-red-600">{structureBatch.count}</span> {t("条薪资结构吗？")}
                </p>
                <div className="bg-red-50 border border-red-200 rounded-md p-3 max-h-40 overflow-y-auto">
                  <ul className="text-xs space-y-0.5">
                    {structureBatch.labels.map((label, i) => (
                      <li key={i} className="text-red-700">• {label}</li>
                    ))}
                  </ul>
                </div>
                <p className="text-xs text-red-500 mt-2">{t("⚠️ 此操作不可撤销！")}</p>
              </div>
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => structureBatch.onOpenChange(false)}
              disabled={structureBatch.deleting}
            >
              {t("取消")}
            </Button>
            <Button
              variant="destructive"
              onClick={structureBatch.onConfirm}
              disabled={structureBatch.deleting}
            >
              {structureBatch.deleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {t("删除中...")}
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  {t("删除")} {structureBatch.count} {t("条薪资结构")}
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Batch Delete Records Dialog */}
      <Dialog open={recordBatch.open} onOpenChange={recordBatch.onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              {t("批量删除薪资记录")}
            </DialogTitle>
            <DialogDescription>
              <div className="space-y-2 mt-2">
                <p className="text-sm">
                  {t("确定要删除选中的")} <span className="font-bold text-red-600">{recordBatch.count}</span> {t("条薪资记录吗？")}
                </p>
                <div className="bg-red-50 border border-red-200 rounded-md p-3 max-h-40 overflow-y-auto">
                  <ul className="text-xs space-y-0.5">
                    {recordBatch.labels.map((label, i) => (
                      <li key={i} className="text-red-700">• {label}</li>
                    ))}
                  </ul>
                </div>
                <p className="text-xs text-red-500 mt-2">{t("⚠️ 此操作不可撤销！")}</p>
              </div>
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => recordBatch.onOpenChange(false)}
              disabled={recordBatch.deleting}
            >
              {t("取消")}
            </Button>
            <Button
              variant="destructive"
              onClick={recordBatch.onConfirm}
              disabled={recordBatch.deleting}
            >
              {recordBatch.deleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {t("删除中...")}
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  {t("删除")} {recordBatch.count} {t("条薪资记录")}
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
