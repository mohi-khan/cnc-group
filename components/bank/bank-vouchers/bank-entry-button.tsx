'use client'

import * as React from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useAtom } from 'jotai'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'
import {
  type JournalEntryWithDetails,
  JournalEntryWithDetailsSchema,
  VoucherTypes,
  type FormStateType,
  type GetChequeRequisitionType,
} from '@/utils/type'
import { createJournalEntryWithDetails } from '@/api/vouchers-api'
import {
  getAllBankAccounts,
  getAllChartOfAccounts,
  getAllCostCenters,
  getAllDepartments,
  getResPartnersBySearch,
  getEmployee,
} from '@/api/common-shared-api'
import { getCompanyWiseChartOfAccounts } from '@/api/chart-of-accounts-api'
import { tokenAtom, userDataAtom } from '@/utils/user'
import { getLocalDateString } from '@/utils/localtime'
import BankVoucherMaster from './bank-voucher-master'
import BankVoucherDetails from './bank-voucher-details'
import BankVoucherSubmit from './bank-voucher-submit'

type Props = {
  requisition: GetChequeRequisitionType
  onDone?: () => void
}

// এইমাত্র যেগুলোর BE save হলো (refresh-এর আগ পর্যন্ত মনে রাখে)
const savedIds = new Set<number>()

export default function BankEntryButton({ requisition, onDone }: Props) {
  const [open, setOpen] = React.useState(false)
  const [userData] = useAtom(userDataAtom)

  // bank entry দেওয়া হয়ে গেলে button দেখাবে না
  if (requisition.hasBankEntry || savedIds.has(requisition.chequerequisitionId))
    return null

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        title="Bank Entry"
        onClick={() => setOpen(true)}
      >
        BE
      </Button>
      {open && (
        <BankEntryDialog
          requisition={requisition}
          onDone={onDone}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function BankEntryDialog({
  requisition,
  onDone,
  onClose,
}: Props & { onClose: () => void }) {
  const [userData] = useAtom(userDataAtom)
  const [token] = useAtom(tokenAtom)
  const [employees, setEmployees] = React.useState<any[]>([])
  const [companyCoa, setCompanyCoa] = React.useState<any[]>([])
  const accountApplied = React.useRef(false)
  const saving = React.useRef(false)
  const amount = Number(requisition.amount)
  // backend এই লেখা দেখেই বোঝে BE দেওয়া হয়েছে
  const requisitionTag = `Cheque Requisition #${requisition.chequerequisitionId}`

  const form = useForm<JournalEntryWithDetails>({
    resolver: zodResolver(JournalEntryWithDetailsSchema),
    defaultValues: {
      journalEntry: {
        date: getLocalDateString(),
        journalType: VoucherTypes.BankVoucher,
        companyId: requisition.companyId,
        locationId: 0,
        currencyId: 1,
        exchangeRate: 1,
        amountTotal: amount,
        payTo: requisition.vendorName || '',
        notes: `Approved from ${requisitionTag}`,
        createdBy: 0,
      },
      journalDetails: [
        {
          accountId: requisition.accountHeadId,
          costCenterId: null,
          departmentId: null,
          employeeId: null,
          debit: amount,
          credit: 0,
          analyticTags: null,
          taxId: null,
          resPartnerId: requisition.vendorId,
          bankaccountid: null,
          notes: '',
          createdBy: 0,
        },
      ],
    },
  })

  const [formState, setFormState] = React.useState<FormStateType>({
    companies: userData?.userCompanies ?? [],
    locations: userData?.userLocations ?? [],
    bankAccounts: [],
    chartOfAccounts: [],
    filteredChartOfAccounts: [],
    costCenters: [],
    partners: [],
    departments: [],
    employees: [],
    selectedBankAccount: null,
    formType: 'Debit',
    status: 'Draft',
  })

  React.useEffect(() => {
    if (!token) return
    const load = async () => {
      const [banks, coa, costCenters, partners, departments, emp, mapping] =
        await Promise.all([
          getAllBankAccounts(token),
          getAllChartOfAccounts(token),
          getAllCostCenters(token),
          getResPartnersBySearch('', token),
          getAllDepartments(token),
          getEmployee(token),
          getCompanyWiseChartOfAccounts(token),
        ])
      setFormState((prev) => ({
        ...prev,
        bankAccounts: banks.data || [],
        chartOfAccounts: coa.data || [],
        costCenters: costCenters.data || [],
        partners: partners.data || [],
        departments: departments.data || [],
      }))
      setEmployees(emp.data || [])
      setCompanyCoa(mapping.data || [])
    }
    load().catch(() =>
      toast({ title: 'Error', description: 'Failed to load data' })
    )
  }, [token])

  const companyId = form.watch('journalEntry.companyId')

  const filteredAccounts = React.useMemo(() => {
    const ids = companyCoa
      .filter((m) => m.companyId === companyId)
      .map((m) => m.chartOfAccountId)
    return formState.chartOfAccounts.filter(
      (a) => ids.includes(a.accountId) && a.isGroup === false
    )
  }, [companyCoa, companyId, formState.chartOfAccounts])

  // account list load হওয়ার পর account head আবার set
  React.useEffect(() => {
    if (accountApplied.current || !filteredAccounts.length) return
    accountApplied.current = true
    if (
      filteredAccounts.some((a) => a.accountId === requisition.accountHeadId)
    ) {
      form.setValue('journalDetails.0.accountId', requisition.accountHeadId)
    }
  }, [filteredAccounts, requisition.accountHeadId, form])

  const onSubmit = async (values: any, status: 'Draft' | 'Posted') => {
    const bank = formState.selectedBankAccount
    if (!bank) {
      toast({ title: 'Error', description: 'Please select a bank account' })
      return
    }
    // double click করলে যেন দুইবার save না হয়
    if (saving.current) return
    saving.current = true

    const createdBy = userData?.userId ?? 0
    const total = values.journalEntry.amountTotal

    // user notes বদলালেও requisition নম্বরটা থাকবে
    const notes: string = values.journalEntry.notes || ''
    const hasTag = new RegExp(`${requisitionTag}(?!\\d)`).test(notes)

    const payload: any = {
      ...values,
      journalEntry: {
        ...values.journalEntry,
        state: status === 'Draft' ? 0 : 1,
        notes: hasTag ? notes : `${requisitionTag} ${notes}`.trim(),
        journalType: 'Bank Voucher',
        currencyId: values.journalEntry.currencyId || 1,
        createdBy,
      },
      journalDetails: [
        ...values.journalDetails.map((d: any) => ({
          ...d,
          notes: d.notes || '',
          remarks: d.remarks || '',
          bankaccountid: null,
          createdBy,
        })),
        {
          accountId: bank.glCode,
          costCenterId: null,
          departmentId: null,
          debit: formState.formType === 'Debit' ? total : 0,
          credit: formState.formType === 'Credit' ? total : 0,
          analyticTags: null,
          taxId: null,
          resPartnerId: null,
          bankaccountid: bank.id,
          createdBy,
        },
      ],
    }

    try {
      const response = await createJournalEntryWithDetails(payload, token)
      if (response.error || !response.data) {
        toast({
          title: 'Error',
          description: response.error?.message || 'Error creating Journal',
        })
        return
      }
      toast({
        title: 'Success',
        description: 'Voucher is created successfully',
      })
      savedIds.add(requisition.chequerequisitionId)
      onClose() // dialog বন্ধ হলেই button চলে যাবে
      // toast দেখা যাওয়ার পর page নিজে থেকে refresh হবে
      setTimeout(() => window.location.reload(), 1000)
    } finally {
      saving.current = false
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-6xl h-[95vh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>Bank Voucher</DialogTitle>
          <DialogDescription>Enter the bank entry details.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((v) => onSubmit(v, formState.status))}
            className="space-y-8"
          >
            <BankVoucherMaster
              form={form}
              formState={formState}
              requisition={undefined}
              setFormState={setFormState}
              isEdit={false}
            />
            <BankVoucherDetails
              form={form}
              formState={{
                ...formState,
                filteredChartOfAccounts: filteredAccounts,
              }}
              requisition={undefined}
              partners={formState.partners}
              employees={employees}
            />
            <BankVoucherSubmit form={form} onSubmit={onSubmit} />
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}



