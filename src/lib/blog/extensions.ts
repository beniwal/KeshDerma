/**
 * The Tiptap schema for blog articles. The admin editor and the server-side HTML renderer use
 * this exact list, so the published HTML can only contain nodes and marks an editor could make.
 *
 * This file is imported by client (editor) and server (renderer) code: keep it free of React,
 * DOM and server-only imports.
 */
import { StarterKit } from '@tiptap/starter-kit'
import { Image } from '@tiptap/extension-image'
import type { Extension as TiptapExtension, Extensions, Node as TiptapNode } from '@tiptap/react'

// `@tiptap/core` is not a direct dependency, so reach its Node / Extension classes through
// extensions that were built with them (type-only imports above are erased at runtime).
const NodeClass = Image.constructor as unknown as typeof TiptapNode
const ExtensionClass = StarterKit.constructor as unknown as typeof TiptapExtension

export const CALLOUT_TONES = ['note', 'tip', 'caution'] as const
export type CalloutTone = (typeof CALLOUT_TONES)[number]

/** Highlighted box for key advice ("When to see a doctor", "Try this"). */
export const Callout = NodeClass.create({
  name: 'callout',
  group: 'block',
  content: '(paragraph|bulletList|orderedList)+',
  defining: true,
  addAttributes() {
    return {
      tone: {
        default: 'note',
        parseHTML: (el: HTMLElement) => {
          const tone = el.getAttribute('data-tone')
          return (CALLOUT_TONES as readonly string[]).includes(tone ?? '') ? tone : 'note'
        },
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-tone': attrs.tone }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'aside[data-callout]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['aside', { ...HTMLAttributes, class: 'kd-callout', 'data-callout': '' }, 0]
  },
})

/** Stable `id` attributes on headings so the table of contents can link to them. */
export const HeadingAnchors = ExtensionClass.create({
  name: 'headingAnchors',
  addGlobalAttributes() {
    return [
      {
        types: ['heading'],
        attributes: {
          id: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute('id'),
            renderHTML: (attrs: Record<string, unknown>) => (attrs.id ? { id: attrs.id } : {}),
          },
        },
      },
    ]
  },
})

export const LINK_PROTOCOLS = ['http', 'https', 'mailto', 'tel']

/** Extension list shared by the editor and the renderer. */
export function blogExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      code: false,
      codeBlock: false,
      strike: false,
      underline: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: LINK_PROTOCOLS,
        // target/rel are decided per link when the post is saved (external links only).
        HTMLAttributes: { target: null, rel: null, class: null },
      },
    }),
    Image.configure({ inline: false, allowBase64: false, HTMLAttributes: { loading: 'lazy', decoding: 'async' } }),
    Callout,
    HeadingAnchors,
  ]
}

/** Node and mark types the schema above produces (used to strip anything else from stored JSON). */
export const ALLOWED_NODES = [
  'doc',
  'paragraph',
  'text',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'hardBreak',
  'image',
  'callout',
] as const
export const ALLOWED_MARKS = ['bold', 'italic', 'link'] as const
