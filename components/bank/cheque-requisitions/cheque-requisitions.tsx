'use client'

import * as React from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import {
  Plus,
  Edit,
  ArrowUpDown,
  Search,
  Check,
  X,
  Trash2,
  Send,
} from 'lucide-react'
import { format } from 'date-fns'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableHeader,
} from '@/components/ui/table'
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  createChequeRequisition,
  editChequeRequisition,
  getAllChequeRequisitions,
  approveChequeRequisition,
  rejectChequeRequisition,
  deleteChequeRequisition,
  markAsPostChequeRequisition, // <-- Added the new API
} from '@/api/cheque-requisitions-api'
import { useToast } from '@/hooks/use-toast'
import { type GetChequeRequisitionType, type AccountsHead } from '@/utils/type'
import { tokenAtom, useInitializeUser, userDataAtom } from '@/utils/user'
import { useAtom } from 'jotai'
import {
  getAllChartOfAccounts,
  getAllCompanies,
  getAllResPartners,
} from '@/api/common-shared-api'
import { GetUsersByRoles } from '@/api/user-list-api'
import { useRouter } from 'next/navigation'
import { CustomCombobox } from '@/utils/custom-combobox'
import type { CompanyData } from '@/api/create-user-api'
import { formatIndianNumber } from '@/utils/Formatindiannumber'

// ─── Local form schema ────────────────────────────────────────────────────────

const chequeRequisitionFormSchema = z.object({
  accountHeadId: z.number().int().positive(),
  companyId: z.number().int().positive(),
  vendorId: z.number().int().positive(),
  billingMonth: z.string().max(20).nullable(),
  billNumber: z.string().min(1).max(50),
  billDate: z.coerce.date(),
  amount: z.string().min(1),
  maturityDate: z.preprocess(
    (v) => (v === '' || v == null ? null : v),
    z.coerce.date().nullable()
  ).optional(),
  requisionFrom: z.number().int().positive(),
  rechequeedBy: z.number().int().positive().optional(),
  remarks: z.string().max(255).optional(),
  updatedBy: z.number().int().positive().optional(),
})

type ChequeRequisitionForm = z.infer<typeof chequeRequisitionFormSchema>

// ─── Sort types ───────────────────────────────────────────────────────────────

type SortColumn =
  | 'billNumber'
  | 'billingMonth'
  | 'vendorName'
  | 'accountHeadName'
  | 'companyName'
  | 'amount'
  | 'billDate'
  | 'maturityDate'
  | 'isApproved'
  | 'isRejected'
  | 'isDraft'

type SortDirection = 'asc' | 'desc'

export default function ChequeRequisitions() {
  // userData / token
  useInitializeUser()
  const [userData] = useAtom(userDataAtom)
  const [token] = useAtom(tokenAtom)
  const router = useRouter()

  // State
  const [requisitions, setRequisitions] = React.useState<
    GetChequeRequisitionType[]
  >([])
  const [isDialogOpen, setIsDialogOpen] = React.useState(false)
  const [editingRequisition, setEditingRequisition] =
    React.useState<GetChequeRequisitionType | null>(null)
  const [userId, setUserId] = React.useState<number | undefined>()
  const { toast } = useToast()
  const [glAccounts, setGlAccounts] = React.useState<AccountsHead[]>([])
  const [vendors, setVendors] = React.useState<{ id: number; name: string }[]>(
    []
  )
  const [companies, setCompanies] = React.useState<CompanyData[]>([])
  const [users, setUsers] = React.useState<
    { userId: number; username: string }[]
  >([])
  const [sortColumn, setSortColumn] = React.useState<SortColumn>('billNumber')
  const [sortDirection, setSortDirection] = React.useState<SortDirection>('asc')
  const [currentPage, setCurrentPage] = React.useState(1)
  const [searchTerm, setSearchTerm] = React.useState('')
  const [itemsPerPage, setItemsPerPage] = React.useState(10)

  // Reset to page 1 when search term changes
  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm])

  React.useEffect(() => {
    const checkUserData = () => {
      const storedUserData = localStorage.getItem('currentUser')
      const storedToken = localStorage.getItem('authToken')
      if (!storedUserData || !storedToken) {
        router.push('/')
        return
      }
    }
    checkUserData()
    if (userData) {
      setUserId(userData?.userId)
    }
  }, [userData, router])

  const form = useForm<ChequeRequisitionForm>({
    resolver: zodResolver(chequeRequisitionFormSchema),
    defaultValues: {
      accountHeadId: 0,
      companyId: 0,
      vendorId: 0,
      billingMonth: '',
      billNumber: '',
      billDate: new Date(),
      amount: '',
      maturityDate: undefined,
      requisionFrom: userId ?? 0,
      rechequeedBy: undefined,
      remarks: '',
    },
  })

  // ─── Fetchers ───────────────────────────────────────────────────────────────

  const fetchRequisitions = React.useCallback(async () => {
    if (!token) return
    const fetched = await getAllChequeRequisitions(token)
    if (fetched?.error?.status === 401) {
      router.push('/unauthorized-access')
      return
    } else if (fetched.error || !fetched.data) {
      console.error('Error getting cheque requisitions:', fetched.error)
      toast({
        title: 'Error',
        description:
          fetched.error?.message || 'Failed to get cheque requisitions',
      })
    } else {
      setRequisitions(fetched.data)
    }
  }, [toast, router, token])

  const fetchGlAccounts = React.useCallback(async () => {
    if (!token) return
    const fetchedGlAccounts = await getAllChartOfAccounts(token)
    if (fetchedGlAccounts?.error?.status === 401) {
      router.push('/unauthorized-access')
      return
    } else if (fetchedGlAccounts.error || !fetchedGlAccounts.data) {
      console.error('Error getting chart of accounts:', fetchedGlAccounts.error)
      toast({
        title: 'Error',
        description:
          fetchedGlAccounts.error?.message || 'Failed to get chart of accounts',
      })
    } else {
      setGlAccounts(fetchedGlAccounts.data)
    }
  }, [toast, router, token])

  const fetchAllCompanies = React.useCallback(async () => {
    if (!token) return
    const fetchedCompanies = await getAllCompanies(token)
    if (fetchedCompanies?.error?.status === 401) {
      router.push('/unauthorized-access')
      return
    } else if (fetchedCompanies.error || !fetchedCompanies.data) {
      console.error('Error getting company:', fetchedCompanies.error)
      toast({
        title: 'Error',
        description: fetchedCompanies.error?.message || 'Failed to get company',
      })
    } else {
      setCompanies(
        (fetchedCompanies.data ?? [])
          .filter(
            (c: any) =>
              typeof c.companyId === 'number' &&
              typeof c.companyName === 'string'
          )
          .map((c: any) => ({
            companyId: c.companyId ?? 0,
            companyName: c.companyName,
          }))
      )
    }
  }, [token, router, toast])

  const fetchVendors = React.useCallback(async () => {
    if (!token) return
    const data = await getAllResPartners(token)

    if (data?.error?.status === 401) {
      router.push('/unauthorized-access')
      return
    }

    if (data.error || !data.data) {
      console.error('Error getting res partners:', data.error)
    } else {
      const uniqueVendors = new Map()
      data.data.forEach((v: any) => {
        const id = Number(v.id ?? v.partnerId)
        if (id && !uniqueVendors.has(id)) {
          uniqueVendors.set(id, { id, name: v.name || 'Unnamed Vendor' })
        }
      })
      setVendors(Array.from(uniqueVendors.values()))
    }
  }, [token, router])

  const fetchUsers = React.useCallback(async () => {
    if (!token) return
    const data = await GetUsersByRoles(token)

    if (data?.error?.status === 401) {
      router.push('/unauthorized-access')
      return
    } else if (data.error || !data.data) {
      console.error('Error getting users:', data.error)
      toast({
        variant: 'destructive',
        title: 'Error',
        description: data.error?.message || 'Failed to get users',
      })
    } else {
      const normalized = (data.data as any[]).map((u: any) => ({
        userId: Number(u.userId ?? u.id ?? u.user_id ?? 0),
        username:
          u.username ??
          u.userName ??
          u.name ??
          u.fullName ??
          u.email ??
          `User ${u.userId ?? u.id ?? ''}`,
      }))

      const uniqueUsersMap = new Map()
      for (const user of normalized) {
        if (Number.isFinite(user.userId) && user.userId > 0) {
          if (!uniqueUsersMap.has(user.userId)) {
            uniqueUsersMap.set(user.userId, user)
          }
        }
      }

      setUsers(Array.from(uniqueUsersMap.values()))
    }
  }, [token, router, toast])

  React.useEffect(() => {
    fetchRequisitions()
    fetchGlAccounts()
    fetchAllCompanies()
    fetchVendors()
    fetchUsers()
  }, [
    fetchRequisitions,
    fetchGlAccounts,
    fetchAllCompanies,
    fetchVendors,
    fetchUsers,
  ])

  // ─── Form reset on edit / create ────────────────────────────────────────────

  React.useEffect(() => {
    if (editingRequisition) {
      form.reset({
        accountHeadId: editingRequisition.accountHeadId,
        companyId: editingRequisition.companyId,
        vendorId: editingRequisition.vendorId,
        billingMonth: editingRequisition.billingMonth ?? '',
        billNumber: editingRequisition.billNumber,
        billDate: new Date(editingRequisition.billDate),
        amount: String(editingRequisition.amount),
        maturityDate: editingRequisition.maturityDate
          ? new Date(editingRequisition.maturityDate)
          : undefined,
        requisionFrom: editingRequisition.requisionFrom,
        rechequeedBy: editingRequisition.rechequeedBy ?? undefined,
        remarks: editingRequisition.remarks || '',
        updatedBy: userId,
      })
    } else {
      form.reset({
        accountHeadId: 0,
        companyId: 0,
        vendorId: 0,
        billingMonth: '',
        billNumber: '',
        billDate: new Date(),
        amount: '',
        maturityDate: undefined,
        requisionFrom: userId ?? 0,
        rechequeedBy: undefined,
        remarks: '',
      })
    }
  }, [editingRequisition, form, userId])

  // ─── Submit ─────────────────────────────────────────────────────────────────

  async function onSubmit(values: ChequeRequisitionForm) {
    if (editingRequisition) {
      const response = await editChequeRequisition(
        editingRequisition.chequerequisitionId,
        {
          ...values,
          maturityDate: values.maturityDate ?? null,
          remarks: values.remarks ?? null,
          updatedBy: userId!,
        },
        token
      )
      if (response.error || !response.data) {
        toast({
          title: 'Error',
          description:
            response.error?.message || 'Failed to edit cheque requisition',
        })
      } else {
        toast({
          title: 'Success',
          description: 'Cheque requisition updated successfully',
        })
        form.reset()
        fetchRequisitions()
      }
    } else {
      const response = await createChequeRequisition(
        {
          ...values,
          maturityDate: values.maturityDate ?? null,
          remarks: values.remarks ?? null,
          createdBy: userId!,
        },
        token
      )
      if (response.error || !response.data) {
        toast({
          title: 'Error',
          description:
            response.error?.message || 'Failed to create cheque requisition',
        })
      } else {
        toast({
          title: 'Success',
          description: 'Cheque requisition created successfully',
        })
        form.reset()
        fetchRequisitions()
        setCurrentPage(1)
      }
    }
    setIsDialogOpen(false)
    setEditingRequisition(null)
  }

  // ─── Row actions ────────────────────────────────────────────────────────────

  function handleEdit(requisition: GetChequeRequisitionType) {
    setEditingRequisition(requisition)
    setIsDialogOpen(true)
  }

  async function handlePost(requisition: GetChequeRequisitionType) {
    if (!userId) return
    const response = await markAsPostChequeRequisition(
      requisition.chequerequisitionId,
      { updatedBy: userId },
      token
    )
    console.log('api hit')
    if (response.error || !response.data) {
      toast({
        title: 'Error',
        description: response.error?.message || 'Failed to post',
      })
    } else {
      toast({
        title: 'Success',
        description: 'Requisition posted successfully',
      })
      fetchRequisitions()
    }
  }

  async function handleDelete(id: number) {
    const response = await deleteChequeRequisition(id, token)
    if (response.error) {
      toast({
        title: 'Error',
        description: response.error?.message || 'Failed to delete',
      })
    } else {
      toast({ title: 'Success', description: 'Requisition deleted' })
      fetchRequisitions()
    }
  }

  async function handleApprove(requisition: GetChequeRequisitionType) {
    if (!userId) return

    // 1. Approve the requisition
    const response = await approveChequeRequisition(
      requisition.chequerequisitionId,
      { rechequeedBy: userId },
      token
    )

    if (response.error || !response.data) {
      toast({
        title: 'Error',
        description: response.error?.message || 'Failed to approve',
      })
    } else {
      toast({ title: 'Success', description: 'Cheque requisition approved' })

      // 2. Prepare the prefill data
      const prefillData = {
        companyId: requisition.companyId,
        accountHeadId: requisition.accountHeadId, // Expense/Debit Account
        vendorId: requisition.vendorId,
        vendorName: requisition.vendorName || '',
        amount: Number(requisition.amount),
        notes: `Approved from Cheque Requisition #${requisition.chequerequisitionId}`,
        date: new Date().toISOString().split('T')[0],
      }

      // 3. Encode and redirect
      const query = new URLSearchParams({
        prefill: JSON.stringify(prefillData),
      }).toString()

      router.push(`/bank/bank-vouchers?${query}`)
    }
  }

  async function handleReject(requisition: GetChequeRequisitionType) {
    if (!userId) return
    const response = await rejectChequeRequisition(
      requisition.chequerequisitionId,
      { rechequeedBy: userId },
      token
    )
    if (response.error || !response.data) {
      toast({
        title: 'Error',
        description: response.error?.message || 'Failed to reject',
      })
    } else {
      toast({ title: 'Success', description: 'Cheque requisition rejected' })
      fetchRequisitions()
    }
  }

  // ─── Filtering / sorting / pagination ───────────────────────────────────────

  const filteredRequisitions = React.useMemo(() => {
    if (!searchTerm) return requisitions
    return requisitions.filter((r) => {
      return (
        r.billNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.billingMonth?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.vendorName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.accountHeadName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.companyName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.amount?.toString().includes(searchTerm)
      )
    })
  }, [requisitions, searchTerm])

  const sortedRequisitions = React.useMemo(() => {
    const sorted = [...filteredRequisitions]
    sorted.sort((a, b) => {
      if (sortColumn === 'amount') {
        return sortDirection === 'asc'
          ? Number(a.amount) - Number(b.amount)
          : Number(b.amount) - Number(a.amount)
      }
      if (
        sortColumn === 'isApproved' ||
        sortColumn === 'isRejected' ||
        sortColumn === 'isDraft'
      ) {
        return sortDirection === 'asc'
          ? Number(a[sortColumn]) - Number(b[sortColumn])
          : Number(b[sortColumn]) - Number(a[sortColumn])
      }
      return sortDirection === 'asc'
        ? String(a[sortColumn] ?? '').localeCompare(String(b[sortColumn] ?? ''))
        : String(b[sortColumn] ?? '').localeCompare(String(a[sortColumn] ?? ''))
    })
    return sorted
  }, [filteredRequisitions, sortColumn, sortDirection])

  const paginatedRequisitions = React.useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage
    return sortedRequisitions.slice(startIndex, startIndex + itemsPerPage)
  }, [sortedRequisitions, currentPage, itemsPerPage])

  const totalPages = Math.ceil(sortedRequisitions.length / itemsPerPage)

  const handleSort = (column: SortColumn) => {
    if (column === sortColumn) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortColumn(column)
      setSortDirection('asc')
    }
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <TooltipProvider>
      <div className="mx-auto py-10">
        <div className="flex justify-between items-center m-4 mb-6">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold">Cheque Requisitions</h1>
            <Select
              value={itemsPerPage.toString()}
              onValueChange={(value) => {
                setItemsPerPage(Number(value))
                setCurrentPage(1)
              }}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Select items per page" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="5">5 per page</SelectItem>
                <SelectItem value="10">10 per page</SelectItem>
                <SelectItem value="20">20 per page</SelectItem>
                <SelectItem value="50">50 per page</SelectItem>
                <SelectItem value="100">100 per page</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
              <Input
                placeholder="Search requisitions..."
                value={searchTerm}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setSearchTerm(e.target.value)
                }
                className="pl-10 w-64"
              />
            </div>

            {/* ---------- DIALOG ---------- */}
            <Dialog
              open={isDialogOpen}
              onOpenChange={(open) => {
                setIsDialogOpen(open)
              }}
            >
              <DialogTrigger asChild>
                <Button
                  variant="default"
                  className="bg-black hover:bg-black/90"
                  onClick={() => {
                    form.reset()
                    setEditingRequisition(null)
                    setIsDialogOpen(true)
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" /> Add Cheque Requisition
                </Button>
              </DialogTrigger>

              <DialogContent
                className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto"
                onInteractOutside={(e) => e.preventDefault()}
                onEscapeKeyDown={(e) => e.preventDefault()}
              >
                <DialogHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <DialogTitle>
                        {editingRequisition
                          ? 'Edit Cheque Requisition'
                          : 'Add New Cheque Requisition'}
                      </DialogTitle>
                      <DialogDescription>
                        {editingRequisition
                          ? 'Edit the details for the cheque requisition here.'
                          : 'Enter the details for the new cheque requisition here.'}
                      </DialogDescription>
                    </div>
                    <DialogClose asChild></DialogClose>
                  </div>
                </DialogHeader>

                <Form {...form}>
                  <form
                    onSubmit={form.handleSubmit(onSubmit)}
                    className="space-y-8"
                  >
                    <div className="pr-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Account Head (Required) */}
                        <FormField
                          control={form.control}
                          name="accountHeadId"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Account Head{' '}
                                <span className="text-red-500">*</span>
                              </FormLabel>
                              <CustomCombobox
                                items={
                                  glAccounts
                                    ?.filter(
                                      (a) => !a.isGroup && a?.accountId != null
                                    )
                                    .map((a) => ({
                                      id: String(a.accountId),
                                      name: `${a.name ?? ''} (${a.code ?? ''})`,
                                    })) ?? []
                                }
                                value={
                                  field.value != null && field.value !== 0
                                    ? {
                                        id: String(field.value),
                                        name: (() => {
                                          const acc = glAccounts?.find(
                                            (a) => a.accountId === field.value
                                          )
                                          return acc
                                            ? `${acc.name ?? ''} (${acc.code ?? ''})`
                                            : 'Unnamed Account'
                                        })(),
                                      }
                                    : null
                                }
                                onChange={(
                                  value: { id: string; name: string } | null
                                ) =>
                                  field.onChange(
                                    value ? Number.parseInt(value.id, 10) : 0
                                  )
                                }
                                placeholder="Select account head"
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Company (Required) */}
                        <FormField
                          control={form.control}
                          name="companyId"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Company <span className="text-red-500">*</span>
                              </FormLabel>
                              <CustomCombobox
                                items={
                                  companies
                                    ?.filter((c) => c?.companyId != null)
                                    .map((c) => ({
                                      id: String(c.companyId),
                                      name: c.companyName ?? 'Unnamed Company',
                                    })) ?? []
                                }
                                value={
                                  field.value != null && field.value !== 0
                                    ? {
                                        id: String(field.value),
                                        name:
                                          companies?.find(
                                            (c) => c.companyId === field.value
                                          )?.companyName ?? 'Unnamed Company',
                                      }
                                    : null
                                }
                                onChange={(
                                  value: { id: string; name: string } | null
                                ) =>
                                  field.onChange(
                                    value ? Number.parseInt(value.id, 10) : 0
                                  )
                                }
                                placeholder="Select company"
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Vendor (Required) */}
                        <FormField
                          control={form.control}
                          name="vendorId"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Vendor <span className="text-red-500">*</span>
                              </FormLabel>
                              <CustomCombobox
                                items={
                                  vendors
                                    ?.filter((v) => v?.id != null)
                                    .map((v) => ({
                                      id: String(v.id),
                                      name: v.name ?? 'Unnamed Vendor',
                                    })) ?? []
                                }
                                value={
                                  field.value != null && field.value !== 0
                                    ? {
                                        id: String(field.value),
                                        name:
                                          vendors.find(
                                            (v) => v.id === field.value
                                          )?.name ?? 'Unnamed Vendor',
                                      }
                                    : null
                                }
                                onChange={(
                                  value: { id: string; name: string } | null
                                ) =>
                                  field.onChange(
                                    value ? Number.parseInt(value.id, 10) : 0
                                  )
                                }
                                placeholder="Select vendor"
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Requisition From (Required) */}
                        <FormField
                          control={form.control}
                          name="requisionFrom"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Requisition From{' '}
                                <span className="text-red-500">*</span>
                              </FormLabel>
                              <CustomCombobox
                                items={
                                  users
                                    ?.filter((u) => u?.userId != null)
                                    .map((u) => ({
                                      id: String(u.userId),
                                      name: u.username ?? 'Unnamed User',
                                    })) ?? []
                                }
                                value={
                                  field.value != null && field.value !== 0
                                    ? {
                                        id: String(field.value),
                                        name:
                                          users.find(
                                            (u) => u.userId === field.value
                                          )?.username ?? 'Unnamed User',
                                      }
                                    : null
                                }
                                onChange={(
                                  value: { id: string; name: string } | null
                                ) =>
                                  field.onChange(
                                    value ? Number.parseInt(value.id, 10) : 0
                                  )
                                }
                                placeholder="Select user"
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Rechequeed By (Optional) */}
                        <FormField
                          control={form.control}
                          name="rechequeedBy"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>Rechequeed By</FormLabel>
                              <CustomCombobox
                                items={
                                  users
                                    ?.filter((u) => u?.userId != null)
                                    .map((u) => ({
                                      id: String(u.userId),
                                      name: u.username ?? 'Unnamed User',
                                    })) ?? []
                                }
                                value={
                                  field.value != null
                                    ? {
                                        id: String(field.value),
                                        name:
                                          users.find(
                                            (u) => u.userId === field.value
                                          )?.username ?? 'Unnamed User',
                                      }
                                    : null
                                }
                                onChange={(
                                  value: { id: string; name: string } | null
                                ) =>
                                  field.onChange(
                                    value
                                      ? Number.parseInt(value.id, 10)
                                      : undefined
                                  )
                                }
                                placeholder="Select user"
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Billing Month (Required) */}
                        <FormField
                          control={form.control}
                          name="billingMonth"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Billing Month{' '}
                               
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="month"
                                  {...field}
                                  value={field.value || ''}
                                  onChange={(e: any) =>
                                    field.onChange(e.target.value)
                                  }
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Bill Number (Required) */}
                        <FormField
                          control={form.control}
                          name="billNumber"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Bill Number{' '}
                                <span className="text-red-500">*</span>
                              </FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Enter bill number"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Bill Date (Required) */}
                        <FormField
                          control={form.control}
                          name="billDate"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Bill Date{' '}
                                <span className="text-red-500">*</span>
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="date"
                                  {...field}
                                  value={
                                    field.value
                                      ? format(field.value, 'yyyy-MM-dd')
                                      : ''
                                  }
                                  onChange={(e: any) =>
                                    field.onChange(e.target.value)
                                  }
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Amount (Required) */}
                        <FormField
                          control={form.control}
                          name="amount"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>
                                Amount <span className="text-red-500">*</span>
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.01"
                                  placeholder="0.00"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Maturity Date (Optional) */}
                        <FormField
                          control={form.control}
                          name="maturityDate"
                          render={({ field }: any) => (
                            <FormItem>
                              <FormLabel>Maturity Date</FormLabel>
                              <FormControl>
                                <Input
                                  type="date"
                                  {...field}
                                  value={
                                    field.value
                                      ? format(field.value, 'yyyy-MM-dd')
                                      : ''
                                  }
                                  onChange={(e: any) =>
                                    field.onChange(e.target.value)
                                  }
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      {/* Remarks (Optional) */}
                      <FormField
                        control={form.control}
                        name="remarks"
                        render={({ field }: any) => (
                          <FormItem className="mt-4">
                            <FormLabel>Remarks</FormLabel>
                            <FormControl>
                              <Textarea
                                placeholder="Enter any additional remarks"
                                className="resize-none"
                                {...field}
                                value={field.value || ''}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="bg-background pt-2 pb-4">
                      <Button type="submit" className="w-full">
                        {editingRequisition ? 'Update' : 'Submit'}
                      </Button>
                    </div>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>
            {/* ---------- END DIALOG ---------- */}
          </div>
        </div>

        <div className="flex flex-col m-4">
          <Table className="border shadow-md">
            <TableHeader className="shadow-md bg-slate-200">
              <TableRow>
                <TableHead
                  onClick={() => handleSort('billNumber')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Bill No</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('billingMonth')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Billing Month</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('vendorName')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Vendor</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('accountHeadName')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Account Head</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('companyName')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Company</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('amount')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Amount</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('billDate')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Bill Date</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('maturityDate')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Maturity</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead
                  onClick={() => handleSort('isDraft')}
                  className="cursor-pointer"
                >
                  <div className="flex items-center gap-1">
                    <span>Status</span>
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                </TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedRequisitions.map((r: GetChequeRequisitionType) => (
                <TableRow key={r.chequerequisitionId}>
                  <TableCell>{r.billNumber}</TableCell>
                  <TableCell>{r.billingMonth}</TableCell>
                  <TableCell>{r.vendorName}</TableCell>
                  <TableCell>{r.accountHeadName}</TableCell>
                  <TableCell>{r.companyName}</TableCell>
                  <TableCell>{formatIndianNumber(Number(r.amount))}</TableCell>
                  <TableCell>
                    {r.billDate
                      ? format(new Date(r.billDate), 'dd/MM/yyyy')
                      : ''}
                  </TableCell>
                  <TableCell>
                    {r.maturityDate
                      ? format(new Date(r.maturityDate), 'dd/MM/yyyy')
                      : '-'}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        r.isApproved
                          ? 'bg-green-100 text-green-800'
                          : r.isRejected
                            ? 'bg-red-100 text-red-800'
                            : r.isDraft
                              ? 'bg-yellow-100 text-yellow-800'
                              : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {r.isApproved
                        ? 'Approved'
                        : r.isRejected
                          ? 'Rejected'
                          : r.isDraft
                            ? 'Draft'
                            : 'Posted'}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2 items-center">
                      {/* Edit Button - disabled if draft */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleEdit(r)}
                              disabled={!r.isDraft}
                              className={
                                !r.isDraft
                                  ? 'opacity-50 cursor-not-allowed'
                                  : ''
                              }
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Edit</TooltipContent>
                      </Tooltip>

                      {/* Post Button - disabled if not draft */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={!r.isDraft}
                                  className={
                                    !r.isDraft
                                      ? 'opacity-50 cursor-not-allowed'
                                      : ''
                                  }
                                >
                                  <Send className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent className="bg-white">
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Post Requisition
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Are you sure you want to post this
                                    requisition? This will change its status and
                                    it can no longer be edited as a draft.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handlePost(r)}
                                  >
                                    Post
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Post (Undraft)</TooltipContent>
                      </Tooltip>

                      {/* Approve Button - disabled if draft, approved, or rejected */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={
                                    r.isDraft || r.isApproved || r.isRejected
                                  }
                                  className={
                                    r.isDraft || r.isApproved || r.isRejected
                                      ? 'opacity-50 cursor-not-allowed'
                                      : ''
                                  }
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent className="bg-white">
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Approve Requisition
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Are you sure you want to approve this cheque
                                    requisition?
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleApprove(r)}
                                  >
                                    Approve
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Approve</TooltipContent>
                      </Tooltip>

                      {/* Reject Button - disabled if draft, approved, or rejected */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={
                                    r.isDraft || r.isApproved || r.isRejected
                                  }
                                  className={
                                    r.isDraft || r.isApproved || r.isRejected
                                      ? 'opacity-50 cursor-not-allowed'
                                      : ''
                                  }
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent className="bg-white">
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Reject Requisition
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Are you sure you want to reject this cheque
                                    requisition?
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleReject(r)}
                                  >
                                    Reject
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Reject</TooltipContent>
                      </Tooltip>

                      {/* Delete Button - disabled if approved or rejected */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  disabled={r.isApproved || r.isRejected}
                                  className={`bg-red-600 hover:bg-red-700 ${
                                    r.isApproved || r.isRejected
                                      ? 'opacity-50 cursor-not-allowed bg-red-400 hover:bg-red-400'
                                      : ''
                                  }`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent className="bg-white">
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Delete Requisition
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Are you sure you want to delete this cheque
                                    requisition? This action cannot be undone.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-red-600 hover:bg-red-700"
                                    onClick={() =>
                                      handleDelete(r.chequerequisitionId)
                                    }
                                  >
                                    Delete
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>Delete</TooltipContent>
                      </Tooltip>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className="mt-4">
            <Pagination>
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    onClick={() =>
                      setCurrentPage((prev) => Math.max(prev - 1, 1))
                    }
                    className={
                      currentPage === 1 ? 'pointer-events-none opacity-50' : ''
                    }
                  />
                </PaginationItem>

                {[...Array(totalPages)].map((_, index) => {
                  if (
                    index === 0 ||
                    index === totalPages - 1 ||
                    (index >= currentPage - 2 && index <= currentPage + 2)
                  ) {
                    return (
                      <PaginationItem key={`page-${index}`}>
                        <PaginationLink
                          onClick={() => setCurrentPage(index + 1)}
                          isActive={currentPage === index + 1}
                        >
                          {index + 1}
                        </PaginationLink>
                      </PaginationItem>
                    )
                  } else if (
                    index === currentPage - 3 ||
                    index === currentPage + 3
                  ) {
                    return (
                      <PaginationItem key={`ellipsis-${index}`}>
                        <PaginationLink>...</PaginationLink>
                      </PaginationItem>
                    )
                  }
                  return null
                })}

                <PaginationItem>
                  <PaginationNext
                    onClick={() =>
                      setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                    }
                    className={
                      currentPage === totalPages
                        ? 'pointer-events-none opacity-50'
                        : ''
                    }
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        </div>
      </div>
    </TooltipProvider>
  )
}
