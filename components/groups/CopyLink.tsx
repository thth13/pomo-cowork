import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { GroupCopy } from './copy'

export default function CopyLink({ id, t, className }: { id: string; t: GroupCopy; className?: string }) {
  const [copied, setCopied] = useState(false)
  return <button type="button" className={className} onClick={async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/sessions/${id}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch { /* The session's own page has the link in the address bar. */ }
  }}>{copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}<span role="status">{copied ? t.copied : t.share}</span></button>
}
