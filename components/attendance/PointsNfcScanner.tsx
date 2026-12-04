"use client"

import { useState, useCallback } from "react"
import { SmartphoneNfc, Loader2, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context";
import { isNativeApp } from "@/lib/native-app";
import { readNativeCardOnce } from "@/lib/native-nfc";

declare global {
  interface Window { NDEFReader: any }
}

export default function PointsNfcScanner() {
  const { t } = useLanguage();
  const [scanning, setScanning] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null)

  // 拿到卡号之后的公共流程（Web NFC 和原生 NFC 共用）
  const processCardId = useCallback(async (cardId: string) => {
    setScanning(true)
    try {
      
        // Build lookup IDs
        const lookupIds: string[] = [cardId]
        if (/^[0-9A-Fa-f]+$/.test(cardId) && cardId.length <= 8) {
          lookupIds.push(parseInt(cardId, 16).toString().padStart(10, "0"))
        }
        if (/^\d+$/.test(cardId) && cardId.length >= 8) {
          try { lookupIds.push(BigInt(cardId).toString(16).toUpperCase()) } catch {}
        }

        // Try to find the card
        let tapData: any = { found: false }
        for (const id of lookupIds) {
          try {
            const tapRes = await fetch("/api/nfc/tap", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ card_uid: id }),
            })
            tapData = await tapRes.json()
            if (tapData.found) break
          } catch {}
        }

        if (!tapData.found) {
          setStatus({ ok: false, msg: tapData.error || "未注册的卡片" })
          setScanning(false)
          return
        }

        const person = tapData.person
        if (tapData.person_type === "student") {
          setStatus({ ok: true, msg: `🎯 ${person.name}` })
          window.dispatchEvent(new CustomEvent("pjpc:student-scanned", {
            detail: { studentId: person.id, studentName: person.name }
          }))
        } else {
          setStatus({ ok: false, msg: "请刷学生卡" })
        }
        setScanning(false)
    } catch (err: any) {
      setStatus({ ok: false, msg: err.message })
    } finally {
      setScanning(false)
    }
  }, [])

  const handleNfcTap = useCallback(async () => {
    setStatus(null)

    // 装在手机里的 App：用原生 Reader Mode 读 UID（WebView 里没有 Web NFC）
    if (isNativeApp()) {
      setScanning(true)
      setStatus({ ok: true, msg: "请将卡片贴近手机背面..." })
      try {
        const uid = await readNativeCardOnce()
        if (!uid) {
          setStatus({ ok: false, msg: "没读到卡，请再贴近一次" })
          setScanning(false)
          return
        }
        await processCardId(uid)
      } catch (e: any) {
        setStatus({ ok: false, msg: e?.message || "NFC 读取失败" })
        setScanning(false)
      }
      return
    }

    if (typeof window === "undefined" || !("NDEFReader" in window)) {
      setStatus({ ok: false, msg: "此设备不支持 NFC（仅 Android Chrome）" })
      return
    }

    setScanning(true)
    setStatus({ ok: true, msg: "请将卡片贴近手机背面..." })

    try {
      const ndef = new window.NDEFReader()
      await ndef.scan()

      ndef.onreading = async (event: any) => {

        try {
          let cardId: string | null = null

          // Try serialNumber first
          if (event.serialNumber) {
            cardId = String(event.serialNumber).replace(/[^0-9A-Fa-f]/g, "")
          }

          // Try NDEF text records
          if (!cardId && event.message?.records) {
            for (const record of event.message.records) {
              try {
                if (record.recordType === "text") {
                  const decoder = new TextDecoder(record.encoding || "utf-8")
                  const text = decoder.decode(record.data).trim()
                  if (text && /^[0-9A-Fa-f :\-]+$/.test(text)) {
                    cardId = text.replace(/[^0-9A-Fa-f]/g, "")
                    break
                  }
                }
              } catch {}
            }
          }

          if (!cardId) {
            setStatus({ ok: false, msg: "无法读取卡号" })
            setScanning(false)
            return
          }

          await processCardId(cardId)

        } catch (err: any) {
          setStatus({ ok: false, msg: err.message })
          setScanning(false)
        }
      }

      ndef.onreadingerror = () => {
        setStatus({ ok: false, msg: "读取失败，请重试" })
        setScanning(false)
      }
    } catch (err: any) {
      if (err.name === "NotAllowedError") {
        setStatus({ ok: false, msg: "NFC 权限未授予" })
      } else if (err.name === "NotSupportedError") {
        setStatus({ ok: false, msg: "设备不支持 NFC" })
      } else {
        setStatus({ ok: false, msg: err.message })
      }
      setScanning(false)
    }
  }, [])

  return (
    <div className="text-center py-4">
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-blue-100 mb-3">
        <SmartphoneNfc className="h-8 w-8 text-blue-500" />
      </div>
      <h3 className="text-base font-bold text-gray-700 mb-1">{t("手机 NFC 积分")}</h3>
      <p className="text-sm text-gray-400 mb-4">{t("将学生 NFC 卡贴近手机背面")}</p>

      {status && (
        <div className={`mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs ${
          status.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
        }`}>
          {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
           : status.ok ? <CheckCircle className="h-3.5 w-3.5" />
           : <XCircle className="h-3.5 w-3.5" />}
          {status.msg}
        </div>
      )}

      <div>
        <Button onClick={handleNfcTap} disabled={scanning} size="sm" className="bg-blue-600 hover:bg-blue-700">
          <SmartphoneNfc className="h-4 w-4 mr-1" />
          {scanning ? "扫描中..." : "刷学生卡"}
        </Button>
      </div>
    </div>
  )
}
