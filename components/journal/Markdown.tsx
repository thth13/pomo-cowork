import Link from 'next/link'
import { Fragment } from 'react'
import { validTag } from '@/lib/journal/postContent'

const tokens = new RegExp(String.raw`(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+|#[\p{L}\p{N}_]{2,40})`, 'gu')

function inline(text: string) {
  return text.split(tokens).map((part, index, parts) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>
    const match = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part)
    if (match) return <a key={index} href={match[2]} rel="nofollow ugc noopener noreferrer">{match[1]}</a>
    if (/^https?:\/\//.test(part)) {
      const url = part.replace(/[.,!?;:'"]+$/, '')
      const label = url.replace(/^https?:\/\/(www\.)?/, '')
      return <Fragment key={index}><a href={url} rel="nofollow ugc noopener noreferrer">{label.length > 40 ? `${label.slice(0, 39)}…` : label}</a>{part.slice(url.length)}</Fragment>
    }
    // Odd positions are matched tokens; anything else that starts with # is plain text.
    if (index % 2 && part.startsWith('#') && !/\S$/.test(parts[index - 1]) && validTag(part.slice(1))) return <Link key={index} href={`/feed?tag=${encodeURIComponent(part.slice(1).toLowerCase())}`}>{part}</Link>
    return <Fragment key={index}>{part}</Fragment>
  })
}
// Deliberately small Markdown surface: React escapes raw HTML; links allow only http(s).
export default function Markdown({
  content
}: {
  content: string;
}) {
  return <div className="journal-markdown">
    {content.split(/\n\s*\n/).map((block, index) => {
      if (/^#{1,6} /.test(block)) return <h3 key={index}>{inline(block.replace(/^#{1,6} /, ''))}</h3>
      const lines = block.split('\n')
      if (lines.every(line => /^[-*] /.test(line))) return <ul key={index}>{lines.map((line, i) => <li key={i}>{inline(line.slice(2))}</li>)}</ul>
      if (lines.every(line => /^\d+\. /.test(line))) return <ol key={index}>{lines.map((line, i) => <li key={i}>{inline(line.replace(/^\d+\. /, ''))}</li>)}</ol>
      return <p key={index}>{inline(block)}</p>
    })}
  </div>
}
