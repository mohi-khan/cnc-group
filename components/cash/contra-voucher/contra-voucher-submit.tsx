import { useRef, useState } from 'react'
import { UseFormReturn } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { JournalEntryWithDetails } from '@/utils/type'
import { Loader2 } from 'lucide-react'

interface ContraVoucherSubmitProps {
  form: UseFormReturn<JournalEntryWithDetails>
  onSubmit: () => void | Promise<void>
  isSubmitting: boolean
  isBalanced: boolean
}

/** amount, bank, notes কিছুই নেই এমন row (account auto বসে, তাই ধরা হয়নি) */
const isBlankRow = (detail: any) =>
  !detail?.debit &&
  !detail?.credit &&
  !detail?.bankaccountid &&
  !detail?.notes?.trim()

export function ContraVoucherSubmit({
  form,
  onSubmit,
  isSubmitting,
}: ContraVoucherSubmitProps) {
  // ─── Double submit protection ───────────────────────────────────────────────
  const lockRef = useRef(false)
  const [submittingState, setSubmittingState] = useState<0 | 1 | null>(null)
  const isBusy = isSubmitting || submittingState !== null

  // ─── Debit / Credit total (২ decimal পর্যন্ত) ────────────────────────────────
  const details = form.watch('journalDetails') || []
  const sumOf = (side: 'debit' | 'credit') =>
    Number(
      details
        .reduce((sum: number, d: any) => sum + (Number(d?.[side]) || 0), 0)
        .toFixed(2)
    )
  const totalDebit = sumOf('debit')
  const totalCredit = sumOf('credit')

  const isBalanced = totalDebit === totalCredit && totalDebit > 0
  // amount দেওয়ার পর না মিললেই শুধু message
  const showMismatch = totalDebit !== totalCredit

  const handleSave = async (state: 0 | 1) => {
    if (lockRef.current) return
    lockRef.current = true
    setSubmittingState(state)

    try {
      // auto যোগ হওয়া খালি row submit এ যাবে না
      const current = form.getValues('journalDetails')
      const filled = current.filter((d: any) => !isBlankRow(d))
      if (filled.length !== current.length) {
        form.setValue('journalDetails', filled)
      }

      form.setValue('journalEntry.state', state)
      await onSubmit()
    } finally {
      lockRef.current = false
      setSubmittingState(null)
    }
  }

  return (
    <div className="space-y-4">
      {showMismatch && (
        <div className="flex justify-end">
          <p className="text-red-500 text-sm font-medium">
            Debit and Credit totals must be greater than 0 and equal to post/draft the voucher.
          </p>
        </div>
      )}
      <div className="flex justify-end gap-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => handleSave(0)}
          disabled={isBusy || !isBalanced}
        >
          {submittingState === 0 ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            'Save as Draft'
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => handleSave(1)}
          disabled={isBusy || !isBalanced}
        >
          {submittingState === 1 ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Posting...
            </>
          ) : (
            'Save as Post'
          )}
        </Button>
      </div>
    </div>
  )
}


