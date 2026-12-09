'use client'

import type { UseFormReturn } from 'react-hook-form'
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
import { Trash2, X } from 'lucide-react'
import type {
  CostCenter,
  JournalEntryWithDetails,
  AccountsHead,
  GetDepartment,
  ResPartner,
  Employee,
} from '@/utils/type'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from '@/hooks/use-toast'
import { CustomCombobox } from '@/utils/custom-combobox'
import {
  type ComboboxItem,
  CustomComboboxWithApi,
} from '@/utils/custom-combobox-with-api'
import {
  getAllChartOfAccounts,
  getAllCostCenters,
  getAllDepartments,
  getPartnerById,
  getResPartnersBySearch,
} from '@/api/common-shared-api'
import { tokenAtom, useInitializeUser, userDataAtom } from '@/utils/user'
import { useAtom } from 'jotai'
import { useRouter } from 'next/navigation'
import { getAccountClosingBalance, getCompanyWiseChartOfAccounts } from '@/api/chart-of-accounts-api'
import { formatIndianNumber } from '@/utils/Formatindiannumber'

// ─── Helper: response.error টা আসলেই error কিনা check করো ──────────────────────
// কখনো কখনো API {} empty object return করে, যেটা truthy কিন্তু আসলে error না
const isRealError = (error: unknown): boolean => {
  if (!error) return false
  if (typeof error === 'object' && Object.keys(error).length === 0) return false
  return true
}

interface JournalVoucherDetailsSectionProps {
  form: UseFormReturn<JournalEntryWithDetails>
  onAddEntry: () => void
  onRemoveEntry: (index: number) => void
  isEdit?: boolean
  employees: Employee[]
}

export function JournalVoucherDetailsSection({
  form,
  onRemoveEntry,
  isEdit = false,
  employees,
}: JournalVoucherDetailsSectionProps) {
  useInitializeUser()
  const [userData] = useAtom(userDataAtom)
  const [token] = useAtom(tokenAtom)
  const router = useRouter()

  const [partnerValue, setPartnerValue] = useState<{
    id: number | string
    name: string
  } | null>(null)

  const { watch } = form

  const [costCenters, setCostCenters] = React.useState<CostCenter[]>([])
  const [chartOfAccounts, setChartOfAccounts] = React.useState<AccountsHead[]>([])
  const [departments, setDepartments] = React.useState<GetDepartment[]>([])
  const [partners, setPartners] = React.useState<ResPartner[]>([])
  const [companyChartOfAccount, setCompanyChartOfAccount] = useState<any[]>([])
  const [companyFilteredAccounts, setCompanyFilteredAccounts] = useState<any[]>([])

  // Closing balance state: keyed by row index
  const [accountBalances, setAccountBalances] = useState<Record<number, number>>({})

  // auto যোগ হওয়া row এর index (user ওই row তে amount না লেখা পর্যন্ত)
  const autoRowRef = useRef<number | null>(null)
  const entries = form.watch('journalDetails')

  const selectedCompanyId = form.watch('journalEntry.companyId')
  const isCompanySelected = !!selectedCompanyId

  const searchPartners = async (query: string): Promise<ComboboxItem[]> => {
    try {
      const response = await getResPartnersBySearch(query, token)
      if (response.error || !response.data) {
        return []
      }
      return response.data.map((partner) => ({
        id: partner.id.toString(),
        name: partner.name || 'Unnamed Partner',
      }))
    } catch (error) {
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

  // ─── fetchChartOfAccounts: isRealError দিয়ে {} empty object আলাদা করো ─────────
  const fetchChartOfAccounts = useCallback(async () => {
    if (!token) return
    try {
      const response = await getAllChartOfAccounts(token)

      // ✅ Fix: response.error যদি {} empty object হয় সেটা real error না
      if (isRealError(response.error) || !response.data) {
        if (isRealError(response.error)) {
          console.error('Error getting Chart Of accounts:', response.error)
          toast({
            title: 'Error',
            description:
              (response.error as any)?.message || 'Failed to get Chart Of accounts',
          })
        }
        return
      }

      const filteredCoa = response.data?.filter((account) => {
        return account.isGroup === false
      })
      setChartOfAccounts(filteredCoa)
    } catch (err) {
      console.error('Unexpected error fetching chart of accounts:', err)
      toast({
        title: 'Error',
        description: 'Failed to get Chart Of accounts',
      })
    }
  }, [token])

  // ─── fetchCostCenters: same fix ───────────────────────────────────────────────
  const fetchCostCenters = useCallback(async () => {
    if (!token) return
    try {
      const data = await getAllCostCenters(token)

      if (isRealError(data.error) || !data.data) {
        if (isRealError(data.error)) {
          console.error('Error getting cost centers:', data.error)
          toast({
            title: 'Error',
            description: (data.error as any)?.message || 'Failed to get cost centers',
          })
        }
        return
      }

      setCostCenters(data.data)
    } catch (err) {
      console.error('Unexpected error fetching cost centers:', err)
      toast({
        title: 'Error',
        description: 'Failed to get cost centers',
      })
    }
  }, [token])

  // ─── fetchDepartments: same fix ───────────────────────────────────────────────
  const fetchDepartments = useCallback(async () => {
    if (!token) return
    try {
      const response = await getAllDepartments(token)

      if (isRealError(response.error) || !response.data) {
        if (isRealError(response.error)) {
          console.error('Error getting departments:', response.error)
          toast({
            title: 'Error',
            description: (response.error as any)?.message || 'Failed to get departments',
          })
        }
        return
      }

      setDepartments(response.data)
    } catch (err) {
      console.error('Unexpected error fetching departments:', err)
      toast({
        title: 'Error',
        description: 'Failed to get departments',
      })
    }
  }, [token])

  // ─── fetchgetResPartner: same fix ────────────────────────────────────────────
  const fetchgetResPartner = useCallback(async () => {
    if (!token) return
    try {
      const response = await getResPartnersBySearch('', token)
      if (response?.error?.status === 401) {
        router.push('/unauthorized-access')
        return
      } else if (isRealError(response.error) || !response.data) {
        if (isRealError(response.error)) {
          console.error('Error getting partners:', response.error)
          toast({
            title: 'Error',
            description: (response.error as any)?.message || 'Failed to load partners',
          })
        }
        setPartners([])
        return
      }
      setPartners(response.data)
    } catch (error) {
      console.error('Error getting partners:', error)
      setPartners([])
    }
  }, [token, router])

  // ─── fetchgetCompanyChartOfAccounts: same fix ─────────────────────────────────
  const fetchgetCompanyChartOfAccounts = useCallback(async () => {
    if (!token) return
    try {
      const response = await getCompanyWiseChartOfAccounts(token)
      if (response?.error?.status === 401) {
        router.push('/unauthorized-access')
        return
      } else if (isRealError(response.error) || !response.data) {
        if (isRealError(response.error)) {
          console.error('Error getting company chart of accounts:', response.error)
          toast({
            title: 'Error',
            description:
              (response.error as any)?.message ||
              'Failed to load company chart of accounts',
          })
        }
        setCompanyChartOfAccount([])
        return
      }
      setCompanyChartOfAccount(response.data)
    } catch (error) {
      console.error('Error getting company chart of accounts:', error)
      setCompanyChartOfAccount([])
    }
  }, [token, router])

  useEffect(() => {
    fetchChartOfAccounts()
    fetchCostCenters()
    fetchDepartments()
    fetchgetResPartner()
    fetchgetCompanyChartOfAccounts()
  }, [
    fetchChartOfAccounts,
    fetchCostCenters,
    fetchDepartments,
    fetchgetResPartner,
    fetchgetCompanyChartOfAccounts,
  ])

  useEffect(() => {
    const subscription = form.watch((value) => {
      const selectedCompanyId = value.journalEntry?.companyId

      if (!selectedCompanyId) {
        setCompanyFilteredAccounts([])
        return
      }

      if (!companyChartOfAccount.length || !chartOfAccounts.length) {
        setCompanyFilteredAccounts([])
        return
      }

      const companyAccountIds = companyChartOfAccount
        .filter((mapping) => mapping.companyId === selectedCompanyId)
        .map((mapping) => mapping.chartOfAccountId)

      const filtered = chartOfAccounts.filter(
        (account) =>
          companyAccountIds.includes(account.accountId) &&
          account.isGroup === false
      )

      setCompanyFilteredAccounts(filtered)
    })

    return () => subscription.unsubscribe()
  }, [form, companyChartOfAccount, chartOfAccounts])

  useEffect(() => {
    const selectedCompanyId = form.getValues('journalEntry.companyId')
    if (
      selectedCompanyId &&
      companyChartOfAccount.length &&
      chartOfAccounts.length
    ) {
      const companyAccountIds = companyChartOfAccount
        .filter((mapping) => mapping.companyId === selectedCompanyId)
        .map((mapping) => mapping.chartOfAccountId)

      const filtered = chartOfAccounts.filter(
        (account) =>
          companyAccountIds.includes(account.accountId) &&
          account.isGroup === false
      )

      setCompanyFilteredAccounts(filtered)
    }
  }, [companyChartOfAccount, chartOfAccounts, form])

  useEffect(() => {
    if (entries.length === 0) {
      form.setValue('journalDetails', [
        {
          accountId: 0,
          costCenterId: null,
          departmentId: null,
          debit: 0,
          credit: 0,
          notes: '',
          createdBy: userData?.userId || 0,
          analyticTags: null,
          taxId: null,
          resPartnerId: null,
        },
        {
          accountId: 0,
          costCenterId: null,
          departmentId: null,
          debit: 0,
          credit: 0,
          notes: '',
          createdBy: userData?.userId || 0,
          analyticTags: null,
          taxId: null,
          resPartnerId: null,
        },
      ])
    }
  }, [entries.length, form, userData])

  // ─── fetchClosingBalance: same fix ───────────────────────────────────────────
  const fetchClosingBalance = async (accountId: number, index: number) => {
    if (!accountId || !selectedCompanyId) return
    try {
      const response = await getAccountClosingBalance(
        accountId,
        selectedCompanyId,
        token
      )
      if (response?.data?.balance !== undefined) {
        setAccountBalances((prev) => ({
          ...prev,
          [index]: response.data!.balance,
        }))
      }
    } catch (err) {
      console.error('[fetchClosingBalance] API call threw an error:', err)
    }
  }

  const getRemainingBalance = (currentEntries: typeof entries) => {
    const totalDebits = currentEntries.reduce(
      (sum, e) => sum + (e.debit || 0),
      0
    )
    const totalCredits = currentEntries.reduce(
      (sum, e) => sum + (e.credit || 0),
      0
    )
    return Number((totalDebits - totalCredits).toFixed(2))
  }

  const createEntry = (currentEntries: typeof entries) => {
    const remaining = getRemainingBalance(currentEntries)

    return {
      accountId: 0,
      costCenterId: null,
      departmentId: null,
      debit: remaining < 0 ? Math.abs(remaining) : 0,
      credit: remaining > 0 ? remaining : 0,
      notes: '',
      createdBy: userData?.userId || 0,
      analyticTags: null,
      taxId: null,
      resPartnerId: null,
    }
  }

  // ─── Amount লিখলে নিচে auto নতুন row ─────────────────────────────────────────
  const handleAmountChange = (
    index: number,
    side: 'debit' | 'credit',
    value: string
  ) => {
    const updatedEntries = entries.map((e) => ({ ...e }))
    const amount = value === '' ? 0 : Number(value)

    updatedEntries[index].debit = side === 'debit' ? amount : 0
    updatedEntries[index].credit = side === 'credit' ? amount : 0

    // user নিজে এই row তে লিখলে এটা আর auto row না
    if (autoRowRef.current === index) autoRowRef.current = null

    if (!isEdit) {
      const lastIndex = updatedEntries.length - 1

      if (index === lastIndex && amount > 0) {
        // শেষ row তে amount → নতুন row (বাকি balance সহ)
        updatedEntries.push(createEntry(updatedEntries))
        autoRowRef.current = lastIndex + 1
      } else if (index === lastIndex - 1 && autoRowRef.current === lastIndex) {
        // টাইপ চলতে থাকলে নিচের auto row এর balance ও update হবে
        const { debit, credit } = createEntry(updatedEntries.slice(0, lastIndex))
        updatedEntries[lastIndex].debit = debit
        updatedEntries[lastIndex].credit = credit
      }
    }

    updatedEntries.forEach((entry, i) => {
      form.setValue(`journalDetails.${i}.debit`, entry.debit)
      form.setValue(`journalDetails.${i}.credit`, entry.credit)
    })
    form.setValue('journalDetails', updatedEntries)
  }

  // ─── Row remove (balance ও সঠিক row তে সরবে) ─────────────────────────────────
  const removeRow = (index: number) => {
    autoRowRef.current = null
    onRemoveEntry(index)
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

  const calculateTotals = () => {
    return entries.reduce(
      (totals, entry) => {
        totals.debit += entry.debit
        totals.credit += entry.credit
        return totals
      },
      { debit: 0, credit: 0 }
    )
  }

  const totals = calculateTotals()

  return (
    <div>
      {!selectedCompanyId && (
        <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-md text-yellow-800">
          ⚠️ Please select a company first to see available transactions
        </div>
      )}
      <div className="space-y-4 border pb-4 mb-4 rounded-md shadow-md">
        <div className="grid grid-cols-[1fr,1fr,1fr,1fr,1fr,1fr,1fr,1fr,auto] gap-2 items-center text-sm font-medium border-b p-4 bg-slate-200 shadow-md">
          <div>Account Name</div>
          <div>Cost Center</div>
          <div>Unit</div>
          <div>Employee</div>
          <div>Partner Name</div>
          <div>Debit</div>
          <div>Credit</div>
          <div>Notes</div>
          <div>Action</div>
        </div>
        {entries.map((_, index) => {
          const selectedAccountId = form.watch(
            `journalDetails.${index}.accountId`
          )
          const selectedAccount = companyFilteredAccounts.find(
            (account) => account.accountId === selectedAccountId
          )
          const isPartnerFieldEnabled = selectedAccount?.withholdingTax === true
          const hasBalance =
            !!selectedAccountId && accountBalances[index] !== undefined

          return (
            <div
              key={index}
              className="grid grid-cols-[1fr,1fr,1fr,1fr,1fr,1fr,1fr,1fr,auto] gap-2 items-center px-4"
            >
              <FormField
                control={form.control}
                name={`journalDetails.${index}.accountId`}
                render={({ field }) => (
                  <FormItem>
                    <div className="flex flex-col mt-5">
                      <CustomCombobox
                        items={companyFilteredAccounts
                          .filter((account) => account.isActive)
                          .map((account) => ({
                            id: account.accountId,
                            name: account.name,
                          }))}
                        value={
                          field.value
                            ? {
                                id: field.value,
                                name:
                                  companyFilteredAccounts.find(
                                    (account) =>
                                      account.accountId === field.value
                                  )?.name || '',
                              }
                            : null
                        }
                        onChange={(selectedItem) => {
                          const newAccountId = selectedItem?.id || null
                          field.onChange(newAccountId)

                          if (newAccountId) {
                            fetchClosingBalance(Number(newAccountId), index)

                            const newAccount = companyFilteredAccounts.find(
                              (account) => account.accountId === newAccountId
                            )
                            if (!newAccount?.withholdingTax) {
                              form.setValue(
                                `journalDetails.${index}.resPartnerId`,
                                null
                              )
                            }
                          } else {
                            setAccountBalances((prev) => {
                              const updated = { ...prev }
                              delete updated[index]
                              return updated
                            })
                            form.setValue(
                              `journalDetails.${index}.resPartnerId`,
                              null
                            )
                          }
                        }}
                        placeholder={
                          !selectedCompanyId
                            ? 'Select company first'
                            : companyFilteredAccounts.length === 0
                              ? 'No accounts for this company'
                              : 'Select an account'
                        }
                        disabled={
                          !selectedCompanyId ||
                          companyFilteredAccounts.length === 0
                        }
                      />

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
                              {formatIndianNumber(accountBalances[index] || 0)}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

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
                            name: center.costCenterName || 'Unnamed Cost Center',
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
                        placeholder="Select cost center"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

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
                            name: department.departmentName || 'Unnamed Department',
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
                                  (d) => d.companyCode === selectedCompanyId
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
                                  employees.find((e) => e.id === field.value)
                                    ?.employeeName || '',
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
                          onChange={(item) => {
                            field.onChange(
                              item ? Number.parseInt(String(item.id)) : null
                            )
                          }}
                          placeholder="Select partner"
                          searchFunction={searchPartners}
                          fetchByIdFunction={async (id) => {
                            const numericId: number =
                              typeof id === 'string' && /^\d+$/.test(id)
                                ? parseInt(id, 10)
                                : (id as number)
                            const partner = await getPartnerById(numericId, token)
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
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name={`journalDetails.${index}.debit`}
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input
                        type="number"
                        {...field}
                        value={field.value === 0 ? '' : field.value}
                        onChange={(e) =>
                          handleAmountChange(index, 'debit', e.target.value)
                        }
                        onWheel={(e) => (e.target as HTMLInputElement).blur()}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                            e.preventDefault()
                          }
                        }}
                        className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name={`journalDetails.${index}.credit`}
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input
                        type="number"
                        {...field}
                        value={field.value === 0 ? '' : field.value}
                        onChange={(e) =>
                          handleAmountChange(index, 'credit', e.target.value)
                        }
                        onWheel={(e) => (e.target as HTMLInputElement).blur()}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                            e.preventDefault()
                          }
                        }}
                        className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name={`journalDetails.${index}.notes`}
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input {...field} value={field.value || ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* create: ২য় row থেকে cross button, edit: আগের মতো */}
              <div className="w-10">
                {isEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => removeRow(index)}
                    disabled={entries.length <= 2}
                  >
                    <Trash2 className="w-10 h-10" />
                  </Button>
                ) : (
                  index > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-red-500"
                      aria-label="Remove row"
                      onClick={() => removeRow(index)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="flex justify-between items-center pt-4">
        <div>
          <p>Total Debit: {totals.debit.toFixed(2)}</p>
          <p>Total Credit: {totals.credit.toFixed(2)}</p>
        </div>
      </div>

      {/* Master notes — Save button গুলোর উপরে */}
      <div className="mt-4">
        <FormField
          control={form.control}
          name="journalEntry.notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Write notes here"
                  {...field}
                  value={field.value ?? ''}
                  rows={3}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </div>
  )
}




// 'use client'

// import type { UseFormReturn } from 'react-hook-form'
// import { Button } from '@/components/ui/button'
// import {
//   FormControl,
//   FormField,
//   FormItem,
//   FormMessage,
// } from '@/components/ui/form'
// import { Input } from '@/components/ui/input'
// import { Trash2 } from 'lucide-react'
// import type {
//   CostCenter,
//   JournalEntryWithDetails,
//   AccountsHead,
//   GetDepartment,
//   ResPartner,
//   Employee,
// } from '@/utils/type'
// import React, { useCallback, useEffect, useRef, useState } from 'react'
// import { toast } from '@/hooks/use-toast'
// import { CustomCombobox } from '@/utils/custom-combobox'
// import {
//   type ComboboxItem,
//   CustomComboboxWithApi,
// } from '@/utils/custom-combobox-with-api'
// import {
//   getAllChartOfAccounts,
//   getAllCostCenters,
//   getAllDepartments,
//   getPartnerById,
//   getResPartnersBySearch,
// } from '@/api/common-shared-api'
// import { tokenAtom, useInitializeUser, userDataAtom } from '@/utils/user'
// import { useAtom } from 'jotai'
// import { useRouter } from 'next/navigation'
// import { getAccountClosingBalance, getCompanyWiseChartOfAccounts } from '@/api/chart-of-accounts-api'
// import { formatIndianNumber } from '@/utils/Formatindiannumber'

// // ─── Helper: response.error টা আসলেই error কিনা check করো ──────────────────────
// // কখনো কখনো API {} empty object return করে, যেটা truthy কিন্তু আসলে error না
// const isRealError = (error: unknown): boolean => {
//   if (!error) return false
//   if (typeof error === 'object' && Object.keys(error).length === 0) return false
//   return true
// }

// interface JournalVoucherDetailsSectionProps {
//   form: UseFormReturn<JournalEntryWithDetails>
//   onAddEntry: () => void
//   onRemoveEntry: (index: number) => void
//   isEdit?: boolean
//   employees: Employee[]
// }

// export function JournalVoucherDetailsSection({
//   form,
//   onRemoveEntry,
//   isEdit = false,
//   employees,
// }: JournalVoucherDetailsSectionProps) {
//   useInitializeUser()
//   const [userData] = useAtom(userDataAtom)
//   const [token] = useAtom(tokenAtom)
//   const router = useRouter()

//   const [partnerValue, setPartnerValue] = useState<{
//     id: number | string
//     name: string
//   } | null>(null)

//   const { watch } = form

//   const [costCenters, setCostCenters] = React.useState<CostCenter[]>([])
//   const [chartOfAccounts, setChartOfAccounts] = React.useState<AccountsHead[]>([])
//   const [departments, setDepartments] = React.useState<GetDepartment[]>([])
//   const [partners, setPartners] = React.useState<ResPartner[]>([])
//   const [companyChartOfAccount, setCompanyChartOfAccount] = useState<any[]>([])
//   const [companyFilteredAccounts, setCompanyFilteredAccounts] = useState<any[]>([])

//   // Closing balance state: keyed by row index
//   const [accountBalances, setAccountBalances] = useState<Record<number, number>>({})

//   const newRowRef = useRef<HTMLButtonElement>(null)
//   const entries = form.watch('journalDetails')

//   const selectedCompanyId = form.watch('journalEntry.companyId')
//   const isCompanySelected = !!selectedCompanyId

//   const searchPartners = async (query: string): Promise<ComboboxItem[]> => {
//     try {
//       const response = await getResPartnersBySearch(query, token)
//       if (response.error || !response.data) {
//         return []
//       }
//       return response.data.map((partner) => ({
//         id: partner.id.toString(),
//         name: partner.name || 'Unnamed Partner',
//       }))
//     } catch (error) {
//       return []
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

//   // ─── fetchChartOfAccounts: isRealError দিয়ে {} empty object আলাদা করো ─────────
//   const fetchChartOfAccounts = useCallback(async () => {
//     if (!token) return
//     try {
//       const response = await getAllChartOfAccounts(token)

//       // ✅ Fix: response.error যদি {} empty object হয় সেটা real error না
//       if (isRealError(response.error) || !response.data) {
//         if (isRealError(response.error)) {
//           console.error('Error getting Chart Of accounts:', response.error)
//           toast({
//             title: 'Error',
//             description:
//               (response.error as any)?.message || 'Failed to get Chart Of accounts',
//           })
//         }
//         return
//       }

//       const filteredCoa = response.data?.filter((account) => {
//         return account.isGroup === false
//       })
//       setChartOfAccounts(filteredCoa)
//     } catch (err) {
//       console.error('Unexpected error fetching chart of accounts:', err)
//       toast({
//         title: 'Error',
//         description: 'Failed to get Chart Of accounts',
//       })
//     }
//   }, [token])

//   // ─── fetchCostCenters: same fix ───────────────────────────────────────────────
//   const fetchCostCenters = useCallback(async () => {
//     if (!token) return
//     try {
//       const data = await getAllCostCenters(token)

//       if (isRealError(data.error) || !data.data) {
//         if (isRealError(data.error)) {
//           console.error('Error getting cost centers:', data.error)
//           toast({
//             title: 'Error',
//             description: (data.error as any)?.message || 'Failed to get cost centers',
//           })
//         }
//         return
//       }

//       setCostCenters(data.data)
//     } catch (err) {
//       console.error('Unexpected error fetching cost centers:', err)
//       toast({
//         title: 'Error',
//         description: 'Failed to get cost centers',
//       })
//     }
//   }, [token])

//   // ─── fetchDepartments: same fix ───────────────────────────────────────────────
//   const fetchDepartments = useCallback(async () => {
//     if (!token) return
//     try {
//       const response = await getAllDepartments(token)

//       if (isRealError(response.error) || !response.data) {
//         if (isRealError(response.error)) {
//           console.error('Error getting departments:', response.error)
//           toast({
//             title: 'Error',
//             description: (response.error as any)?.message || 'Failed to get departments',
//           })
//         }
//         return
//       }

//       setDepartments(response.data)
//     } catch (err) {
//       console.error('Unexpected error fetching departments:', err)
//       toast({
//         title: 'Error',
//         description: 'Failed to get departments',
//       })
//     }
//   }, [token])

//   // ─── fetchgetResPartner: same fix ────────────────────────────────────────────
//   const fetchgetResPartner = useCallback(async () => {
//     if (!token) return
//     try {
//       const response = await getResPartnersBySearch('', token)
//       if (response?.error?.status === 401) {
//         router.push('/unauthorized-access')
//         return
//       } else if (isRealError(response.error) || !response.data) {
//         if (isRealError(response.error)) {
//           console.error('Error getting partners:', response.error)
//           toast({
//             title: 'Error',
//             description: (response.error as any)?.message || 'Failed to load partners',
//           })
//         }
//         setPartners([])
//         return
//       }
//       setPartners(response.data)
//     } catch (error) {
//       console.error('Error getting partners:', error)
//       setPartners([])
//     }
//   }, [token, router])

//   // ─── fetchgetCompanyChartOfAccounts: same fix ─────────────────────────────────
//   const fetchgetCompanyChartOfAccounts = useCallback(async () => {
//     if (!token) return
//     try {
//       const response = await getCompanyWiseChartOfAccounts(token)
//       if (response?.error?.status === 401) {
//         router.push('/unauthorized-access')
//         return
//       } else if (isRealError(response.error) || !response.data) {
//         if (isRealError(response.error)) {
//           console.error('Error getting company chart of accounts:', response.error)
//           toast({
//             title: 'Error',
//             description:
//               (response.error as any)?.message ||
//               'Failed to load company chart of accounts',
//           })
//         }
//         setCompanyChartOfAccount([])
//         return
//       }
//       setCompanyChartOfAccount(response.data)
//     } catch (error) {
//       console.error('Error getting company chart of accounts:', error)
//       setCompanyChartOfAccount([])
//     }
//   }, [token, router])

//   useEffect(() => {
//     fetchChartOfAccounts()
//     fetchCostCenters()
//     fetchDepartments()
//     fetchgetResPartner()
//     fetchgetCompanyChartOfAccounts()
//   }, [
//     fetchChartOfAccounts,
//     fetchCostCenters,
//     fetchDepartments,
//     fetchgetResPartner,
//     fetchgetCompanyChartOfAccounts,
//   ])

//   useEffect(() => {
//     const subscription = form.watch((value) => {
//       const selectedCompanyId = value.journalEntry?.companyId

//       if (!selectedCompanyId) {
//         setCompanyFilteredAccounts([])
//         return
//       }

//       if (!companyChartOfAccount.length || !chartOfAccounts.length) {
//         setCompanyFilteredAccounts([])
//         return
//       }

//       const companyAccountIds = companyChartOfAccount
//         .filter((mapping) => mapping.companyId === selectedCompanyId)
//         .map((mapping) => mapping.chartOfAccountId)

//       const filtered = chartOfAccounts.filter(
//         (account) =>
//           companyAccountIds.includes(account.accountId) &&
//           account.isGroup === false
//       )

//       setCompanyFilteredAccounts(filtered)
//     })

//     return () => subscription.unsubscribe()
//   }, [form, companyChartOfAccount, chartOfAccounts])

//   useEffect(() => {
//     const selectedCompanyId = form.getValues('journalEntry.companyId')
//     if (
//       selectedCompanyId &&
//       companyChartOfAccount.length &&
//       chartOfAccounts.length
//     ) {
//       const companyAccountIds = companyChartOfAccount
//         .filter((mapping) => mapping.companyId === selectedCompanyId)
//         .map((mapping) => mapping.chartOfAccountId)

//       const filtered = chartOfAccounts.filter(
//         (account) =>
//           companyAccountIds.includes(account.accountId) &&
//           account.isGroup === false
//       )

//       setCompanyFilteredAccounts(filtered)
//     }
//   }, [companyChartOfAccount, chartOfAccounts, form])

//   useEffect(() => {
//     if (entries.length === 0) {
//       form.setValue('journalDetails', [
//         {
//           accountId: 0,
//           costCenterId: null,
//           departmentId: null,
//           debit: 0,
//           credit: 0,
//           notes: '',
//           createdBy: userData?.userId || 0,
//           analyticTags: null,
//           taxId: null,
//           resPartnerId: null,
//         },
//         {
//           accountId: 0,
//           costCenterId: null,
//           departmentId: null,
//           debit: 0,
//           credit: 0,
//           notes: '',
//           createdBy: userData?.userId || 0,
//           analyticTags: null,
//           taxId: null,
//           resPartnerId: null,
//         },
//       ])
//     }
//   }, [entries.length, form, userData])

//   // ─── fetchClosingBalance: same fix ───────────────────────────────────────────
//   const fetchClosingBalance = async (accountId: number, index: number) => {
//     if (!accountId || !selectedCompanyId) return
//     try {
//       const response = await getAccountClosingBalance(
//         accountId,
//         selectedCompanyId,
//         token
//       )
//       if (response?.data?.balance !== undefined) {
//         setAccountBalances((prev) => ({
//           ...prev,
//           [index]: response.data!.balance,
//         }))
//       }
//     } catch (err) {
//       console.error('[fetchClosingBalance] API call threw an error:', err)
//     }
//   }

//   const getRemainingBalance = (currentEntries: typeof entries) => {
//     const totalDebits = currentEntries.reduce(
//       (sum, e) => sum + (e.debit || 0),
//       0
//     )
//     const totalCredits = currentEntries.reduce(
//       (sum, e) => sum + (e.credit || 0),
//       0
//     )
//     return Number((totalDebits - totalCredits).toFixed(2))
//   }

//   const handleDebitChange = (index: number, value: string) => {
//     const updatedEntries = entries.map((e) => ({ ...e }))
//     const newDebit = value === '' ? 0 : Number(value)

//     updatedEntries[index].debit = newDebit
//     updatedEntries[index].credit = 0

//     updatedEntries.forEach((entry, i) => {
//       form.setValue(`journalDetails.${i}.debit`, entry.debit)
//       form.setValue(`journalDetails.${i}.credit`, entry.credit)
//     })
//     form.setValue('journalDetails', updatedEntries)
//   }

//   const handleCreditChange = (index: number, value: string) => {
//     const updatedEntries = entries.map((e) => ({ ...e }))
//     const newCredit = value === '' ? 0 : Number(value)

//     updatedEntries[index].credit = newCredit
//     updatedEntries[index].debit = 0

//     updatedEntries.forEach((entry, i) => {
//       form.setValue(`journalDetails.${i}.debit`, entry.debit)
//       form.setValue(`journalDetails.${i}.credit`, entry.credit)
//     })
//     form.setValue('journalDetails', updatedEntries)
//   }

//   const addEntry = () => {
//     const currentEntries = entries.map((e) => ({ ...e }))
//     const remaining = getRemainingBalance(currentEntries)

//     const newEntry = {
//       accountId: 0,
//       costCenterId: null,
//       departmentId: null,
//       debit: remaining < 0 ? Math.abs(remaining) : 0,
//       credit: remaining > 0 ? remaining : 0,
//       notes: '',
//       createdBy: userData?.userId || 0,
//       analyticTags: null,
//       taxId: null,
//       resPartnerId: null,
//     }

//     const newEntries = [...currentEntries, newEntry]
//     form.setValue('journalDetails', newEntries)

//     const newIndex = newEntries.length - 1
//     form.setValue(`journalDetails.${newIndex}.debit`, newEntry.debit)
//     form.setValue(`journalDetails.${newIndex}.credit`, newEntry.credit)
//   }

//   const calculateTotals = () => {
//     return entries.reduce(
//       (totals, entry) => {
//         totals.debit += entry.debit
//         totals.credit += entry.credit
//         return totals
//       },
//       { debit: 0, credit: 0 }
//     )
//   }

//   const totals = calculateTotals()

//   return (
//     <div>
//       {!selectedCompanyId && (
//         <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-md text-yellow-800">
//           ⚠️ Please select a company first to see available transactions
//         </div>
//       )}
//       <div className="space-y-4 border pb-4 mb-4 rounded-md shadow-md">
//         <div className="grid grid-cols-[1fr,1fr,1fr,1fr,1fr,1fr,1fr,1fr,auto] gap-2 items-center text-sm font-medium border-b p-4 bg-slate-200 shadow-md">
//           <div>Account Name</div>
//           <div>Cost Center</div>
//           <div>Unit</div>
//           <div>Employee</div>
//           <div>Partner Name</div>
//           <div>Debit</div>
//           <div>Credit</div>
//           <div>Notes</div>
//           <div>Action</div>
//         </div>
//         {entries.map((_, index) => {
//           const selectedAccountId = form.watch(
//             `journalDetails.${index}.accountId`
//           )
//           const selectedAccount = companyFilteredAccounts.find(
//             (account) => account.accountId === selectedAccountId
//           )
//           const isPartnerFieldEnabled = selectedAccount?.withholdingTax === true
//           const hasBalance = accountBalances[index] !== undefined

//           return (
//             <div
//               key={index}
//               className="grid grid-cols-[1fr,1fr,1fr,1fr,1fr,1fr,1fr,1fr,auto] gap-2 items-center px-4"
//             >
//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.accountId`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <div className="flex flex-col mt-5">
//                       <CustomCombobox
//                         items={companyFilteredAccounts
//                           .filter((account) => account.isActive)
//                           .map((account) => ({
//                             id: account.accountId,
//                             name: account.name,
//                           }))}
//                         value={
//                           field.value
//                             ? {
//                                 id: field.value,
//                                 name:
//                                   companyFilteredAccounts.find(
//                                     (account) =>
//                                       account.accountId === field.value
//                                   )?.name || '',
//                               }
//                             : null
//                         }
//                         onChange={(selectedItem) => {
//                           const newAccountId = selectedItem?.id || null
//                           field.onChange(newAccountId)

//                           if (newAccountId) {
//                             fetchClosingBalance(Number(newAccountId), index)

//                             const newAccount = companyFilteredAccounts.find(
//                               (account) => account.accountId === newAccountId
//                             )
//                             if (!newAccount?.withholdingTax) {
//                               form.setValue(
//                                 `journalDetails.${index}.resPartnerId`,
//                                 null
//                               )
//                             }
//                           } else {
//                             setAccountBalances((prev) => {
//                               const updated = { ...prev }
//                               delete updated[index]
//                               return updated
//                             })
//                             form.setValue(
//                               `journalDetails.${index}.resPartnerId`,
//                               null
//                             )
//                           }
//                         }}
//                         placeholder={
//                           !selectedCompanyId
//                             ? 'Select company first'
//                             : companyFilteredAccounts.length === 0
//                               ? 'No accounts for this company'
//                               : 'Select an account'
//                         }
//                         disabled={
//                           !selectedCompanyId ||
//                           companyFilteredAccounts.length === 0
//                         }
//                       />

//                       <div className="min-h-[18px] px-1 mt-0.5">
//                         {hasBalance && (
//                           <p className="flex items-center gap-1">
//                             <span className="text-[10px] text-black font-bold">
//                               Balance:
//                             </span>
//                             <span
//                               className={`text-[11px] font-semibold tabular-nums ${
//                                 accountBalances[index] > 0
//                                   ? 'text-emerald-600'
//                                   : accountBalances[index] < 0
//                                     ? 'text-red-500'
//                                     : 'text-slate-400'
//                               }`}
//                             >
//                               {formatIndianNumber(accountBalances[index] || 0)}
//                             </span>
//                           </p>
//                         )}
//                       </div>
//                     </div>
//                     <FormMessage />
//                   </FormItem>
//                 )}
//               />

//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.costCenterId`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <FormControl>
//                       <CustomCombobox
//                         items={costCenters
//                           .filter((center) => center.isActive)
//                           .map((center) => ({
//                             id: center.costCenterId.toString(),
//                             name: center.costCenterName || 'Unnamed Cost Center',
//                           }))}
//                         value={
//                           field.value
//                             ? {
//                                 id: field.value.toString(),
//                                 name:
//                                   costCenters.find(
//                                     (c) => c.costCenterId === field.value
//                                   )?.costCenterName || '',
//                               }
//                             : null
//                         }
//                         onChange={(value) =>
//                           field.onChange(
//                             value ? Number.parseInt(value.id, 10) : null
//                           )
//                         }
//                         placeholder="Select cost center"
//                       />
//                     </FormControl>
//                   </FormItem>
//                 )}
//               />

//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.departmentId`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <FormControl>
//                       <CustomCombobox
//                         items={departments
//                           .filter(
//                             (department) =>
//                               department.isActive &&
//                               department.companyCode === selectedCompanyId
//                           )
//                           .map((department) => ({
//                             id: department.departmentID.toString(),
//                             name: department.departmentName || 'Unnamed Department',
//                           }))}
//                         value={
//                           field.value
//                             ? {
//                                 id: field.value.toString(),
//                                 name:
//                                   departments.find(
//                                     (d) => d.departmentID === field.value
//                                   )?.departmentName || '',
//                               }
//                             : null
//                         }
//                         onChange={(value) =>
//                           field.onChange(
//                             value ? Number.parseInt(value.id, 10) : null
//                           )
//                         }
//                         placeholder={
//                           !isCompanySelected
//                             ? 'Select company first'
//                             : departments.filter(
//                                   (d) => d.companyCode === selectedCompanyId
//                                 ).length === 0
//                               ? 'No departments for this company'
//                               : 'Select a department'
//                         }
//                         disabled={
//                           !isCompanySelected ||
//                           departments.filter(
//                             (d) => d.companyCode === selectedCompanyId
//                           ).length === 0
//                         }
//                       />
//                     </FormControl>
//                   </FormItem>
//                 )}
//               />

//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.employeeId`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <FormControl>
//                       <CustomCombobox
//                         items={employees.map((employee) => ({
//                           id: employee.id.toString(),
//                           name: `${employee.employeeName} (${employee.employeeId}) (${employee.employeeType})`,
//                         }))}
//                         value={
//                           field.value
//                             ? {
//                                 id: field.value.toString(),
//                                 name:
//                                   employees.find((e) => e.id === field.value)
//                                     ?.employeeName || '',
//                               }
//                             : null
//                         }
//                         onChange={(value) =>
//                           field.onChange(
//                             value ? Number.parseInt(value.id, 10) : null
//                           )
//                         }
//                         placeholder="Select an employee"
//                       />
//                     </FormControl>
//                   </FormItem>
//                 )}
//               />

//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.resPartnerId`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <FormControl>
//                       <div
//                         className={`${!isPartnerFieldEnabled ? 'cursor-not-allowed' : ''}`}
//                       >
//                         <CustomComboboxWithApi
//                           items={partners.map((partner) => ({
//                             id: partner.id.toString(),
//                             name: partner.name || '',
//                           }))}
//                           value={
//                             field.value
//                               ? (partners.find(
//                                   (p) => p.id === Number(field.value)
//                                 ) ?? {
//                                   id: field.value,
//                                   name: partnerValue?.name || '',
//                                 })
//                               : null
//                           }
//                           onChange={(item) => {
//                             field.onChange(
//                               item ? Number.parseInt(String(item.id)) : null
//                             )
//                           }}
//                           placeholder="Select partner"
//                           searchFunction={searchPartners}
//                           fetchByIdFunction={async (id) => {
//                             const numericId: number =
//                               typeof id === 'string' && /^\d+$/.test(id)
//                                 ? parseInt(id, 10)
//                                 : (id as number)
//                             const partner = await getPartnerById(numericId, token)
//                             return partner?.data
//                               ? {
//                                   id: partner.data.id.toString(),
//                                   name: partner.data.name ?? '',
//                                 }
//                               : null
//                           }}
//                         />
//                       </div>
//                     </FormControl>
//                     <FormMessage />
//                   </FormItem>
//                 )}
//               />

//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.debit`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <FormControl>
//                       <Input
//                         type="number"
//                         {...field}
//                         value={field.value === 0 ? '' : field.value}
//                         onChange={(e) => handleDebitChange(index, e.target.value)}
//                         onWheel={(e) => (e.target as HTMLInputElement).blur()}
//                         onKeyDown={(e) => {
//                           if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
//                             e.preventDefault()
//                           }
//                         }}
//                         className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
//                       />
//                     </FormControl>
//                     <FormMessage />
//                   </FormItem>
//                 )}
//               />

//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.credit`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <FormControl>
//                       <Input
//                         type="number"
//                         {...field}
//                         value={field.value === 0 ? '' : field.value}
//                         onChange={(e) => handleCreditChange(index, e.target.value)}
//                         onWheel={(e) => (e.target as HTMLInputElement).blur()}
//                         onKeyDown={(e) => {
//                           if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
//                             e.preventDefault()
//                           }
//                         }}
//                         className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
//                       />
//                     </FormControl>
//                     <FormMessage />
//                   </FormItem>
//                 )}
//               />

//               <FormField
//                 control={form.control}
//                 name={`journalDetails.${index}.notes`}
//                 render={({ field }) => (
//                   <FormItem>
//                     <FormControl>
//                       <Input {...field} value={field.value || ''} />
//                     </FormControl>
//                     <FormMessage />
//                   </FormItem>
//                 )}
//               />

//               <div>
//                 <Button
//                   type="button"
//                   variant="outline"
//                   size="icon"
//                   onClick={() => onRemoveEntry(index)}
//                   disabled={entries.length <= 2}
//                 >
//                   <Trash2 className="w-10 h-10" />
//                 </Button>
//               </div>
//             </div>
//           )
//         })}
//       </div>
//       {!isEdit && (
//         <Button type="button" variant="outline" onClick={addEntry}>
//           Add Another
//         </Button>
//       )}
//       <div className="flex justify-between items-center pt-4">
//         <div>
//           <p>Total Debit: {totals.debit.toFixed(2)}</p>
//           <p>Total Credit: {totals.credit.toFixed(2)}</p>
//         </div>
//       </div>
//     </div>
//   )
// }


