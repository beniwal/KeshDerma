import 'server-only'
import { generateHTML } from '@tiptap/html/server'
import { blogExtensions } from './extensions'
import { assignHeadingIds, docToText, extractToc, readingMinutes, sanitizeDoc, type JSONNode, type TocItem } from './content'

export type RenderedPost = {
  /** Sanitised Tiptap JSON (what gets stored in blog_posts.content). */
  content: JSONNode
  html: string
  text: string
  toc: TocItem[]
  readingMinutes: number
}

/**
 * Turn editor JSON into everything a published post needs. Runs on save (server action) and in the
 * seed generator, with the same extension list as the editor, so only schema nodes reach the page.
 */
export function renderPost(input: unknown, opts: { locale?: 'en' | 'hi'; siteOrigin?: string } = {}): RenderedPost {
  const content = assignHeadingIds(sanitizeDoc(input, { siteOrigin: opts.siteOrigin }))
  const html = generateHTML(content, blogExtensions())
  const text = docToText(content)
  return { content, html, text, toc: extractToc(content), readingMinutes: readingMinutes(text, opts.locale) }
}
