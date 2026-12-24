import type { Metadata } from 'next'
import Navbar from '@/components/Navbar'
import SupportPage from '@/components/SupportPage'

export const metadata: Metadata = {
  title: 'Support | Pomo',
  description: 'Get help with Pomo on the web or on iPhone: ask a question, report a problem or share an idea.',
  alternates: { canonical: '/support' },
}

export default function Page() {
  return <>
    <Navbar />
    <SupportPage />
  </>
}
