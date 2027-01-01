import { useCallback, useEffect, useState } from 'react'
import { CheckoutEventNames, initializePaddle, type CheckoutEventsData, type Paddle } from '@paddle/paddle-js'
import type { ProPlan } from '@/lib/proPricing'
import { useAuthStore } from '@/store/useAuthStore'
import { hasActiveProAccess, hasLifetimeAccess } from '@/lib/proAccess'

type CheckoutState =
  | { status: 'loading' | 'error' | 'unavailable' | 'expired' | 'past_due' | 'settled' | 'active' | 'activating' }
  | { status: 'ready'; data: CheckoutEventsData; sale: boolean }
  | { status: 'pending'; transactionId: string }

interface CheckoutOptions {
  plan: ProPlan
  holiday: boolean
  language: string
  token: string
  email: string
  userId: string
}

export function usePaddleCheckout({ plan, holiday, language, token, email, userId }: CheckoutOptions) {
  const [state, setState] = useState<CheckoutState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const pendingKey = `pomo:pending-pro:${userId}`

  const activate = useCallback(async (transactionId: string) => {
    setState({ status: 'activating' })
    try {
      await fetch('/api/paddle/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ transactionId }),
      })
    } catch {
      // The webhook may still have activated the subscription.
    }
    await useAuthStore.getState().checkAuth()
    const user = useAuthStore.getState().user
    if (user?.id === userId && (plan === 'lifetime' ? hasLifetimeAccess(user) : hasActiveProAccess(user))) {
      try { sessionStorage.removeItem(pendingKey) } catch { /* Storage unavailable. */ }
      setState({ status: 'active' })
    } else {
      setState({ status: 'pending', transactionId })
    }
  }, [plan, token, userId, pendingKey])

  useEffect(() => {
    // A refresh after checkout.completed must not offer a second payment.
    try {
      const pending = sessionStorage.getItem(pendingKey)
      if (pending) {
        setState({ status: 'pending', transactionId: pending })
        return
      }
    } catch { /* Continue with in-memory state. */ }

    const controller = new AbortController()
    const { signal } = controller
    let paddle: Paddle | undefined
    let transactionId: string | undefined
    let sale = false
    let completed = false
    const timeout = window.setTimeout(fail, 30000)

    function fail() {
      if (signal.aborted || completed) return
      controller.abort()
      window.clearTimeout(timeout)
      setState({ status: paddle ? 'error' : 'unavailable' })
    }

    async function open() {
      if (signal.aborted) return
      const clientToken = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN
      if (!clientToken) return fail()
      paddle = await initializePaddle({
        token: clientToken,
        environment: process.env.NEXT_PUBLIC_PADDLE_ENV === 'production' ? 'production' : 'sandbox',
        eventCallback({ name, data }) {
          if (signal.aborted || completed || !transactionId) return
          if (data?.transaction_id && data.transaction_id !== transactionId) return
          if (name === CheckoutEventNames.CHECKOUT_COMPLETED) {
            completed = true
            window.clearTimeout(timeout)
            try { sessionStorage.setItem(pendingKey, transactionId) } catch { /* Storage unavailable. */ }
            void activate(transactionId)
          } else if (name === CheckoutEventNames.CHECKOUT_ERROR || name === CheckoutEventNames.CHECKOUT_CLOSED ||
            name === CheckoutEventNames.CHECKOUT_FAILED) {
            fail()
          } else if (data?.totals && data.items?.length) {
            window.clearTimeout(timeout)
            setState({ status: 'ready', data, sale })
          }
        },
      })
      if (signal.aborted) return
      if (!paddle) return fail()
      const response = await fetch('/api/paddle/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ planId: `pro-${plan}`, holidaySale: holiday }),
        signal,
      })
      const result = await response.json()
      if (signal.aborted) return
      if (response.status === 503) {
        window.clearTimeout(timeout)
        setState({ status: 'unavailable' })
        return
      }
      if (response.status === 402) {
        window.clearTimeout(timeout)
        setState({ status: result.subscription === 'active' ? 'settled' : 'past_due' })
        return
      }
      if (response.status === 409) {
        window.clearTimeout(timeout)
        if (result.error === 'Offer expired') setState({ status: 'expired' })
        else {
          void useAuthStore.getState().checkAuth()
          setState({ status: 'active' })
        }
        return
      }
      if (!response.ok || typeof result.transactionId !== 'string' || !result.transactionId) return fail()
      const target = document.querySelector('.pomo-checkout')
      if (!target) return fail()
      transactionId = result.transactionId
      sale = result.holidaySale
      // The selected window material can use a different scheme from the document.
      const dark = getComputedStyle(target).colorScheme === 'dark'
      paddle.Checkout.open({
        transactionId: result.transactionId,
        customer: { email },
        settings: {
          displayMode: 'inline',
          variant: 'one-page',
          frameTarget: 'pomo-checkout',
          frameInitialHeight: 450,
          frameStyle: 'display:block;width:100%;min-width:312px;border:none;background:transparent;',
          locale: language,
          theme: dark ? 'dark' : 'light',
          allowLogout: false,
          showAddDiscounts: !sale,
          allowDiscountRemoval: !sale,
        },
      })
    }

    // Skip initialization if this effect was immediately cleaned up in Strict Mode.
    void Promise.resolve().then(open).catch(fail)
    return () => {
      controller.abort()
      window.clearTimeout(timeout)
      if (transactionId && !completed) paddle?.Checkout.close()
    }
  }, [plan, holiday, token, email, language, attempt, pendingKey, activate])

  function retry() {
    // The SDK caches its script promise, including a failed CDN request.
    if (state.status === 'unavailable') window.location.reload()
    else if (state.status === 'pending') void activate(state.transactionId)
    else {
      setState({ status: 'loading' })
      setAttempt(value => value + 1)
    }
  }

  return { state, retry }
}
