'use client'
import { useFieldArray, type UseFormReturn } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Trash, X } from 'lucide-react'
import { CustomCombobox } from '@/utils/custom-combobox'
import type { FormStateType, ResPartner, Employee } from '@/utils/type'
import { useEffect, useState, useCallback, useRef } from 'react'
import {
  type ComboboxItem,
  CustomComboboxWithApi,
} from '@/utils/custom-combobox-with-api'
import { getPartnerById, getResPartnersBySearch } from '@/api/common-shared-api'
import { useAtom } from 'jotai'
import { tokenAtom } from '@/utils/user'
import { getAccountClosingBalance } from '@/api/chart-of-accounts-api'
import { formatIndianNumber } from '@/utils/Formatindiannumber'

export default function BankVoucherDetails({
  form,
  formState,
  requisition,
  partners,
  employees,
  isFromInvoice = false,
  invoicePartnerName = '',
  isEdit = false,
}: {
  form: UseFormReturn<any>
  formState: FormStateType
  requisition: any
  partners: ResPartner[]
  employees: Employee[]
  isFromInvoice?: boolean
  invoicePartnerName?: string
  isEdit?: boolean
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'journalDetails',
  })

  const [token] = useAtom(tokenAtom)

  const [accountBalances, setAccountBalances] = useState<
    Record<number, number>
  >({})

  const [partnerValue, setPartnerValue] = useState<{
    id: number | string
    name: string
  } | null>(null)
  const { watch } = form

  const searchPartners = async (query: string): Promise<ComboboxItem[]> => {
    try {
      const response = await getResPartnersBySearch(query, token)
      if (response.error || !response.data) {
        console.error('Error fetching partners:', response.error)
        return []
      }
      return response.data.map((partner) => ({
        id: partner.id.toString(),
        name: partner.name || 'Unnamed Partner',
      }))
    } catch (error) {
      console.error('Error fetching partners:', error)
      return []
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

  useEffect(() => {
    if (!isEdit && fields.length > 0 && fields.length === 1) {
      const totalAmount = form.getValues('journalEntry.amountTotal') || 0
      // উপরে Amount না থাকলে row তে লেখা amount মুছবে না
      if (!totalAmount) return
      form.setValue(
        `journalDetails.0.${formState.formType === 'Credit' ? 'debit' : 'credit'}`,
        totalAmount
      )
    }
  }, [fields.length, form, formState.formType, isEdit])

  useEffect(() => {
    if (formState.selectedBankAccount?.id) {
      const currentDetails = form.getValues('journalDetails') || []
      const updatedDetails = currentDetails.map((detail: any) => ({
        ...detail,
        bankaccountid: formState.selectedBankAccount?.id,
      }))
      form.setValue('journalDetails', updatedDetails)
    }
  }, [formState.selectedBankAccount?.id, form])

  const calculateTotalAmount = () => {
    if (!isEdit) return

    const currentDetails = form.getValues('journalDetails') || []

    const totalDebit = currentDetails.reduce((sum: number, detail: any) => {
      return sum + (Number(detail.debit) || 0)
    }, 0)

    const totalCredit = currentDetails.reduce((sum: number, detail: any) => {
      return sum + (Number(detail.credit) || 0)
    }, 0)

    const calculatedAmount = Math.max(totalDebit, totalCredit)

    form.setValue('journalEntry.amountTotal', calculatedAmount, {
      shouldValidate: false,
    })
  }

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

  // Validation function to check if all required fields are filled
  const validateRequiredFields = useCallback(() => {
    const details = form.getValues('journalDetails') || []

    for (let index = 0; index < details.length; index++) {
      const detail = details[index]
      const selectedAccount = formState.filteredChartOfAccounts.find(
        (account) => account.accountId === detail.accountId
      )

      // Check if partner is required but not filled
      if (
        (selectedAccount?.withholdingTax === true ||
          selectedAccount?.isPartner === true) &&
        !detail.resPartnerId
      ) {
        form.setError(`journalDetails.${index}.resPartnerId`, {
          type: 'manual',
          message: 'Partner is required for this account',
        })
        return false
      }

      // Check if cost center is required but not filled
      if (selectedAccount?.isCostCenter === true && !detail.costCenterId) {
        form.setError(`journalDetails.${index}.costCenterId`, {
          type: 'manual',
          message: 'Cost Center is required for this account',
        })
        return false
      }
    }

    return true
  }, [form, formState.filteredChartOfAccounts])

  // Expose validation function to parent
  useEffect(() => {
    if (form) {
      ;(form as any).validateBankVoucherDetails = validateRequiredFields
    }
  }, [form, validateRequiredFields])

  // ─── Amount লিখলে নিচে auto নতুন row ─────────────────────────────────────────
  // auto যোগ হওয়া row এর index (user ওই row তে amount না লেখা পর্যন্ত)
  const autoRowRef = useRef<number | null>(null)

  /** উপরের Amount থেকে প্রথম `count` টা row বাদ দিলে যা বাকি থাকে */
  const getRemainingAmount = (count: number) => {
    const totalAmount = Number(form.getValues('journalEntry.amountTotal')) || 0
    const currentField = formState.formType === 'Credit' ? 'debit' : 'credit'
    const usedAmount = (form.getValues('journalDetails') || [])
      .slice(0, count)
      .reduce(
        (sum: number, detail: any) => sum + (Number(detail[currentField]) || 0),
        0
      )
    return Math.max(Number((totalAmount - usedAmount).toFixed(2)), 0)
  }

  const handleRowAmount = (index: number, amount: number) => {
    if (isEdit) return
    // user নিজে এই row তে লিখলে এটা আর auto row না
    if (autoRowRef.current === index) autoRowRef.current = null

    const lastIndex = (form.getValues('journalDetails')?.length || 0) - 1

    if (index === lastIndex && amount > 0) {
      const remainingAmount = getRemainingAmount(lastIndex + 1)
      autoRowRef.current = lastIndex + 1
      append(
        {
          voucherId: 0,
          accountId: 0,
          costCenterId: null,
          departmentId: null,
          employeeId: null,
          debit: formState.formType === 'Credit' ? remainingAmount : 0,
          credit: formState.formType === 'Debit' ? remainingAmount : 0,
          analyticTags: null,
          taxId: null,
          resPartnerId: null,
          notes: '',
          remarks: '',
          createdBy: 0,
          bankaccountid: formState.selectedBankAccount?.id || null,
        },
        { shouldFocus: false } // cursor amount field এই থাকবে
      )
    } else if (index === lastIndex - 1 && autoRowRef.current === lastIndex) {
      // টাইপ চলতে থাকলে নিচের auto row এর বাকি amount ও update হবে
      form.setValue(
        `journalDetails.${lastIndex}.${formState.formType === 'Credit' ? 'debit' : 'credit'}`,
        getRemainingAmount(lastIndex)
      )
    }
  }

  // ─── Row remove (balance ও সঠিক row তে সরবে) ─────────────────────────────────
  const removeRow = (index: number) => {
    autoRowRef.current = null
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
    if (isEdit) {
      setTimeout(() => calculateTotalAmount(), 0)
    }
  }

  const selectedCompanyId = form.watch('journalEntry.companyId')
  const isCompanySelected = !!selectedCompanyId

  /**
   * Resolve the display object for an account id.
   * Tries the filtered (company-scoped) list first, then falls back to the
   * full chart of accounts list. This ensures the account name is shown
   * immediately after a prefill even before the async company filter has
   * populated `filteredChartOfAccounts`.
   */
  const resolveAccountValue = (accountId: number | null | undefined) => {
    if (!accountId) return null
    const acc =
      formState.filteredChartOfAccounts?.find(
        (a) => a.accountId === accountId
      ) || formState.chartOfAccounts?.find((a) => a.accountId === accountId)
    if (!acc) {
      return { id: accountId.toString(), name: '' }
    }
    return {
      id: accountId.toString(),
      name: acc.name || 'Unnamed Account',
    }
  }

  return (
    <div>
      {!selectedCompanyId && (
        <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-md text-yellow-800">
          ⚠️ Please select a company first to see available Transaction
        </div>
      )}
      <Table className="border shadow-md">
        <TableHeader className="bg-slate-200 shadow-md">
          <TableRow>
            <TableHead>Account Name</TableHead>
            <TableHead>Cost Center</TableHead>
            <TableHead>Unit</TableHead>
            <TableHead>Employee</TableHead>
            <TableHead>Partner Name</TableHead>
            <TableHead>Cheque Number</TableHead>
            <TableHead>Remarks</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {fields.map((field, index) => {
            const selectedAccountId = form.watch(
              `journalDetails.${index}.accountId`
            )
            const selectedAccount = formState.filteredChartOfAccounts.find(
              (account) => account.accountId === selectedAccountId
            )
            const isPartnerFieldRequired =
              selectedAccount?.withholdingTax === true
            const isCostCenterFieldRequired =
              selectedAccount?.isCostCenter === true

            // Derived flag for whether a closing balance exists for this row
            const hasBalance =
              !!selectedAccountId && accountBalances[index] !== undefined

            return (
              <TableRow key={field.id}>
                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.accountId`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <div className="flex flex-col mt-6">
                            <CustomCombobox
                              items={formState.filteredChartOfAccounts
                                .filter((account) => account.isActive)
                                .map((account) => ({
                                  id: account.accountId.toString(),
                                  name: account.name || 'Unnamed Account',
                                }))}
                              value={resolveAccountValue(field.value)}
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
                                    formState.filteredChartOfAccounts.find(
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
                                  : formState.filteredChartOfAccounts.length ===
                                      0
                                    ? 'No accounts for this company'
                                    : 'Select an account'
                              }
                              disabled={
                                !isCompanySelected ||
                                formState.filteredChartOfAccounts.length === 0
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

                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.costCenterId`}
                    render={({ field, fieldState }) => (
                      <FormItem>
                        <FormControl>
                          <div>
                            <CustomCombobox
                              items={formState.costCenters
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
                                        formState.costCenters.find(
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
                              placeholder={
                                isCostCenterFieldRequired
                                  ? 'Select cost center *'
                                  : 'Select cost center'
                              }
                            />
                            {fieldState.error && (
                              <p className="text-xs text-red-500 mt-1">
                                {fieldState.error.message}
                              </p>
                            )}
                          </div>
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </TableCell>

                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.departmentId`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <CustomCombobox
                            items={formState.departments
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
                                      formState.departments.find(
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
                                : formState.departments.filter(
                                      (d) => d.companyCode === selectedCompanyId
                                    ).length === 0
                                  ? 'No departments for this company'
                                  : 'Select a department'
                            }
                            disabled={
                              !isCompanySelected ||
                              formState.departments.filter(
                                (d) => d.companyCode === selectedCompanyId
                              ).length === 0
                            }
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </TableCell>

                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.employeeId`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <CustomCombobox
                            items={employees.map((employee) => ({
                              id: employee.id.toString(),
                              name: `${employee.employeeName} (${employee.employeeId}) (${employee.employeeType})`,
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
                </TableCell>

                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.resPartnerId`}
                    render={({ field, fieldState }) => (
                      <FormItem>
                        <FormControl>
                          {isFromInvoice ? (
                            <Input
                              value={invoicePartnerName}
                              disabled
                              className="bg-gray-100 cursor-not-allowed"
                              placeholder="Partner name from invoice"
                            />
                          ) : (
                            <div>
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
                                onChange={(item) => {
                                  field.onChange(
                                    item ? Number.parseInt(item.id) : null
                                  )
                                }}
                                placeholder={
                                  isPartnerFieldRequired
                                    ? 'Select partner *'
                                    : 'Select partner'
                                }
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
                              {fieldState.error && (
                                <p className="text-xs text-red-500 mt-1">
                                  {fieldState.error.message}
                                </p>
                              )}
                            </div>
                          )}
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </TableCell>

                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.notes`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            {...field}
                            value={field.value ?? ''}
                            placeholder="Enter cheque no"
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </TableCell>

                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.remarks`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            {...field}
                            value={field.value ?? ''}
                            placeholder="Enter remarks"
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </TableCell>

                <TableCell>
                  <FormField
                    control={form.control}
                    name={`journalDetails.${index}.${formState.formType === 'Credit' ? 'debit' : 'credit'}`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="Enter amount"
                            {...field}
                            value={field.value === 0 ? '' : field.value}
                            onChange={(e) => {
                              const value = e.target.value
                              field.onChange(value === '' ? 0 : Number(value))
                              handleRowAmount(index, Number(value) || 0)
                              if (isEdit) {
                                setTimeout(() => calculateTotalAmount(), 0)
                              }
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
                </TableCell>

                {/* create: ২য় row থেকে cross button, edit: আগের মতো */}
                <TableCell>
                  {isEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => removeRow(index)}
                    >
                      <Trash className="h-4 w-4" />
                    </Button>
                  ) : (
                    index > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-red-500"
                        aria-label="Remove row"
                        onClick={() => removeRow(index)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>

      {/* Master notes — Save button গুলোর উপরে */}
      <div className="mt-5">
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
    </div>
  )
}
