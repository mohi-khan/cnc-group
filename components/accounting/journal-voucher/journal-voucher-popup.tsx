'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Form } from '@/components/ui/form'
import { JournalVoucherMasterSection } from './journal-voucher-master-section'
import { JournalVoucherDetailsSection } from './journal-voucher-details-section'
import { JournalVoucherSubmit } from './journal-voucher-submit'
import {
  Employee,
  JournalEditWithDetails,
  type JournalEntryWithDetails,
  JournalEntryWithDetailsSchema,
  VoucherTypes,
} from '@/utils/type'
import { editJournalEntryWithDetails } from '@/api/vouchers-api'
import { useAtom } from 'jotai'
import { tokenAtom } from '@/utils/user'
import { toast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getEmployee } from '@/api/common-shared-api'
import { useRouter } from 'next/navigation'
import { getLocalDateString } from '@/utils/localtime'

// ─── Props ─────────────────────────────────────────────────────────────────────
// ✅ create সংক্রান্ত সব props সরানো হয়েছে (lastUsedValues, showLastUsedBanner, onClearLastUsed)
// ✅ এই popup এখন শুধুমাত্র EDIT এর জন্য ব্যবহার হবে
interface JournalVoucherPopupProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  handleSubmit?: (
    data: JournalEntryWithDetails | JournalEditWithDetails,
    resetForm: () => void
  ) => void
  isSubmitting: boolean
  initialData: JournalEntryWithDetails | JournalEditWithDetails  // ✅ edit এ required
  isEdit: true  // ✅ এই popup শুধু edit mode এ থাকবে
  onClose?: () => void
}

/** Fallback default for form reset only — edit mode এ initialData থেকে আসে */
const staticDefault = (): JournalEntryWithDetails => ({
  journalEntry: {
    date: getLocalDateString(),
    journalType: VoucherTypes.JournalVoucher,
    state: 0,
    companyId: 0,
    locationId: 0,
    currencyId: 1,
    exchangeRate: 1,
    amountTotal: 0,
    createdBy: 0,
  },
  journalDetails: [
    {
      accountId: 0,
      debit: 0,
      credit: 0,
      createdBy: 0,
      resPartnerId: null,
      costCenterId: null,
      departmentId: null,
    },
  ],
})

export function JournalVoucherPopup({
  isOpen,
  onOpenChange,
  handleSubmit,
  isSubmitting,
  initialData,
  isEdit,
  onClose,
}: JournalVoucherPopupProps) {
  const [token] = useAtom(tokenAtom)
  const router = useRouter()
  const [employees, setEmployees] = React.useState<Employee[]>([])
  const [isLoadingEmployees, setIsLoadingEmployees] = useState(true)

  const fetchEmployees = useCallback(async () => {
    setIsLoadingEmployees(true)
    if (!token) return
    try {
      const response = await getEmployee(token)
      if (response?.error?.status === 401) {
        router.push('/unauthorized-access')
        return
      } else if (response.error || !response.data) {
        toast({
          title: 'Error',
          description: response.error?.message || 'Failed to load employees',
        })
        setEmployees([])
      } else {
        setEmployees(response.data)
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to load employees' })
      setEmployees([])
    } finally {
      setIsLoadingEmployees(false)
    }
  }, [token, router])

  useEffect(() => {
    fetchEmployees()
  }, [fetchEmployees])

  // ─── Edit mode: initialData থেকে defaultValues বানাও ────────────────────────
  const defaultValues = useMemo(() => {
    return {
      ...initialData,
      journalDetails: initialData.journalDetails.map((detail) => ({
        ...detail,
        accountId: Number(detail.accountId || 0),
        resPartnerId:
          detail.resPartnerId == null ? null : Number(detail.resPartnerId),
        costCenterId:
          detail.costCenterId == null ? null : Number(detail.costCenterId),
        departmentId:
          detail.departmentId == null ? null : Number(detail.departmentId),
      })),
    }
  }, [initialData])

  const form = useForm<JournalEntryWithDetails | JournalEditWithDetails>({
    resolver: zodResolver(JournalEntryWithDetailsSchema),
    defaultValues,
  })

  const resetForm = useCallback(() => {
    form.reset(staticDefault())
  }, [form])

  // ─── Dialog খুললে form reset করো initialData দিয়ে ────────────────────────────
  useEffect(() => {
    if (isOpen) {
      form.reset(defaultValues)
    } else {
      resetForm()
    }
  }, [isOpen, defaultValues, form, resetForm])

  const addEntry = () => {
    const currentEntries = form.getValues('journalDetails')
    form.setValue('journalDetails', [
      ...currentEntries,
      {
        accountId: 0,
        debit: 0,
        credit: 0,
        createdBy: 0,
        resPartnerId: null,
        costCenterId: null,
        departmentId: null,
      },
    ])
  }

  const removeEntry = (index: number) => {
    const currentEntries = form.getValues('journalDetails')
    if (currentEntries.length > 1) {
      form.setValue(
        'journalDetails',
        currentEntries.filter((_, i) => i !== index)
      )
    }
  }

  useEffect(() => {
    const subscription = form.watch((value, { name }) => {
      if (name?.startsWith('journalDetails')) {
        const totalDebit =
          value.journalDetails?.reduce(
            (sum, detail) => sum + (detail?.debit || 0),
            0
          ) || 0
        const totalCredit =
          value.journalDetails?.reduce(
            (sum, detail) => sum + (detail?.credit || 0),
            0
          ) || 0
        form.setValue(
          'journalEntry.amountTotal',
          Math.max(totalDebit, totalCredit)
        )
      }
    })
    return () => subscription.unsubscribe()
  }, [form])

  // ─── onSubmit: শুধু EDIT logic ────────────────────────────────────────────────
  const onSubmit = async (
    data: JournalEntryWithDetails | JournalEditWithDetails
  ) => {
    const payload: JournalEditWithDetails = {
      ...(initialData as JournalEditWithDetails),
      ...data,
      journalEntry: {
        ...(initialData as JournalEditWithDetails).journalEntry,
        ...data.journalEntry,
        id: (initialData as JournalEditWithDetails).journalEntry.id,
      },
      journalDetails: (data.journalDetails || []).map((detail, idx) => {
        const baseDetail =
          (initialData as JournalEditWithDetails).journalDetails[idx] || {}
        return {
          ...baseDetail,
          ...detail,
          accountId: Number(detail.accountId || baseDetail.accountId || 0),
          resPartnerId:
            detail.resPartnerId == null ? null : Number(detail.resPartnerId),
          costCenterId:
            detail.costCenterId == null ? null : Number(detail.costCenterId),
          departmentId:
            detail.departmentId == null ? null : Number(detail.departmentId),
        }
      }),
    }

    const response = await editJournalEntryWithDetails(payload, token)

    if (response.error || !response.data) {
      toast({
        title: 'Error',
        description: response.error?.message || 'Error editing Journal',
      })
    } else {
      toast({
        title: 'Success',
        description: 'Voucher is edited successfully',
      })
      resetForm()
      onClose?.()
    }
  }

  const entries = form.watch('journalDetails') || []
  const totals = entries.reduce(
    (acc, entry) => ({
      debit: acc.debit + (entry?.debit || 0),
      credit: acc.credit + (entry?.credit || 0),
    }),
    { debit: 0, credit: 0 }
  )

  const isBalanced =
    totals.debit === totals.credit && totals.debit > 0 && totals.credit > 0

  // ✅ শুধু Edit Dialog — ADD বাটন বা create UI নেই
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange} modal>
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-6xl h-[95vh] overflow-hidden"
      >
        <DialogHeader>
          <div>
            <DialogTitle>Edit Journal Voucher</DialogTitle>
            <DialogDescription>
              Update the details for the journal voucher here. Click save when
              you are done.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="overflow-y-auto max-h-[85vh] p-4">
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-6"
            >
              <JournalVoucherMasterSection form={form} />

              <JournalVoucherDetailsSection
                form={form}
                onAddEntry={addEntry}
                onRemoveEntry={removeEntry}
                isEdit={true}
                employees={employees}
              />

              <JournalVoucherSubmit
                form={form}
                onSubmit={form.handleSubmit(onSubmit)}
                isSubmitting={isSubmitting}
                isBalanced={isBalanced}
              />
            </form>
          </Form>
        </div>
      </DialogContent>
    </Dialog>
  )
}


