"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import type { JournalEntryWithDetailsSchema } from "@/utils/type"
import { Loader2 } from "lucide-react"
import type { UseFormReturn } from "react-hook-form"
import type { z } from "zod"

interface BankVoucherSubmitProps {
  form: UseFormReturn<any>
  onSubmit: (values: z.infer<typeof JournalEntryWithDetailsSchema>, status: "Draft" | "Posted") => Promise<void>
  disabled?: boolean
}

/** যে row তে user কিছুই দেয়নি */
const isBlankRow = (detail: any) =>
  !detail?.accountId &&
  !detail?.costCenterId &&
  !detail?.departmentId &&
  !detail?.employeeId &&
  !detail?.resPartnerId &&
  !detail?.notes?.trim() &&
  !detail?.remarks?.trim() &&
  !detail?.debit &&
  !detail?.credit

export default function BankVoucherSubmit({
  form,
  onSubmit,
  disabled = false,
}: BankVoucherSubmitProps) {
  // ─── Double submit protection ───────────────────────────────────────────────
  const lockRef = useRef(false)
  const [submittingStatus, setSubmittingStatus] = useState<"Draft" | "Posted" | null>(null)
  const isSubmitting = submittingStatus !== null

  const handleSubmit = async (status: "Draft" | "Posted") => {
    if (lockRef.current) return

    // Call the validation function attached by BankVoucherDetails
    const validateBankVoucherDetails = (form as any).validateBankVoucherDetails

    if (validateBankVoucherDetails && !validateBankVoucherDetails()) {
      // Validation failed - don't proceed
      return
    }

    lockRef.current = true
    setSubmittingStatus(status)

    try {
      const values = form.getValues()
      // auto যোগ হওয়া খালি row submit এ যাবে না
      const filled = values.journalDetails.filter((d: any) => !isBlankRow(d))

      await onSubmit(
        {
          ...values,
          journalDetails: filled.length ? filled : values.journalDetails,
        } as z.infer<typeof JournalEntryWithDetailsSchema>,
        status
      )
    } finally {
      // page টা 100ms পরে form reset করে, তাই একটু পরে button চালু হবে
      setTimeout(() => {
        lockRef.current = false
        setSubmittingStatus(null)
      }, 200)
    }
  }

  return (
    <div className="flex justify-end space-x-2">
      <Button
        type="button"
        variant="outline"
        disabled={disabled || isSubmitting}
        onClick={() => handleSubmit("Draft")}
      >
        {submittingStatus === "Draft" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {submittingStatus === "Draft" ? "Saving..." : "Save as Draft"}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || isSubmitting}
        onClick={() => handleSubmit("Posted")}
      >
        {submittingStatus === "Posted" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {submittingStatus === "Posted" ? "Posting..." : "Save as Post"}
      </Button>
    </div>
  )
}


