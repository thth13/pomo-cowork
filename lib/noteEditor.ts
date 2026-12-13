import { Extension, type Command } from '@tiptap/react'
import { Fragment, Slice } from '@tiptap/pm/model'

// Block commands work on whole paragraphs. Isolate the selected lines first so
// starting a list after Enter doesn't turn the preceding text into a list item.
export const splitNoteLines: Command = ({ tr }) => {
  const { from, to } = tr.selection
  const breaks: number[] = []
  let before: number | undefined
  let after: number | undefined
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name !== 'paragraph') return false
    node.forEach((child, offset) => {
      if (child.type.name !== 'hardBreak') return
      const at = pos + 1 + offset
      if (at < from) before = at
      else if (at < to) breaks.push(at)
      else after ??= at
    })
    return false
  })
  if (before !== undefined) breaks.unshift(before)
  if (after !== undefined) breaks.push(after)
  if (!breaks.length) return true

  // A single replacement keeps the caret on its original side of each break.
  const paragraph = tr.doc.type.schema.nodes.paragraph.create()
  const boundary = new Slice(Fragment.fromArray([paragraph, paragraph]), 1, 1)
  for (const pos of breaks.reverse()) tr.replace(pos, pos + 1, boundary)
  return true
}

export const NoteKeymap = Extension.create({
  name: 'noteKeymap',
  priority: 150,
  addKeyboardShortcuts() {
    const lines = () => this.editor.chain().command(splitNoteLines)
    return {
      Enter: () => {
        const { $from } = this.editor.state.selection
        // Lists, quotes, headings and code retain their own Enter behavior.
        if ($from.depth !== 1 || $from.parent.type.name !== 'paragraph') return false
        return this.editor.commands.setHardBreak()
      },
      'Mod-Shift-9': () => lines().toggleTaskList().run(),
      'Mod-Shift-8': () => lines().toggleBulletList().run(),
      'Mod-Shift-7': () => lines().toggleOrderedList().run(),
      'Mod-Shift-b': () => lines().toggleBlockquote().run(),
      'Mod-Alt-c': () => lines().toggleCodeBlock().run(),
      'Mod-Alt-2': () => lines().toggleHeading({ level: 2 }).run(),
      'Mod-Alt-3': () => lines().toggleHeading({ level: 3 }).run(),
    }
  },
})
