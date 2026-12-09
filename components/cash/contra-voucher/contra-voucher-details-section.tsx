'use client'

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react'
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
  JournalEntryWithDetails,
  BankAccount,
  AccountsHead,
} from '@/utils/type'
import { toast } from '@/hooks/use-toast'
import { CustomCombobox } from '@/utils/custom-combobox'
import { tokenAtom, useInitializeUser, userDataAtom } from '@/utils/user'
import { useAtom } from 'jotai'
import {
  getAllBankAccounts,
  getAllChartOfAccounts,
} from '@/api/common-shared-api'
import { getAccountClosingBalance } from '@/api/chart-of-accounts-api'
import { formatIndianNumber } from '@/utils/Formatindiannumber'

interface ContraVoucherDetailsSectionProps {
  form: UseFormReturn<JournalEntryWithDetails>
  onRemoveEntry: (index: number) => void
  isEdit?: boolean
}

export function ContraVoucherDetailsSection({
  form,
  onRemoveEntry,
  isEdit = false,
}: ContraVoucherDetailsSectionProps) {
  useInitializeUser()
  const [userData] = useAtom(userDataAtom)
  const [token] = useAtom(tokenAtom)

  const [accounts, setAccounts] = useState<BankAccount[]>([])
  const [chartOfAccounts, setChartOfAccounts] = useState<AccountsHead[]>([])
  const [cashCoa, setCashCoa] = React.useState<AccountsHead[]>([])
  const [disabledStates, setDisabledStates] = useState<
    Record<number, { bank: boolean; account: boolean }>
  >({})
  const [userId, setUserId] = useState<number>()

  // Closing balance state: keyed by row index
  const [accountBalances, setAccountBalances] = useState<Record<number, number>>({})

  // auto যোগ হওয়া row এর index (user ওই row তে amount না লেখা পর্যন্ত)
  const autoRowRef = useRef<number | null>(null)

  const selectedCompanyId = form.watch('journalEntry.companyId')

  const filteredBankAccounts = useMemo(() => {
    if (!selectedCompanyId) return []
    return accounts.filter(
      (account) => account.isActive && account.companyId === selectedCompanyId
    )
  }, [accounts, selectedCompanyId])

  React.useEffect(() => {
    if (userData) setUserId(userData.userId)
  }, [userData])

  const entries = form.watch('journalDetails')

  useEffect(() => {
    if (selectedCompanyId) {
      const currentEntries = form.getValues('journalDetails')
      const updatedEntries = currentEntries.map((entry) => ({
        ...entry,
        bankaccountid: 0,
      }))
      form.setValue('journalDetails', updatedEntries)

      setDisabledStates((prev) => {
        const newStates = { ...prev }
        Object.keys(newStates).forEach((key) => {
          newStates[Number(key)] = { ...newStates[Number(key)], bank: false }
        })
        return newStates
      })

      // Clear all balances when company changes
      setAccountBalances({})
    }
  }, [selectedCompanyId, form])

  useEffect(() => {
    if (entries.length === 0) {
      form.setValue('journalDetails', [
        {
          bankaccountid: 0,
          accountId: 0,
          debit: 0,
          credit: 0,
          notes: '',
          createdBy: 0,
          analyticTags: null,
          taxId: null,
        },
      ])
    }
  }, [entries.length, form])

  const fetchChartOfAccounts = useCallback(async () => {
    const response = await getAllChartOfAccounts(token)
    if (response.error || !response.data) {
      toast({
        title: 'Error',
        description: response.error?.message || 'Failed to fetch Chart of Accounts',
      })
    } else {
      setChartOfAccounts(response.data)
    }
  }, [token])

  React.useEffect(() => {
    const isCashCoa = chartOfAccounts?.filter((account) => account.isCash === true)
    setCashCoa(isCashCoa || [])
  }, [chartOfAccounts])

  const fetchBankAccounts = useCallback(async () => {
    const response = await getAllBankAccounts(token)
    if (response.error || !response.data) {
      toast({
        title: 'Error',
        description: response.error?.message || 'Failed to fetch Bank Accounts',
      })
    } else {
      setAccounts(response.data)
    }
  }, [token])

  const glAccountIdToChartName = useMemo(() => {
    const map: Record<number, { name: string; id: number }> = {}
    chartOfAccounts.forEach((account) => {
      map[account.accountId] = { name: account.name, id: account.accountId }
    })
    return map
  }, [chartOfAccounts])

  useEffect(() => {
    fetchChartOfAccounts()
    fetchBankAccounts()
  }, [fetchBankAccounts, fetchChartOfAccounts])

  // Fetch and store the closing balance for a given account + row index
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

  const updateDisabledStates = (
    index: number,
    field: 'bank' | 'account',
    value: boolean
  ) => {
    setDisabledStates((prev) => ({
      ...prev,
      [index]: { ...prev[index], [field]: value },
    }))
  }

  const handleBankAccountChange = (index: number, bankAccountId: number) => {
    const selectedBank = filteredBankAccounts.find(
      (account) => account.id === bankAccountId
    )
    const glAccountId = selectedBank?.glAccountId

    if (glAccountId && glAccountIdToChartName[glAccountId]) {
      const { id } = glAccountIdToChartName[glAccountId]
      form.setValue(`journalDetails.${index}.accountId`, id)
      updateDisabledStates(index, 'account', true)
      // Fetch closing balance for the auto-set GL account
      fetchClosingBalance(id, index)
    } else {
      updateDisabledStates(index, 'account', false)
      // Clear balance if no GL account linked
      setAccountBalances((prev) => {
        const updated = { ...prev }
        delete updated[index]
        return updated
      })
    }
  }

  const handleAccountNameChange = (index: number, accountId: number) => {
    const accountName = chartOfAccounts.find(
      (account) => account.accountId === accountId
    )?.name
    form.setValue(`journalDetails.${index}.accountId`, accountId)

    if (accountId) {
      fetchClosingBalance(accountId, index)
    } else {
      setAccountBalances((prev) => {
        const updated = { ...prev }
        delete updated[index]
        return updated
      })
    }

    if (accountName?.toLowerCase() === 'cash in hand') {
      updateDisabledStates(index, 'bank', true)
    } else {
      updateDisabledStates(index, 'bank', false)
    }
  }

  /**
   * Core formula:
   *   remaining = totalDebits - totalCredits (across ALL rows)
   *
   * positive → debits exceed credits → new row pre-fills credit
   * negative → credits exceed debits → new row pre-fills debit
   */
  const getRemainingBalance = (currentEntries: typeof entries) => {
    const totalDebits = currentEntries.reduce((sum, e) => sum + (e.debit || 0), 0)
    const totalCredits = currentEntries.reduce((sum, e) => sum + (e.credit || 0), 0)
    return Number((totalDebits - totalCredits).toFixed(2))
  }

  const createEntry = (currentEntries: typeof entries) => {
    // remaining > 0 → debits exceed credits → pre-fill credit
    // remaining < 0 → credits exceed debits → pre-fill debit
    const remaining = getRemainingBalance(currentEntries)

    return {
      bankaccountid: 0,
      accountId: cashCoa[0]?.accountId || 0,
      debit: remaining < 0 ? Math.abs(remaining) : 0,
      credit: remaining > 0 ? remaining : 0,
      notes: '',
      createdBy: userData?.userId || 0,
      analyticTags: null,
      taxId: null,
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

    // A row is either debit OR credit
    updatedEntries[index].debit = side === 'debit' ? amount : 0
    updatedEntries[index].credit = side === 'credit' ? amount : 0

    // user নিজে এই row তে লিখলে এটা আর auto row না
    if (autoRowRef.current === index) autoRowRef.current = null

    let addedIndex: number | null = null

    if (!isEdit) {
      const lastIndex = updatedEntries.length - 1

      if (index === lastIndex && amount > 0) {
        // শেষ row তে amount → নতুন row (বাকি balance সহ)
        updatedEntries.push(createEntry(updatedEntries))
        addedIndex = lastIndex + 1
        autoRowRef.current = addedIndex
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

    if (addedIndex !== null) {
      const newIndex = addedIndex
      setDisabledStates((prev) => ({
        ...prev,
        [newIndex]: { bank: false, account: false },
      }))
      // Fetch balance for the pre-set cashCoa account on new row
      if (cashCoa[0]?.accountId) {
        fetchClosingBalance(cashCoa[0].accountId, newIndex)
      }
    }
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

  // row remove হলে নিচের row গুলোর balance / disabled state এক ধাপ উপরে আসবে
  const shiftAfterRemove = <T,>(prev: Record<number, T>, index: number) => {
    const updated: Record<number, T> = {}
    Object.entries(prev).forEach(([key, item]) => {
      const i = Number(key)
      if (i < index) updated[i] = item as T
      if (i > index) updated[i - 1] = item as T
    })
    return updated
  }

  const handleRemoveEntry = (index: number) => {
    autoRowRef.current = null
    onRemoveEntry(index)
    setAccountBalances((prev) => shiftAfterRemove(prev, index))
    setDisabledStates((prev) => shiftAfterRemove(prev, index))
  }

  return (
    <div>
      <div className="space-y-4 border pb-4 mb-4 rounded-md shadow-md">
        <div className="grid grid-cols-[1fr,1fr,1fr,1fr,1fr,auto] gap-2 items-center text-sm font-medium border-b p-4 bg-slate-200 shadow-md">
          <div>Bank Account</div>
          <div>Account Name</div>
          <div>Debit</div>
          <div>Credit</div>
          <div>Notes</div>
          <div>Action</div>
        </div>

        {entries.map((entry, index) => {
          // Derived flag for whether a closing balance exists for this row
          const hasBalance =
            !!entry.accountId && accountBalances[index] !== undefined

          return (
            <div
              key={index}
              className="grid grid-cols-[1fr,1fr,1fr,1fr,1fr,auto] gap-2 items-center px-4"
            >
              <FormField
                control={form.control}
                name={`journalDetails.${index}.bankaccountid`}
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <CustomCombobox
                      items={filteredBankAccounts.map((account) => ({
                        id: account.id,
                        name: `${account.bankName}-${account.accountName} - ${account.accountNumber}`,
                      }))}
                      value={
                        field.value && selectedCompanyId
                          ? {
                              id: field.value,
                              name:
                                (() => {
                                  const found = filteredBankAccounts.find(
                                    (account) => Number(account.id) === Number(field.value)
                                  )
                                  return found
                                    ? `${found.bankName}-${found.accountName} - ${found.accountNumber}`
                                    : ''
                                })(),
                            }
                          : null
                      }
                      onChange={(selectedItem) => {
                        const selectedId = selectedItem?.id || null
                        field.onChange(selectedId)
                        if (selectedId !== null) {
                          handleBankAccountChange(index, selectedId)
                        }
                      }}
                      placeholder={
                        selectedCompanyId ? 'Select a Bank Account' : 'Select company first'
                      }
                      disabled={
                        !selectedCompanyId ||
                        filteredBankAccounts.length === 0 ||
                        disabledStates[index]?.bank
                      }
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name={`journalDetails.${index}.accountId`}
                render={({ field }) => (
                  <FormItem>
                    <div className="flex flex-col mt-5">
                      <CustomCombobox
                        items={chartOfAccounts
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
                                  chartOfAccounts.find(
                                    (account) => account.accountId === field.value
                                  )?.name || '',
                              }
                            : null
                        }
                        onChange={(selectedItem) => {
                          const value = selectedItem?.id || null
                          field.onChange(Number(value))
                          handleAccountNameChange(index, Number(value))
                        }}
                        placeholder="Select an Account"
                        disabled={disabledStates[index]?.account}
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
                    onClick={() => handleRemoveEntry(index)}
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
                      onClick={() => handleRemoveEntry(index)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )
                )}
              </div>
            </div>
          )
        })}

        <div className="mt-4 flex justify-between gap-2 items-center px-4">
          <div>
            <p>Total Debit: {totals.debit.toFixed(2)}</p>
            <p>Total Credit: {totals.credit.toFixed(2)}</p>
          </div>
        </div>
      </div>

      {/* Master notes — Save button গুলোর উপরে */}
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
  )
}



