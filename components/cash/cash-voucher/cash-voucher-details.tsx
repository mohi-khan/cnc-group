'use client'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import {
  FormField,
  FormItem,
  FormControl,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { CustomCombobox } from '@/utils/custom-combobox'
import type {
  AccountsHead,
  CostCenter,
  Employee,
  GetDepartment,
  ResPartner,
} from '@/utils/type'
import type { UseFormReturn } from 'react-hook-form'
import {
  type ComboboxItem,
  CustomComboboxWithApi,
} from '@/utils/custom-combobox-with-api'
import { useAtom } from 'jotai'
import { tokenAtom } from '@/utils/user'
import { getPartnerById, getResPartnersBySearch } from '@/api/common-shared-api'
import { getAccountClosingBalance } from '@/api/chart-of-accounts-api'
import { useEffect, useCallback, useState, useRef } from 'react'
import { useFieldArray } from 'react-hook-form'
import { Loader2, X } from 'lucide-react'
import { formatIndianNumber } from '@/utils/Formatindiannumber'

interface CashVoucherDetailsProps {
  form: UseFormReturn<any>
  filteredChartOfAccounts: AccountsHead[]
  costCenters: CostCenter[]
  departments: GetDepartment[]
  employees: Employee[]
  partners: ResPartner[]
  onSubmit: (values: any, status: 'Draft' | 'Posted') => void | Promise<void>
  onVoucherTypeChange?: (voucherType: string) => void
  isEdit?: boolean
}

/** যে row তে user কিছুই দেয়নি (type বাদে) */
const isBlankRow = (detail: any) =>
  !detail?.accountId &&
  !detail?.costCenterId &&
  !detail?.departmentId &&
  !detail?.employeeId &&
  !detail?.resPartnerId &&
  !detail?.notes?.trim() &&
  !detail?.debit &&
  !detail?.credit

export default function CashVoucherDetails({
  form,
  filteredChartOfAccounts,
  costCenters,
  departments,
  employees,
  partners,
  onSubmit,
  onVoucherTypeChange,
  isEdit = false,
}: CashVoucherDetailsProps) {
  const [token] = useAtom(tokenAtom)
  const [partnerValue, setPartnerValue] = useState<{
    id: number | string
    name: string
  } | null>(null)

  const [accountBalances, setAccountBalances] = useState<
    Record<number, number>
  >({})

  // ─── Double submit protection ───────────────────────────────────────────────
  // ref: সাথে সাথে lock হয় (re-render এর অপেক্ষা করে না)
  // state: button disable + loading দেখানোর জন্য
  const submitLockRef = useRef(false)
  const [submittingStatus, setSubmittingStatus] = useState<
    'Draft' | 'Posted' | null
  >(null)
  const isSubmitting = submittingStatus !== null

  const { watch } = form

  const { fields, remove, append } = useFieldArray({
    control: form.control,
    name: 'journalDetails',
  })

  const watchedDetails = watch('journalDetails')

  const totalPayment =
    watchedDetails?.reduce((sum: number, detail: any) => {
      return detail?.type === 'Payment'
        ? sum + (Number(detail.debit) || 0)
        : sum
    }, 0) || 0

  const totalReceipt =
    watchedDetails?.reduce((sum: number, detail: any) => {
      return detail?.type === 'Receipt'
        ? sum + (Number(detail.credit) || 0)
        : sum
    }, 0) || 0

  const searchPartners = async (query: string): Promise<ComboboxItem[]> => {
    try {
      const response = await getResPartnersBySearch(query, token)
      if (response.error || !response.data) return []
      return response.data.map((partner) => ({
        id: partner.id.toString(),
        name: partner.name || 'Unnamed Partner',
      }))
    } catch {
      return []
    }
  }

  const selectedCompanyId = form.watch('journalEntry.companyId')
  const isCompanySelected = !!selectedCompanyId

  const fetchClosingBalance = async (accountId: number, index: number) => {
    if (!accountId || !selectedCompanyId) return
    try {
      const response = await getAccountClosingBalance(
        accountId,
        selectedCompanyId,
        token
      )
      if (response?.data?.balance !== undefined) {
        setAccountBalances((prev: Record<number, number>) => ({
          ...prev,
          [index]: response.data!.balance,
        }))
      }
    } catch (err) {
      console.error('[fetchClosingBalance] API call threw an error:', err)
    }
  }

  const watchedPartnerId = watch('journalDetails.0.resPartnerId')

  useEffect(() => {
    const loadPartner = async () => {
      if (!watchedPartnerId) {
        setPartnerValue(null)
        return
      }
      const local = partners.find((p) => p.id === Number(watchedPartnerId))
      if (local) {
        setPartnerValue(local)
        return
      }
      const partner = await getPartnerById(Number(watchedPartnerId), token)
      if (partner?.data) {
        setPartnerValue({ id: partner.data.id, name: partner.data.name || '' })
      }
    }
    loadPartner()
  }, [watchedPartnerId, partners, token])

  const determineVoucherType = useCallback((): string => {
    const currentDetails = form.getValues('journalDetails') || []
    const types = currentDetails
      .map((detail: any) => detail.type)
      .filter(Boolean)
    if (types.length === 0) return 'Unknown'
    const hasPayment = types.includes('Payment')
    const hasReceipt = types.includes('Receipt')
    if (hasPayment && !hasReceipt) return 'Payment'
    if (hasReceipt && !hasPayment) return 'Receipt'
    return 'Unknown'
  }, [form])

  useEffect(() => {
    const subscription = form.watch((value, { name }) => {
      if (name && name.includes('journalDetails') && name.includes('type')) {
        const voucherType = determineVoucherType()
        onVoucherTypeChange?.(voucherType)
      }
    })
    return () => subscription.unsubscribe()
  }, [form, onVoucherTypeChange, determineVoucherType])

  // ─── Auto add row ───────────────────────────────────────────────────────────
  // শেষ row তে amount লিখলে নিচে নতুন একটা row যোগ হবে
  const addRowIfNeeded = (index: number, amount: number) => {
    if (isEdit || amount <= 0) return
    const rowCount = form.getValues('journalDetails')?.length || 0
    if (index !== rowCount - 1) return

    append(
      {
        type: form.getValues(`journalDetails.${index}.type`) || 'Payment',
        accountId: null,
        costCenterId: null,
        departmentId: null,
        employeeId: null,
        resPartnerId: null,
        notes: '',
        debit: 0,
        credit: 0,
      },
      { shouldFocus: false } // cursor amount field এই থাকবে
    )
  }

  // ─── Remove row (balance গুলোও সঠিক row তে সরাতে হবে) ───────────────────────
  const removeRow = (index: number) => {
    remove(index)
    setAccountBalances((prev) => {
      const updated: Record<number, number> = {}
      Object.entries(prev).forEach(([key, balance]) => {
        const i = Number(key)
        if (i < index) updated[i] = balance
        if (i > index) updated[i - 1] = balance
      })
      return updated
    })
  }

  // ─── Save ───────────────────────────────────────────────────────────────────
  const handleSave = async (status: 'Draft' | 'Posted') => {
    if (submitLockRef.current) return
    submitLockRef.current = true
    setSubmittingStatus(status)

    try {
      const values = form.getValues()
      // auto add হওয়া খালি row গুলো submit এ যাবে না
      const filledDetails = isEdit
        ? values.journalDetails
        : values.journalDetails.filter((d: any) => !isBlankRow(d))

      await onSubmit(
        {
          ...values,
          // সব row খালি হলে আগের মতোই validation message দেখাবে
          journalDetails: filledDetails.length
            ? filledDetails
            : values.journalDetails,
        },
        status
      )
    } finally {
      submitLockRef.current = false
      setSubmittingStatus(null)
    }
  }

  const typeOptions = [
    { id: 'Payment', name: 'Payment' },
    { id: 'Receipt', name: 'Receipt' },
  ]

  return (
    <div className="mb-6">
      {!isCompanySelected && (
        <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-md text-yellow-800">
          ⚠️ Please select a company first to see available Transaction.
        </div>
      )}

      <Table className="border shadow-md">
        <TableHeader className="bg-slate-200 shadow-md">
          <TableRow>
            <TableHead>Type</TableHead>
            <TableHead>Account Name</TableHead>
            <TableHead>Cost Center</TableHead>
            <TableHead>Unit</TableHead>
            <TableHead>Employee</TableHead>
            <TableHead>Partner Name</TableHead>
            <TableHead>Remarks</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Action</TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {fields.map((field, index) => {
            const currentType =
              form.watch(`journalDetails.${index}.type`) || 'Payment'
            const selectedAccountId = form.watch(
              `journalDetails.${index}.accountId`
            )
            const selectedAccount = filteredChartOfAccounts.find(
              (account) => account.accountId === selectedAccountId
            )
            const isPartnerFieldEnabled =
              selectedAccount?.withholdingTax === true
            const hasBalance =
              !!selectedAccountId && accountBalances[index] !== undefined
            // create mode: ২য় row থেকে cross button, edit mode: আগের মতো
            const canRemove = fields.length > 1 && (isEdit || index > 0)

            return (
              <TableRow key={field.id} className="align-top">
                {/* Type */}
                <TableCell>
                  <div className="flex flex-col">
                    <FormField
                      control={form.control}
                      name={`journalDetails.${index}.type`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <CustomCombobox
                              items={typeOptions}
                              value={
                                field.value
                                  ? { id: field.value, name: field.value }
                                  : null
                              }
                              onChange={(value) => {
                                const newType = value ? value.id : null
                                field.onChange(newType)
                                if (newType === 'Payment') {
                                  form.setValue(
                                    `journalDetails.${index}.credit`,
                                    0
                                  )
                                } else if (newType === 'Receipt') {
                                  form.setValue(
                                    `journalDetails.${index}.debit`,
                                    0
                                  )
                                }
                              }}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    {/* Spacer — same height as balance row */}
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>

                {/* Account Name — balance shown below */}
                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.accountId`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <div className="flex flex-col">
                            <CustomCombobox
                              items={filteredChartOfAccounts
                                .filter((account) => account.isActive)
                                .map((account) => ({
                                  id: account.accountId.toString(),
                                  name: account.name || 'Unnamed Account',
                                }))}
                              value={
                                field.value
                                  ? {
                                      id: field.value.toString(),
                                      name:
                                        filteredChartOfAccounts.find(
                                          (a) => a.accountId === field.value
                                        )?.name || '',
                                    }
                                  : null
                              }
                              onChange={(value) => {
                                const newAccountId = value
                                  ? Number.parseInt(value.id, 10)
                                  : null
                                field.onChange(newAccountId)

                                if (newAccountId) {
                                  fetchClosingBalance(newAccountId, index)
                                } else {
                                  setAccountBalances(
                                    (prev: Record<number, number>) => {
                                      const updated = { ...prev }
                                      delete updated[index]
                                      return updated
                                    }
                                  )
                                }

                                if (newAccountId) {
                                  const newAccount =
                                    filteredChartOfAccounts.find(
                                      (a) => a.accountId === newAccountId
                                    )
                                  if (!newAccount?.withholdingTax) {
                                    form.setValue(
                                      `journalDetails.${index}.resPartnerId`,
                                      null
                                    )
                                  }
                                } else {
                                  form.setValue(
                                    `journalDetails.${index}.resPartnerId`,
                                    null
                                  )
                                }
                              }}
                              placeholder={
                                !isCompanySelected
                                  ? 'Select company first'
                                  : filteredChartOfAccounts.length === 0
                                    ? 'No accounts for this company'
                                    : 'Select an account'
                              }
                              disabled={
                                !isCompanySelected ||
                                filteredChartOfAccounts.length === 0
                              }
                            />

                            {/* Balance row — always reserves space */}
                            <div className="min-h-[18px] px-1 mt-0.5">
                              {hasBalance && (
                                <p className="flex items-center gap-1">
                                  <span className="text-[10px] text-black font-bold">
                                    Balance:
                                  </span>
                                  <span
                                    className={`text-[11px] font-semibold tabular-nums ${
                                      accountBalances[index] > 0
                                        ? 'text-emerald-600'
                                        : accountBalances[index] < 0
                                          ? 'text-red-500'
                                          : 'text-slate-400'
                                    }`}
                                  >
                                    {formatIndianNumber(
                                      accountBalances[index] || 0
                                    )}
                                  </span>
                                </p>
                              )}
                            </div>
                          </div>
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </TableCell>

                {/* Cost Center */}
                <TableCell>
                  <div className="flex flex-col">
                    <FormField
                      control={form.control}
                      name={`journalDetails.${index}.costCenterId`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <CustomCombobox
                              items={costCenters
                                .filter((center) => center.isActive)
                                .map((center) => ({
                                  id: center.costCenterId.toString(),
                                  name:
                                    center.costCenterName ||
                                    'Unnamed Cost Center',
                                }))}
                              value={
                                field.value
                                  ? {
                                      id: field.value.toString(),
                                      name:
                                        costCenters.find(
                                          (c) => c.costCenterId === field.value
                                        )?.costCenterName || '',
                                    }
                                  : null
                              }
                              onChange={(value) =>
                                field.onChange(
                                  value ? Number.parseInt(value.id, 10) : null
                                )
                              }
                              placeholder="Select a cost center"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>

                {/* Unit / Department */}
                <TableCell>
                  <div className="flex flex-col">
                    <FormField
                      control={form.control}
                      name={`journalDetails.${index}.departmentId`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <CustomCombobox
                              items={departments
                                .filter(
                                  (department) =>
                                    department.isActive &&
                                    department.companyCode === selectedCompanyId
                                )
                                .map((department) => ({
                                  id: department.departmentID.toString(),
                                  name:
                                    department.departmentName ||
                                    'Unnamed Department',
                                }))}
                              value={
                                field.value
                                  ? {
                                      id: field.value.toString(),
                                      name:
                                        departments.find(
                                          (d) => d.departmentID === field.value
                                        )?.departmentName || '',
                                    }
                                  : null
                              }
                              onChange={(value) =>
                                field.onChange(
                                  value ? Number.parseInt(value.id, 10) : null
                                )
                              }
                              placeholder={
                                !isCompanySelected
                                  ? 'Select company first'
                                  : departments.filter(
                                        (d) =>
                                          d.companyCode === selectedCompanyId
                                      ).length === 0
                                    ? 'No departments for this company'
                                    : 'Select a department'
                              }
                              disabled={
                                !isCompanySelected ||
                                departments.filter(
                                  (d) => d.companyCode === selectedCompanyId
                                ).length === 0
                              }
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>

                {/* Employee */}
                <TableCell>
                  <div className="flex flex-col">
                    <FormField
                      control={form.control}
                      name={`journalDetails.${index}.employeeId`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <CustomCombobox
                              items={employees.map((employee) => ({
                                id: employee.id.toString(),
                                name: `${employee.employeeName} (${employee.employeeId}) (${employee.employeeType}) `,
                              }))}
                              value={
                                field.value
                                  ? {
                                      id: field.value.toString(),
                                      name:
                                        employees.find(
                                          (e) => e.id === field.value
                                        )?.employeeName || '',
                                    }
                                  : null
                              }
                              onChange={(value) =>
                                field.onChange(
                                  value ? Number.parseInt(value.id, 10) : null
                                )
                              }
                              placeholder="Select an employee"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>

                {/* Partner */}
                <TableCell>
                  <div className="flex flex-col">
                    <FormField
                      control={form.control}
                      name={`journalDetails.${index}.resPartnerId`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <div
                              className={`${!isPartnerFieldEnabled ? 'cursor-not-allowed' : ''}`}
                            >
                              <CustomComboboxWithApi
                                items={partners.map((partner) => ({
                                  id: partner.id.toString(),
                                  name: partner.name || '',
                                }))}
                                value={
                                  field.value
                                    ? (partners.find(
                                        (p) => p.id === Number(field.value)
                                      ) ?? {
                                        id: field.value,
                                        name: partnerValue?.name || '',
                                      })
                                    : null
                                }
                                onChange={(item) =>
                                  field.onChange(
                                    item ? Number.parseInt(item.id) : null
                                  )
                                }
                                placeholder="Select partner"
                                searchFunction={searchPartners}
                                fetchByIdFunction={async (id) => {
                                  const numericId: number =
                                    typeof id === 'string' && /^\d+$/.test(id)
                                      ? parseInt(id, 10)
                                      : (id as number)
                                  const partner = await getPartnerById(
                                    numericId,
                                    token
                                  )
                                  return partner?.data
                                    ? {
                                        id: partner.data.id.toString(),
                                        name: partner.data.name ?? '',
                                      }
                                    : null
                                }}
                              />
                            </div>
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>

                {/* Remarks */}
                <TableCell>
                  <div className="flex flex-col">
                    <FormField
                      control={form.control}
                      name={`journalDetails.${index}.notes`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder="Enter remarks"
                              onChange={(e) => field.onChange(e.target.value)}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>

                {/* Amount */}
                <TableCell>
                  <div className="flex flex-col">
                    <FormField
                      control={form.control}
                      name={`journalDetails.${index}.${currentType === 'Payment' ? 'debit' : 'credit'}`}
                      render={({ field }) => (
                        <FormItem>
                          <FormControl>
                            <Input
                              type="number"
                              min={0}
                              placeholder={`Enter ${currentType === 'Payment' ? 'payment' : 'receipt'} amount`}
                              {...field}
                              value={field.value === 0 ? '' : field.value}
                              onChange={(e) => {
                                const amount =
                                  Number.parseFloat(e.target.value) || 0
                                field.onChange(amount)
                                addRowIfNeeded(index, amount)
                              }}
                              onWheel={(e) =>
                                (e.target as HTMLInputElement).blur()
                              }
                              onKeyDown={(e) => {
                                if (
                                  e.key === 'ArrowUp' ||
                                  e.key === 'ArrowDown'
                                ) {
                                  e.preventDefault()
                                }
                              }}
                              className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>

                {/* Action */}
                <TableCell>
                  <div className="flex flex-col">
                    {canRemove && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-red-500"
                        aria-label="Remove row"
                        disabled={isSubmitting}
                        onClick={() => removeRow(index)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                    <div className="min-h-[18px] mt-0.5" />
                  </div>
                </TableCell>
              </TableRow>
            )
          })}

          {/* Total row */}
          <TableRow className="bg-slate-100 font-semibold border-t-2 border-slate-300">
            <TableCell
              colSpan={7}
              className="text-right text-sm text-slate-600"
            >
              Total
            </TableCell>
            <TableCell>
              <div className="flex flex-col gap-1">
                {totalPayment > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">Payment:</span>
                    <span className="text-sm font-semibold text-red-600">
                      {totalPayment.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                )}
                {totalReceipt > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">Receipt:</span>
                    <span className="text-sm font-semibold text-green-600">
                      {totalReceipt.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                )}
                {totalPayment === 0 && totalReceipt === 0 && (
                  <span className="text-xs text-slate-400">0.00</span>
                )}
              </div>
            </TableCell>
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>

      {/* Master notes — Save button গুলোর ঠিক উপরে */}
      <div className="mt-4">
        <FormField
          control={form.control}
          name="journalEntry.notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes</FormLabel>
              <FormControl>
                <Textarea {...field} value={field.value ?? ''} rows={3} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <div className="flex justify-end space-x-2 mt-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => handleSave('Draft')}
          disabled={!isCompanySelected || isSubmitting}
        >
          {submittingStatus === 'Draft' && (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          )}
          {submittingStatus === 'Draft' ? 'Saving...' : 'Save as Draft'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => handleSave('Posted')}
          disabled={!isCompanySelected || isSubmitting}
        >
          {submittingStatus === 'Posted' && (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          )}
          {submittingStatus === 'Posted' ? 'Posting...' : 'Save as Post'}
        </Button>
      </div>
    </div>
  )
}



// 'use client'

// import {
//   Table,
//   TableBody,
//   TableCell,
//   TableHead,
//   TableHeader,
//   TableRow,
// } from '@/components/ui/table'
// import { Button } from '@/components/ui/button'
// import { FormField, FormItem, FormControl } from '@/components/ui/form'
// import { Input } from '@/components/ui/input'
// import { CustomCombobox } from '@/utils/custom-combobox'
// import type {
//   AccountsHead,
//   CostCenter,
//   Employee,
//   GetDepartment,
//   ResPartner,
// } from '@/utils/type'
// import type { UseFormReturn } from 'react-hook-form'
// import {
//   type ComboboxItem,
//   CustomComboboxWithApi,
// } from '@/utils/custom-combobox-with-api'
// import { useAtom } from 'jotai'
// import { tokenAtom } from '@/utils/user'
// import { getPartnerById, getResPartnersBySearch } from '@/api/common-shared-api'
// import { getAccountClosingBalance } from '@/api/chart-of-accounts-api'
// import { useEffect, useCallback, useState } from 'react'
// import { useFieldArray } from 'react-hook-form'
// import { Trash } from 'lucide-react'
// import { formatIndianNumber } from '@/utils/Formatindiannumber'

// interface CashVoucherDetailsProps {
//   form: UseFormReturn<any>
//   filteredChartOfAccounts: AccountsHead[]
//   costCenters: CostCenter[]
//   departments: GetDepartment[]
//   employees: Employee[]
//   partners: ResPartner[]
//   onSubmit: (values: any, status: 'Draft' | 'Posted') => void
//   onVoucherTypeChange?: (voucherType: string) => void
//   isEdit?: boolean
// }

// export default function CashVoucherDetails({
//   form,
//   filteredChartOfAccounts,
//   costCenters,
//   departments,
//   employees,
//   partners,
//   onSubmit,
//   onVoucherTypeChange,
//   isEdit = false,
// }: CashVoucherDetailsProps) {
//   const [token] = useAtom(tokenAtom)
//   const [partnerValue, setPartnerValue] = useState<{
//     id: number | string
//     name: string
//   } | null>(null)

//   const [accountBalances, setAccountBalances] = useState<
//     Record<number, number>
//   >({})

//   const { watch } = form

//   const { fields, remove, append } = useFieldArray({
//     control: form.control,
//     name: 'journalDetails',
//   })

//   const watchedDetails = watch('journalDetails')

//   const totalPayment =
//     watchedDetails?.reduce((sum: number, detail: any) => {
//       return detail?.type === 'Payment'
//         ? sum + (Number(detail.debit) || 0)
//         : sum
//     }, 0) || 0

//   const totalReceipt =
//     watchedDetails?.reduce((sum: number, detail: any) => {
//       return detail?.type === 'Receipt'
//         ? sum + (Number(detail.credit) || 0)
//         : sum
//     }, 0) || 0

//   const searchPartners = async (query: string): Promise<ComboboxItem[]> => {
//     try {
//       const response = await getResPartnersBySearch(query, token)
//       if (response.error || !response.data) return []
//       return response.data.map((partner) => ({
//         id: partner.id.toString(),
//         name: partner.name || 'Unnamed Partner',
//       }))
//     } catch {
//       return []
//     }
//   }

//   const selectedCompanyId = form.watch('journalEntry.companyId')
//   const isCompanySelected = !!selectedCompanyId

//   const fetchClosingBalance = async (accountId: number, index: number) => {
//     if (!accountId || !selectedCompanyId) return
//     try {
//       const response = await getAccountClosingBalance(
//         accountId,
//         selectedCompanyId,
//         token
//       )
//       if (response?.data?.balance !== undefined) {
//         setAccountBalances((prev: Record<number, number>) => ({
//           ...prev,
//           [index]: response.data!.balance,
//         }))
//       }
//       console.log('balance: ', accountBalances[index])
//     } catch (err) {
//       console.error('[fetchClosingBalance] API call threw an error:', err)
//     }
//   }

//   const watchedPartnerId = watch('journalDetails.0.resPartnerId')

//   useEffect(() => {
//     const loadPartner = async () => {
//       if (!watchedPartnerId) {
//         setPartnerValue(null)
//         return
//       }
//       const local = partners.find((p) => p.id === Number(watchedPartnerId))
//       if (local) {
//         setPartnerValue(local)
//         return
//       }
//       const partner = await getPartnerById(Number(watchedPartnerId), token)
//       if (partner?.data) {
//         setPartnerValue({ id: partner.data.id, name: partner.data.name || '' })
//       }
//     }
//     loadPartner()
//   }, [watchedPartnerId, partners, token])

//   const determineVoucherType = useCallback((): string => {
//     const currentDetails = form.getValues('journalDetails') || []
//     const types = currentDetails
//       .map((detail: any) => detail.type)
//       .filter(Boolean)
//     if (types.length === 0) return 'Unknown'
//     const hasPayment = types.includes('Payment')
//     const hasReceipt = types.includes('Receipt')
//     if (hasPayment && !hasReceipt) return 'Payment'
//     if (hasReceipt && !hasPayment) return 'Receipt'
//     return 'Unknown'
//   }, [form])

//   useEffect(() => {
//     const subscription = form.watch((value, { name }) => {
//       if (name && name.includes('journalDetails') && name.includes('type')) {
//         const voucherType = determineVoucherType()
//         onVoucherTypeChange?.(voucherType)
//       }
//     })
//     return () => subscription.unsubscribe()
//   }, [form, onVoucherTypeChange, determineVoucherType])

//   const typeOptions = [
//     { id: 'Payment', name: 'Payment' },
//     { id: 'Receipt', name: 'Receipt' },
//   ]

//   return (
//     <div className="mb-6">
//       {!isCompanySelected && (
//         <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-md text-yellow-800">
//           ⚠️ Please select a company first to see available Transaction.
//         </div>
//       )}

//       <Table className="border shadow-md">
//         <TableHeader className="bg-slate-200 shadow-md">
//           <TableRow>
//             <TableHead>Type</TableHead>
//             <TableHead>Account Name</TableHead>
//             <TableHead>Cost Center</TableHead>
//             <TableHead>Unit</TableHead>
//             <TableHead>Employee</TableHead>
//             <TableHead>Partner Name</TableHead>
//             <TableHead>Remarks</TableHead>
//             <TableHead>Amount</TableHead>
//             <TableHead>Action</TableHead>
//           </TableRow>
//         </TableHeader>

//         <TableBody>
//           {fields.map((field, index) => {
//             const currentType =
//               form.watch(`journalDetails.${index}.type`) || 'Payment'
//             const selectedAccountId = form.watch(
//               `journalDetails.${index}.accountId`
//             )
//             const selectedAccount = filteredChartOfAccounts.find(
//               (account) => account.accountId === selectedAccountId
//             )
//             const isPartnerFieldEnabled =
//               selectedAccount?.withholdingTax === true
//             const hasBalance = accountBalances[index] !== undefined

//             return (
//               <TableRow key={field.id} className="align-top">
//                 {/* Type */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     <FormField
//                       control={form.control}
//                       name={`journalDetails.${index}.type`}
//                       render={({ field }) => (
//                         <FormItem>
//                           <FormControl>
//                             <CustomCombobox
//                               items={typeOptions}
//                               value={
//                                 field.value
//                                   ? { id: field.value, name: field.value }
//                                   : null
//                               }
//                               onChange={(value) => {
//                                 const newType = value ? value.id : null
//                                 field.onChange(newType)
//                                 if (newType === 'Payment') {
//                                   form.setValue(
//                                     `journalDetails.${index}.credit`,
//                                     0
//                                   )
//                                 } else if (newType === 'Receipt') {
//                                   form.setValue(
//                                     `journalDetails.${index}.debit`,
//                                     0
//                                   )
//                                 }
//                               }}
//                             />
//                           </FormControl>
//                         </FormItem>
//                       )}
//                     />
//                     {/* Spacer — same height as balance row */}
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>

//                 {/* Account Name — balance shown below */}
//                 <TableCell>
//                   <FormField
//                     control={form.control}
//                     name={`journalDetails.${index}.accountId`}
//                     render={({ field }) => (
//                       <FormItem>
//                         <FormControl>
//                           <div className="flex flex-col">
//                             <CustomCombobox
//                               items={filteredChartOfAccounts
//                                 .filter((account) => account.isActive)
//                                 .map((account) => ({
//                                   id: account.accountId.toString(),
//                                   name: account.name || 'Unnamed Account',
//                                 }))}
//                               value={
//                                 field.value
//                                   ? {
//                                       id: field.value.toString(),
//                                       name:
//                                         filteredChartOfAccounts.find(
//                                           (a) => a.accountId === field.value
//                                         )?.name || '',
//                                     }
//                                   : null
//                               }
//                               onChange={(value) => {
//                                 const newAccountId = value
//                                   ? Number.parseInt(value.id, 10)
//                                   : null
//                                 field.onChange(newAccountId)

//                                 if (newAccountId) {
//                                   fetchClosingBalance(newAccountId, index)
//                                 } else {
//                                   setAccountBalances(
//                                     (prev: Record<number, number>) => {
//                                       const updated = { ...prev }
//                                       delete updated[index]
//                                       return updated
//                                     }
//                                   )
//                                 }

//                                 if (newAccountId) {
//                                   const newAccount =
//                                     filteredChartOfAccounts.find(
//                                       (a) => a.accountId === newAccountId
//                                     )
//                                   if (!newAccount?.withholdingTax) {
//                                     form.setValue(
//                                       `journalDetails.${index}.resPartnerId`,
//                                       null
//                                     )
//                                   }
//                                 } else {
//                                   form.setValue(
//                                     `journalDetails.${index}.resPartnerId`,
//                                     null
//                                   )
//                                 }
//                               }}
//                               placeholder={
//                                 !isCompanySelected
//                                   ? 'Select company first'
//                                   : filteredChartOfAccounts.length === 0
//                                     ? 'No accounts for this company'
//                                     : 'Select an account'
//                               }
//                               disabled={
//                                 !isCompanySelected ||
//                                 filteredChartOfAccounts.length === 0
//                               }
//                             />

//                             {/* Balance row — always reserves space */}
//                             <div className="min-h-[18px] px-1 mt-0.5">
//                               {hasBalance && (
//                                 <p className="flex items-center gap-1">
//                                   <span className="text-[10px] text-black font-bold">
//                                     Balance:
//                                   </span>
//                                   <span
//                                     className={`text-[11px] font-semibold tabular-nums ${
//                                       accountBalances[index] > 0
//                                         ? 'text-emerald-600'
//                                         : accountBalances[index] < 0
//                                           ? 'text-red-500'
//                                           : 'text-slate-400'
//                                     }`}
//                                   >
//                                     {formatIndianNumber(
//                                       accountBalances[index] || 0
//                                     )}
//                                   </span>
//                                 </p>
//                               )}
//                             </div>
//                           </div>
//                         </FormControl>
//                       </FormItem>
//                     )}
//                   />
//                 </TableCell>

//                 {/* Cost Center */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     <FormField
//                       control={form.control}
//                       name={`journalDetails.${index}.costCenterId`}
//                       render={({ field }) => (
//                         <FormItem>
//                           <FormControl>
//                             <CustomCombobox
//                               items={costCenters
//                                 .filter((center) => center.isActive)
//                                 .map((center) => ({
//                                   id: center.costCenterId.toString(),
//                                   name:
//                                     center.costCenterName ||
//                                     'Unnamed Cost Center',
//                                 }))}
//                               value={
//                                 field.value
//                                   ? {
//                                       id: field.value.toString(),
//                                       name:
//                                         costCenters.find(
//                                           (c) => c.costCenterId === field.value
//                                         )?.costCenterName || '',
//                                     }
//                                   : null
//                               }
//                               onChange={(value) =>
//                                 field.onChange(
//                                   value ? Number.parseInt(value.id, 10) : null
//                                 )
//                               }
//                               placeholder="Select a cost center"
//                             />
//                           </FormControl>
//                         </FormItem>
//                       )}
//                     />
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>

//                 {/* Unit / Department */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     <FormField
//                       control={form.control}
//                       name={`journalDetails.${index}.departmentId`}
//                       render={({ field }) => (
//                         <FormItem>
//                           <FormControl>
//                             <CustomCombobox
//                               items={departments
//                                 .filter(
//                                   (department) =>
//                                     department.isActive &&
//                                     department.companyCode === selectedCompanyId
//                                 )
//                                 .map((department) => ({
//                                   id: department.departmentID.toString(),
//                                   name:
//                                     department.departmentName ||
//                                     'Unnamed Department',
//                                 }))}
//                               value={
//                                 field.value
//                                   ? {
//                                       id: field.value.toString(),
//                                       name:
//                                         departments.find(
//                                           (d) => d.departmentID === field.value
//                                         )?.departmentName || '',
//                                     }
//                                   : null
//                               }
//                               onChange={(value) =>
//                                 field.onChange(
//                                   value ? Number.parseInt(value.id, 10) : null
//                                 )
//                               }
//                               placeholder={
//                                 !isCompanySelected
//                                   ? 'Select company first'
//                                   : departments.filter(
//                                         (d) =>
//                                           d.companyCode === selectedCompanyId
//                                       ).length === 0
//                                     ? 'No departments for this company'
//                                     : 'Select a department'
//                               }
//                               disabled={
//                                 !isCompanySelected ||
//                                 departments.filter(
//                                   (d) => d.companyCode === selectedCompanyId
//                                 ).length === 0
//                               }
//                             />
//                           </FormControl>
//                         </FormItem>
//                       )}
//                     />
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>

//                 {/* Employee */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     <FormField
//                       control={form.control}
//                       name={`journalDetails.${index}.employeeId`}
//                       render={({ field }) => (
//                         <FormItem>
//                           <FormControl>
//                             <CustomCombobox
//                               items={employees.map((employee) => ({
//                                 id: employee.id.toString(),
//                                 name: `${employee.employeeName} (${employee.employeeId}) (${employee.employeeType}) `,
//                               }))}
//                               value={
//                                 field.value
//                                   ? {
//                                       id: field.value.toString(),
//                                       name:
//                                         employees.find(
//                                           (e) => e.id === field.value
//                                         )?.employeeName || '',
//                                     }
//                                   : null
//                               }
//                               onChange={(value) =>
//                                 field.onChange(
//                                   value ? Number.parseInt(value.id, 10) : null
//                                 )
//                               }
//                               placeholder="Select an employee"
//                             />
//                           </FormControl>
//                         </FormItem>
//                       )}
//                     />
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>

//                 {/* Partner */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     <FormField
//                       control={form.control}
//                       name={`journalDetails.${index}.resPartnerId`}
//                       render={({ field }) => (
//                         <FormItem>
//                           <FormControl>
//                             <div
//                               className={`${!isPartnerFieldEnabled ? 'cursor-not-allowed' : ''}`}
//                             >
//                               <CustomComboboxWithApi
//                                 items={partners.map((partner) => ({
//                                   id: partner.id.toString(),
//                                   name: partner.name || '',
//                                 }))}
//                                 value={
//                                   field.value
//                                     ? (partners.find(
//                                         (p) => p.id === Number(field.value)
//                                       ) ?? {
//                                         id: field.value,
//                                         name: partnerValue?.name || '',
//                                       })
//                                     : null
//                                 }
//                                 onChange={(item) =>
//                                   field.onChange(
//                                     item ? Number.parseInt(item.id) : null
//                                   )
//                                 }
//                                 placeholder="Select partner"
//                                 searchFunction={searchPartners}
//                                 fetchByIdFunction={async (id) => {
//                                   const numericId: number =
//                                     typeof id === 'string' && /^\d+$/.test(id)
//                                       ? parseInt(id, 10)
//                                       : (id as number)
//                                   const partner = await getPartnerById(
//                                     numericId,
//                                     token
//                                   )
//                                   return partner?.data
//                                     ? {
//                                         id: partner.data.id.toString(),
//                                         name: partner.data.name ?? '',
//                                       }
//                                     : null
//                                 }}
//                               />
//                             </div>
//                           </FormControl>
//                         </FormItem>
//                       )}
//                     />
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>

//                 {/* Remarks */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     <FormField
//                       control={form.control}
//                       name={`journalDetails.${index}.notes`}
//                       render={({ field }) => (
//                         <FormItem>
//                           <FormControl>
//                             <Input
//                               {...field}
//                               placeholder="Enter remarks"
//                               onChange={(e) => field.onChange(e.target.value)}
//                             />
//                           </FormControl>
//                         </FormItem>
//                       )}
//                     />
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>

//                 {/* Amount */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     <FormField
//                       control={form.control}
//                       name={`journalDetails.${index}.${currentType === 'Payment' ? 'debit' : 'credit'}`}
//                       render={({ field }) => (
//                         <FormItem>
//                           <FormControl>
//                             <Input
//                               type="number"
//                               min={0}
//                               placeholder={`Enter ${currentType === 'Payment' ? 'payment' : 'receipt'} amount`}
//                               {...field}
//                               value={field.value === 0 ? '' : field.value}
//                               onChange={(e) =>
//                                 field.onChange(
//                                   Number.parseFloat(e.target.value) || 0
//                                 )
//                               }
//                               onWheel={(e) =>
//                                 (e.target as HTMLInputElement).blur()
//                               }
//                               onKeyDown={(e) => {
//                                 if (
//                                   e.key === 'ArrowUp' ||
//                                   e.key === 'ArrowDown'
//                                 ) {
//                                   e.preventDefault()
//                                 }
//                               }}
//                               className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" // 👈 Add this
//                             />
//                           </FormControl>
//                         </FormItem>
//                       )}
//                     />
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>

//                 {/* Action */}
//                 <TableCell>
//                   <div className="flex flex-col">
//                     {fields.length > 1 && (
//                       <Button
//                         type="button"
//                         variant="ghost"
//                         className="text-red-500"
//                         onClick={() => remove(index)}
//                       >
//                         <Trash className="h-4 w-4" />
//                       </Button>
//                     )}
//                     <div className="min-h-[18px] mt-0.5" />
//                   </div>
//                 </TableCell>
//               </TableRow>
//             )
//           })}

//           {/* Total row */}
//           <TableRow className="bg-slate-100 font-semibold border-t-2 border-slate-300">
//             <TableCell
//               colSpan={7}
//               className="text-right text-sm text-slate-600"
//             >
//               Total
//             </TableCell>
//             <TableCell>
//               <div className="flex flex-col gap-1">
//                 {totalPayment > 0 && (
//                   <div className="flex items-center justify-between gap-2">
//                     <span className="text-xs text-slate-500">Payment:</span>
//                     <span className="text-sm font-semibold text-red-600">
//                       {totalPayment.toLocaleString('en-US', {
//                         minimumFractionDigits: 2,
//                         maximumFractionDigits: 2,
//                       })}
//                     </span>
//                   </div>
//                 )}
//                 {totalReceipt > 0 && (
//                   <div className="flex items-center justify-between gap-2">
//                     <span className="text-xs text-slate-500">Receipt:</span>
//                     <span className="text-sm font-semibold text-green-600">
//                       {totalReceipt.toLocaleString('en-US', {
//                         minimumFractionDigits: 2,
//                         maximumFractionDigits: 2,
//                       })}
//                     </span>
//                   </div>
//                 )}
//                 {totalPayment === 0 && totalReceipt === 0 && (
//                   <span className="text-xs text-slate-400">0.00</span>
//                 )}
//               </div>
//             </TableCell>
//             <TableCell />
//           </TableRow>
//         </TableBody>
//       </Table>

//       <div className="flex justify-between mt-4">
//         <div>
//           {!isEdit && (
//             <Button
//               type="button"
//               variant="outline"
//               onClick={() => {
//                 const lastType =
//                   fields.length > 0
//                     ? form.getValues(`journalDetails.${fields.length - 1}.type`)
//                     : 'Receipt'
//                 append({
//                   type: lastType,
//                   accountId: null,
//                   costCenterId: null,
//                   departmentId: null,
//                   employeeId: null,
//                   resPartnerId: null,
//                   notes: '',
//                   debit: 0,
//                   credit: 0,
//                 })
//               }}
//               disabled={!isCompanySelected}
//             >
//               Add Another
//             </Button>
//           )}
//         </div>
//         <div className="flex space-x-2">
//           <Button
//             type="button"
//             variant="outline"
//             onClick={() => onSubmit(form.getValues(), 'Draft')}
//             disabled={!isCompanySelected}
//           >
//             Save as Draft
//           </Button>
//           <Button
//             type="button"
//             variant="outline"
//             onClick={() => onSubmit(form.getValues(), 'Posted')}
//             disabled={!isCompanySelected}
//           >
//             Save as Post
//           </Button>
//         </div>
//       </div>
//     </div>
//   )
// }
