import {
  BarChart3, CalendarCheck, CalendarDays, FileText, Headphones, HelpCircle, History,
  ListTodo, Medal, MessageCircle, Music2, Target, Timer, type LucideIcon,
} from 'lucide-react'
import type { WorkspaceTool } from './workspaceActivity'

export const workspaceToolIcons = {
  chat: MessageCircle,
  history: History,
  tasks: ListTodo,
  notes: FileText,
  calendar: CalendarDays,
  habits: CalendarCheck,
  goal: Target,
  stats: BarChart3,
  progress: Medal,
  sounds: Headphones,
  music: Music2,
  about: HelpCircle,
  timer: Timer,
} satisfies Record<WorkspaceTool, LucideIcon>
