'use client'
import { useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor, useEditorState, type JSONContent } from '@tiptap/react'
import { Placeholder } from '@tiptap/extension-placeholder'
import { Bold, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Loader2, MessageSquareQuote, Minus, PanelTop, Redo2, Undo2 } from 'lucide-react'
import { blogExtensions, CALLOUT_TONES, type CalloutTone } from '@/lib/blog/extensions'
import { articleProse } from '@/components/blog/prose'
import { cn } from '@/components/ui/cn'
import { uploadBlogImage } from './upload-client'

function ToolButton({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex size-9 items-center justify-center rounded-lg text-ink transition-colors hover:bg-cream disabled:opacity-40',
        active && 'bg-green-50 text-green-900 ring-1 ring-green-200',
      )}
    >
      {children}
    </button>
  )
}

const toneLabels: Record<CalloutTone, string> = { note: 'Note', tip: 'Tip', caution: 'Caution / see a doctor' }

/**
 * Article editor. Uses the same extension list as the server renderer, so what editors can make is
 * exactly what the public page can show. Emits Tiptap JSON through `onChange`.
 */
export function RichTextEditor({ initial, onChange, invalid }: { initial: JSONContent | null; onChange: (doc: JSONContent) => void; invalid?: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tone, setTone] = useState<CalloutTone>('tip')

  const editor = useEditor({
    extensions: [...blogExtensions(), Placeholder.configure({ placeholder: 'Start writing the article… Use H2 for main sections so they appear in the table of contents.' })],
    content: initial ?? undefined,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: cn(articleProse, 'min-h-[28rem] px-5 py-6 focus:outline-none md:px-8 [&_p.is-editor-empty:first-child]:before:pointer-events-none [&_p.is-editor-empty:first-child]:before:float-left [&_p.is-editor-empty:first-child]:before:h-0 [&_p.is-editor-empty:first-child]:before:text-subtle [&_p.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]'),
        'aria-label': 'Article body',
        role: 'textbox',
        'aria-multiline': 'true',
      },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  })

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            h2: e.isActive('heading', { level: 2 }),
            h3: e.isActive('heading', { level: 3 }),
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            quote: e.isActive('blockquote'),
            link: e.isActive('link'),
            callout: e.isActive('callout'),
            calloutTone: (e.getAttributes('callout').tone as CalloutTone | undefined) ?? null,
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  })

  function setLink() {
    if (!editor) return
    const previous = (editor.getAttributes('link').href as string | undefined) ?? ''
    const url = window.prompt('Link address (https://… or a site path like /en/conditions/acne). Leave empty to remove the link.', previous)
    if (url === null) return
    if (!url.trim()) editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run()
  }

  async function onPickImage(file: File | undefined) {
    if (!editor || !file) return
    setError(null)
    const alt = window.prompt('Describe the image for people who cannot see it (alt text):', '') ?? ''
    setUploading(true)
    const res = await uploadBlogImage(file, 'inline', alt)
    setUploading(false)
    if (fileRef.current) fileRef.current.value = ''
    if ('error' in res) return setError(res.error)
    editor.chain().focus().setImage({ src: res.url, alt }).run()
  }

  function toggleCallout() {
    if (!editor) return
    if (editor.isActive('callout')) editor.chain().focus().lift('callout').run()
    else editor.chain().focus().wrapIn('callout', { tone }).run()
  }

  function changeTone(next: CalloutTone) {
    setTone(next)
    if (editor?.isActive('callout')) editor.chain().focus().updateAttributes('callout', { tone: next }).run()
  }

  const s = state
  return (
    <div className={cn('overflow-hidden rounded-2xl border bg-white', invalid ? 'border-danger' : 'border-line-strong')}>
      <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-line bg-ivory/95 px-2 py-1.5 backdrop-blur">
        <ToolButton label="Section heading (H2)" active={s?.h2} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>
          <Heading2 className="size-4" />
        </ToolButton>
        <ToolButton label="Sub-heading (H3)" active={s?.h3} onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}>
          <Heading3 className="size-4" />
        </ToolButton>
        <span aria-hidden className="mx-1 h-6 w-px bg-line" />
        <ToolButton label="Bold" active={s?.bold} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold className="size-4" />
        </ToolButton>
        <ToolButton label="Italic" active={s?.italic} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <Italic className="size-4" />
        </ToolButton>
        <ToolButton label="Link" active={s?.link} onClick={setLink}>
          <Link2 className="size-4" />
        </ToolButton>
        <span aria-hidden className="mx-1 h-6 w-px bg-line" />
        <ToolButton label="Bullet list" active={s?.bullet} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <List className="size-4" />
        </ToolButton>
        <ToolButton label="Numbered list" active={s?.ordered} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
          <ListOrdered className="size-4" />
        </ToolButton>
        <ToolButton label="Quote" active={s?.quote} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>
          <MessageSquareQuote className="size-4" />
        </ToolButton>
        <ToolButton label="Divider" onClick={() => editor?.chain().focus().setHorizontalRule().run()}>
          <Minus className="size-4" />
        </ToolButton>
        <span aria-hidden className="mx-1 h-6 w-px bg-line" />
        <ToolButton label={s?.callout ? 'Remove callout box' : 'Callout box'} active={s?.callout} onClick={toggleCallout}>
          <PanelTop className="size-4" />
        </ToolButton>
        <label className="sr-only" htmlFor="callout-tone">
          Callout style
        </label>
        <select
          id="callout-tone"
          value={s?.callout && s.calloutTone ? s.calloutTone : tone}
          onChange={(e) => changeTone(e.target.value as CalloutTone)}
          className="h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink"
        >
          {CALLOUT_TONES.map((t) => (
            <option key={t} value={t}>
              {toneLabels[t]}
            </option>
          ))}
        </select>
        <ToolButton label="Insert image" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
        </ToolButton>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e) => onPickImage(e.target.files?.[0])} />
        <span className="ml-auto flex">
          <ToolButton label="Undo" disabled={!s?.canUndo} onClick={() => editor?.chain().focus().undo().run()}>
            <Undo2 className="size-4" />
          </ToolButton>
          <ToolButton label="Redo" disabled={!s?.canRedo} onClick={() => editor?.chain().focus().redo().run()}>
            <Redo2 className="size-4" />
          </ToolButton>
        </span>
      </div>
      {error && (
        <p role="alert" className="border-b border-danger/20 bg-danger-50 px-4 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {editor ? <EditorContent editor={editor} /> : <div className="min-h-[28rem] animate-pulse bg-ivory/60" aria-hidden />}
    </div>
  )
}
