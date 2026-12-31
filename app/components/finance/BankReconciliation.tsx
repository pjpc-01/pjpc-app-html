"use client"
import { localDateKey } from '@/lib/date-utils'

import { useState } from "react"
import { useBankAccounts, useBankTransactions, type BankAccount, type BankTransaction } from "@/hooks/useBankAccounts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "sonner"
import { Plus, Upload, RefreshCw, Loader2, Trash2 } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

export default function BankReconciliation() {
  const { t } = useLanguage()
  const { accounts, loading: acctLoading, createAccount, updateAccount, deleteAccount, refetch: refetchAccounts } = useBankAccounts()
  const [selectedAccountId, setSelectedAccountId] = useState<string>("")
  const { transactions, loading: txnLoading, importTransactions, deleteTransaction, refetch: refetchTransactions } = useBankTransactions(selectedAccountId)

  const [activeSection, setActiveSection] = useState<"accounts" | "transactions" | "reconciliation">("accounts")
  const [showAddAccount, setShowAddAccount] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const [reconResult, setReconResult] = useState<any>(null)

  // Add account form
  const [newAccount, setNewAccount] = useState({ bankName: "", accountNumber: "", accountName: "", openingBalance: "", currentBalance: "" })

  // Import form
  const [importText, setImportText] = useState("")

  const handleAddAccount = async () => {
    if (!newAccount.bankName || !newAccount.accountNumber) {
      toast.error(t("请填写银行名称和账号"))
      return
    }
    try {
      await createAccount({
        bankName: newAccount.bankName,
        accountNumber: newAccount.accountNumber,
        accountName: newAccount.accountName || undefined,
        openingBalance: newAccount.openingBalance ? Number(newAccount.openingBalance) : undefined,
        currentBalance: newAccount.currentBalance ? Number(newAccount.currentBalance) : undefined,
        status: "active"
      })
      toast.success(t("银行账户已添加"))
      setShowAddAccount(false)
      setNewAccount({ bankName: "", accountNumber: "", accountName: "", openingBalance: "", currentBalance: "" })
    } catch (err: any) {
      toast.error(err.message || "添加失败")
    }
  }

  const handleImportTransactions = async () => {
    if (!selectedAccountId) {
      toast.error(t("请先选择银行账户"))
      return
    }
    if (!importText.trim()) {
      toast.error(t("请输入交易数据"))
      return
    }

    // Parse CSV-like text: date, description, amount, type
    const lines = importText.trim().split("\n").filter(l => l.trim())
    const parsed: Omit<BankTransaction, "id">[] = []

    for (const line of lines) {
      const parts = line.split(",").map(s => s.trim())
      if (parts.length < 3) continue
      const [date, description, amountStr, type] = parts
      const amount = parseFloat(amountStr)
      if (isNaN(amount)) continue
      parsed.push({
        bankAccountId: selectedAccountId,
        date,
        description,
        amount: Math.abs(amount),
        type: type?.toLowerCase() === "debit" || amount < 0 ? "debit" : "credit",
        reference: parts[4] || "",
        reconciled: false
      })
    }

    if (parsed.length === 0) {
      toast.error(t("无法解析任何交易记录，格式：日期, 描述, 金额, credit/debit"))
      return
    }

    try {
      const result = await importTransactions(parsed)
      toast.success(`成功导入 ${result.length} 笔交易`)
      setShowImport(false)
      setImportText("")
    } catch (err: any) {
      toast.error(err.message || "导入失败")
    }
  }

  const handleReconciliation = async () => {
    if (!selectedAccountId) {
      toast.error(t("请先选择银行账户"))
      return
    }
    setReconciling(true)
    setReconResult(null)
    try {
      const res = await fetch("/api/finance/reconciliation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankAccountId: selectedAccountId,
          startDate: localDateKey(new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)),
          endDate: localDateKey(),
          startingBalance: accounts.find(a => a.id === selectedAccountId)?.currentBalance || 0,
        })
      })
      const data = await res.json()
      if (data.success) {
        setReconResult(data.data)
        toast.success(`对账完成：${data.data.matched} 笔已匹配`)
        refetchTransactions()
      } else {
        toast.error(data.error || "对账失败")
      }
    } catch (err: any) {
      toast.error(err.message || "对账失败")
    }
    setReconciling(false)
  }

  const selectedAccount = accounts.find(a => a.id === selectedAccountId)

  // Summary stats
  const totalCredits = transactions.filter(t => t.type === "credit").reduce((s, t) => s + t.amount, 0)
  const totalDebits = transactions.filter(t => t.type === "debit").reduce((s, t) => s + t.amount, 0)
  const reconciledCount = transactions.filter(t => t.reconciled).length
  const unreconciledCount = transactions.filter(t => !t.reconciled).length

  const tabs: { id: "accounts" | "transactions" | "reconciliation"; label: string }[] = [
    { id: "accounts", label: t("银行账户") },
    { id: "transactions", label: t("银行流水") },
    { id: "reconciliation", label: t("对账报告") },
  ]

  const rowsSkeleton = (
    <div className="rounded-lg border p-4 space-y-3">
      {[0, 1, 2].map(i => (
        <div key={i} className="flex gap-4">
          <div className="h-4 w-20 rounded bg-gray-100 animate-pulse" />
          <div className="h-4 flex-1 rounded bg-gray-100 animate-pulse" />
          <div className="h-4 w-24 rounded bg-gray-100 animate-pulse" />
        </div>
      ))}
    </div>
  )

  return (
    <div className="space-y-4">
      {/* Section Tabs */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex overflow-hidden rounded-lg border bg-white">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id)}
              className={`px-3 py-1.5 text-sm transition-colors border-l first:border-l-0 ${
                activeSection === tab.id ? "bg-slate-900 text-white" : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {activeSection === "accounts" && (
          <Dialog open={showAddAccount} onOpenChange={setShowAddAccount}>
            <DialogTrigger asChild>
              <Button size="sm"><Plus className="h-4 w-4 mr-1" />{t("添加账户")}</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{t("添加银行账户")}</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div>
                  <Label>{t("银行名称 *")}</Label>
                  <Input value={newAccount.bankName} onChange={e => setNewAccount(p => ({...p, bankName: e.target.value}))} placeholder={t("例：CIMB Bank")} />
                </div>
                <div>
                  <Label>{t("账号 *")}</Label>
                  <Input value={newAccount.accountNumber} onChange={e => setNewAccount(p => ({...p, accountNumber: e.target.value}))} placeholder={t("例：1234-567-89")} />
                </div>
                <div>
                  <Label>{t("账户名称")}</Label>
                  <Input value={newAccount.accountName} onChange={e => setNewAccount(p => ({...p, accountName: e.target.value}))} placeholder={t("例：PJPC Enterprise")} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>{t("期初余额")}</Label>
                    <Input type="number" step="0.01" value={newAccount.openingBalance} onChange={e => setNewAccount(p => ({...p, openingBalance: e.target.value}))} />
                  </div>
                  <div>
                    <Label>{t("当前余额")}</Label>
                    <Input type="number" step="0.01" value={newAccount.currentBalance} onChange={e => setNewAccount(p => ({...p, currentBalance: e.target.value}))} />
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowAddAccount(false)}>{t('report.cancel')}</Button>
                <Button onClick={handleAddAccount}>{t('report.save')}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* === ACCOUNTS SECTION === */}
      {activeSection === "accounts" && (
        <div>
          {acctLoading ? (
            <div className="grid gap-3 md:grid-cols-2">
              {[0, 1].map(i => (
                <div key={i} className="rounded-lg border p-4 space-y-2 animate-pulse">
                  <div className="h-4 w-40 rounded bg-gray-100" />
                  <div className="h-3 w-24 rounded bg-gray-100" />
                  <div className="h-4 w-full rounded bg-gray-100" />
                </div>
              ))}
            </div>
          ) : accounts.length === 0 ? (
            <div className="rounded-lg border py-8 text-center text-sm text-gray-500">{t("暂无银行账户")}</div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {accounts.map(acct => (
                <Card key={acct.id} className={`cursor-pointer transition-colors ${selectedAccountId === acct.id ? "border-gray-900" : "border-gray-200"}`} onClick={() => setSelectedAccountId(acct.id)}>
                  <CardContent className="p-4">
                    <div className="flex justify-between items-start gap-3">
                      <div className="min-w-0">
                        <h4 className="font-semibold text-gray-900 truncate">{acct.bankName}</h4>
                        <p className="text-sm text-gray-500">{acct.accountNumber}</p>
                        {acct.accountName && <p className="text-xs text-gray-400 mt-0.5 truncate">{acct.accountName}</p>}
                      </div>
                      <span className="text-xs text-gray-500 shrink-0">{acct.status === "active" ? t("活跃") : t("停用")}</span>
                    </div>
                    <div className="mt-3 flex justify-between text-sm">
                      <span className="text-gray-500">{t("余额：")}</span>
                      <span className="font-semibold tabular-nums">RM {(acct.currentBalance || 0).toFixed(2)}</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* === TRANSACTIONS SECTION === */}
      {activeSection === "transactions" && (
        <div className="space-y-3">
          {!selectedAccountId ? (
            <div className="rounded-lg border py-8 text-center text-sm text-gray-500">{t("请在\"银行账户\"页签选择一个账户")}</div>
          ) : (
            <>
              <div className="rounded-lg border px-4 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-900 truncate">{selectedAccount?.bankName} · {selectedAccount?.accountNumber}</h3>
                  <Dialog open={showImport} onOpenChange={setShowImport}>
                    <DialogTrigger asChild>
                      <Button size="sm" variant="outline" className="shrink-0"><Upload className="h-4 w-4 mr-1" />{t("导入流水")}</Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-xl">
                      <DialogHeader><DialogTitle>{t("导入银行流水")}</DialogTitle></DialogHeader>
                      <div className="space-y-3">
                        <Label>{t("粘贴交易数据（每行一个）")}</Label>
                        <p className="text-xs text-gray-500">
                          {t("格式：日期, 描述, 金额, credit/debit, 参考号")}<br />
                          {t("例：")}<br />
                          {t("2026-06-01, 学费收入-张三, 500, credit, INV-001")}<br />
                          {t("2026-06-02, 水电费, -150, debit, UTIL-001")}<br />
                          {t("2026-06-03, 文具采购, 80, debit, SUP-001")}<br />
                          {t("（正数为 credit 收入，负数为 debit 支出）")}
                        </p>
                        <textarea
                          className="w-full h-40 p-3 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-gray-400"
                          value={importText}
                          onChange={e => setImportText(e.target.value)}
                          placeholder={t("粘贴交易数据...")}
                        />
                      </div>
                      <DialogFooter>
                        <Button variant="outline" onClick={() => setShowImport(false)}>{t('report.cancel')}</Button>
                        <Button onClick={handleImportTransactions}>{t("导入")}</Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 tabular-nums">
                  <span>{t("收入")} <span className="font-medium text-gray-900">RM {totalCredits.toFixed(2)}</span></span>
                  <span>{t("支出")} <span className="font-medium text-gray-900">RM {totalDebits.toFixed(2)}</span></span>
                  <span>{t("已对账")} <span className="font-medium text-gray-900">{reconciledCount}</span></span>
                  <span className={unreconciledCount > 0 ? "text-amber-600" : ""}>{t("未对账")} <span className="font-medium">{unreconciledCount}</span></span>
                </div>
              </div>

              {txnLoading ? rowsSkeleton : transactions.length === 0 ? (
                <div className="rounded-lg border py-8 text-center text-sm text-gray-500">{t("暂无交易记录")}</div>
              ) : (
                <div className="rounded-lg border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">{t('finance.date')}</TableHead>
                        <TableHead>{t('finance.description')}</TableHead>
                        <TableHead className="whitespace-nowrap">{t("参考号")}</TableHead>
                        <TableHead className="text-right whitespace-nowrap">{t('finance.amount')}</TableHead>
                        <TableHead className="text-center whitespace-nowrap">{t('common.type')}</TableHead>
                        <TableHead className="text-center whitespace-nowrap">{t("对账状态")}</TableHead>
                        <TableHead className="text-right">{t('teacher.actions')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {transactions.map(txn => (
                        <TableRow key={txn.id}>
                          <TableCell className="text-sm whitespace-nowrap">{new Date(txn.date).toLocaleDateString("zh-CN")}</TableCell>
                          <TableCell className="text-sm max-w-[200px] truncate" title={txn.description}>{txn.description}</TableCell>
                          <TableCell className="text-xs text-gray-500 whitespace-nowrap">{txn.reference || "-"}</TableCell>
                          <TableCell className="text-sm text-right font-medium tabular-nums whitespace-nowrap">
                            {txn.type === "credit" ? "+" : "-"}RM {txn.amount.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-center text-sm text-gray-600">{txn.type === "credit" ? t("收入") : t("支出")}</TableCell>
                          <TableCell className="text-center text-sm whitespace-nowrap">
                            {txn.reconciled ? (
                              <span className="text-gray-500">{t("已对账")}</span>
                            ) : (
                              <span className="text-amber-600">{t("未对账")}</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => deleteTransaction(txn.id).then(() => toast.success(t("已删除")))}>
                              <Trash2 className="h-3 w-3 text-gray-400" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* === RECONCILIATION SECTION === */}
      {activeSection === "reconciliation" && (
        <div className="space-y-3">
          {!selectedAccountId ? (
            <div className="rounded-lg border py-8 text-center text-sm text-gray-500">{t("请在\"银行账户\"页签选择一个账户")}</div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-gray-900 truncate">{selectedAccount?.bankName} · {selectedAccount?.accountNumber}</h3>
                  <p className="text-xs text-gray-600 tabular-nums">
                    {t("总交易数")} {transactions.length} · {t("已对账")} {reconciledCount} ·{" "}
                    <span className={unreconciledCount > 0 ? "text-amber-600" : ""}>{t("未对账")} {unreconciledCount}</span>
                  </p>
                </div>
                <Button size="sm" onClick={handleReconciliation} disabled={reconciling || unreconciledCount === 0} className="shrink-0">
                  {reconciling ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" />{t("对账中...")}</> : <><RefreshCw className="h-4 w-4 mr-1" />{t("运行对账")}</>}
                </Button>
              </div>

              {/* Reconciliation Result */}
              {reconResult && (
                <div className="rounded-lg border px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-gray-900">{t("对账完成")}</span>
                    {reconResult.runId && (
                      <span className="text-xs text-gray-400 truncate">{t("对账ID:")} {reconResult.runId}</span>
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <p className="text-xs text-gray-500">{t("总交易")}</p>
                      <p className="text-lg font-semibold tabular-nums">{reconResult.total || 0}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">{t("已匹配")}</p>
                      <p className="text-lg font-semibold tabular-nums">{reconResult.matched || 0}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">{t("未匹配")}</p>
                      <p className={`text-lg font-semibold tabular-nums ${(reconResult.unmatched || 0) > 0 ? "text-amber-600" : ""}`}>{reconResult.unmatched || 0}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-500">{t("匹配率")}</p>
                      <p className="text-lg font-semibold tabular-nums">
                        {reconResult.total > 0 ? Math.round((reconResult.matched / reconResult.total) * 100) : 0}%
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Transactions List with match info */}
              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">{t('finance.date')}</TableHead>
                      <TableHead>{t('finance.description')}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t('finance.amount')}</TableHead>
                      <TableHead className="whitespace-nowrap">{t("匹配目标")}</TableHead>
                      <TableHead className="text-center whitespace-nowrap">{t("匹配类型")}</TableHead>
                      <TableHead className="text-center whitespace-nowrap">{t('teacher.status')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transactions.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-gray-400 py-8">{t("暂无交易")}</TableCell>
                      </TableRow>
                    ) : (
                      transactions.map(txn => (
                        <TableRow key={txn.id}>
                          <TableCell className="text-sm whitespace-nowrap">{new Date(txn.date).toLocaleDateString("zh-CN")}</TableCell>
                          <TableCell className="text-sm max-w-[200px] truncate" title={txn.description}>{txn.description}</TableCell>
                          <TableCell className="text-sm text-right font-medium tabular-nums whitespace-nowrap">
                            RM {txn.amount.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-xs text-gray-600 whitespace-nowrap" title={txn.matchedTo || undefined}>
                            {txn.matchedTo ? txn.matchedTo.slice(0, 12) + "..." : "-"}
                          </TableCell>
                          <TableCell className="text-center text-sm text-gray-600">{txn.matchType || "-"}</TableCell>
                          <TableCell className="text-center text-sm whitespace-nowrap">
                            {txn.reconciled ? (
                              <span className="text-gray-500">{t("已对账")}</span>
                            ) : (
                              <span className="text-amber-600">{t("未对账")}</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
