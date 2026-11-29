import { Crown } from 'lucide-react'

export default function ProBadge({ iconOnly = false }: { iconOnly?: boolean }) {
  return <span className="appearance-pro-badge" aria-hidden="true"><Crown size={11} />{!iconOnly && 'Pro'}</span>
}
