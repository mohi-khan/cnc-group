// cheque-requisitions-api.ts
import { fetchApi } from '@/utils/http'
import {
  CreateChequeRequisitionType,
  GetChequeRequisitionType,
} from '@/utils/type'

// ─── Create ───────────────────────────────────────────────────────────────────

export async function createChequeRequisition(
  data: Omit<
    CreateChequeRequisitionType,
    | 'chequerequisitionId'
    | 'createdAt'
    | 'updatedAt'
    | 'isApproved'
    | 'isRejected'
    | 'isDraft'
    | 'rechequeedBy'
    | 'updatedBy'
  >,
  token: string
) {
  return fetchApi<{ requisition: GetChequeRequisitionType }>({
    url: 'api/cheque-requisitions/create-cheque-requisitions',
    method: 'POST',
    body: data,
    headers: {
      Authorization: `${token}`,
      'Content-Type': 'application/json',
    },
  })
}

// ─── Get all ──────────────────────────────────────────────────────────────────

export async function getAllChequeRequisitions(token: string) {
  return fetchApi<GetChequeRequisitionType[]>({
    url: 'api/cheque-requisitions/get-all-cheque-requisitions',
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `${token}`,
    },
  })
}

// ─── Get by id ────────────────────────────────────────────────────────────────

export async function getChequeRequisitionById(id: number, token: string) {
  return fetchApi<{ requisition: GetChequeRequisitionType }>({
    url: `api/cheque-requisitions/get-cheque-requisition/${id}`,
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `${token}`,
    },
  })
}

// ─── Edit ─────────────────────────────────────────────────────────────────────

export async function editChequeRequisition(
  id: number,
  data: Omit<
    CreateChequeRequisitionType,
    | 'chequerequisitionId'
    | 'createdAt'
    | 'updatedAt'
    | 'isApproved'
    | 'isRejected'
    | 'isDraft'
    | 'rechequeedBy'
    | 'createdBy'
  > & { updatedBy: number },
  token: string
) {
  return fetchApi<{ requisition: GetChequeRequisitionType }>({
    url: `api/cheque-requisitions/edit-cheque-requisition/${id}`,
    method: 'PATCH',
    body: data,
    headers: {
      Authorization: `${token}`,
      'Content-Type': 'application/json',
    },
  })
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export async function deleteChequeRequisition(id: number, token: string) {
  return fetchApi<void>({
    url: `api/cheque-requisitions/delete-cheque-requisition/${id}`,
    method: 'DELETE',
    headers: {
      Authorization: `${token}`,
      'Content-Type': 'application/json',
    },
  })
}

// ─── Approve ──────────────────────────────────────────────────────────────────

export async function approveChequeRequisition(
  id: number,
  data: { rechequeedBy: number; remarks?: string },
  token: string
) {
  return fetchApi<{ requisition: GetChequeRequisitionType }>({
    url: `api/cheque-requisitions/approve-cheque-requisition/${id}`,
    method: 'PATCH',
    body: data,
    headers: {
      Authorization: `${token}`,
      'Content-Type': 'application/json',
    },
  })
}

// ─── Reject ───────────────────────────────────────────────────────────────────

export async function rejectChequeRequisition(
  id: number,
  data: { rechequeedBy: number; remarks?: string },
  token: string
) {
  return fetchApi<{ requisition: GetChequeRequisitionType }>({
    url: `api/cheque-requisitions/reject-cheque-requisition/${id}`,
    method: 'PATCH',
    body: data,
    headers: {
      Authorization: `${token}`,
      'Content-Type': 'application/json',
    },
  })
}

// ─── Mark as post ───────────────────────────────────────────────────────────────

export async function markAsPostChequeRequisition(
  id: number,
  data: { updatedBy: number },
  token: string
) {
  return fetchApi<{ requisition: GetChequeRequisitionType }>({
    url: `api/cheque-requisitions/mark-as-post-cheque-requisition/${id}`,
    method: 'PATCH',
    body: data,
    headers: {
      Authorization: `${token}`,
      'Content-Type': 'application/json',
    },
  })
}
