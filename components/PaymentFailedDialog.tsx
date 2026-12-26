'use client'

import { useEffect } from 'react'
import CommunityDialog from '@/components/CommunityDialog'
import { useI18n } from '@/components/I18nProvider'
import { usePaymentState } from '@/hooks/usePaymentState'

/** Shown in place of every purchase dialog while the account has an unpaid subscription. */
export default function PaymentFailedDialog({ onClose }: { onClose: () => void }) {
  const { t: { billing: copy } } = useI18n()
  const { status, opening, failed, updatePaymentMethod } = usePaymentState()
  const paid = status === 'active'

  useEffect(() => {
    if (status === 'none') onClose()
  }, [status, onClose])

  return (
    <CommunityDialog open variant="premium-grant" busy={opening} dismissOnBackdrop onClose={onClose}
      title={status === 'checking' ? copy.checking : paid ? copy.settled : copy.failedTitle}>
      {status !== 'checking' && <>
        <p className="text-sm leading-relaxed">{paid ? copy.settledHelp : copy.failedHelp}</p>
        {failed && <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">{copy.openError}</p>}
        <div className="community-dialog-actions">
          <button type="button" className="community-button" disabled={opening} onClick={onClose}>{copy.later}</button>
          <button type="button" className="community-button community-button-primary" disabled={opening}
            onClick={() => { void updatePaymentMethod() }}>
            {opening ? copy.opening : paid ? copy.refresh : copy.update}
          </button>
        </div>
      </>}
    </CommunityDialog>
  )
}
