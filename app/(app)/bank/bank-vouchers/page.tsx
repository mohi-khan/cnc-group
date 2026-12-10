import BankVoucher from '@/components/bank/bank-vouchers/bank-vouchers'
import React, { Suspense } from 'react'

const BankVoucherPage = () => {
  return (
    <div>
      <Suspense fallback={<div className="p-4">Loading...</div>}>
        <BankVoucher onSuccess={undefined} />
      </Suspense>
    </div>
  )
}

export default BankVoucherPage