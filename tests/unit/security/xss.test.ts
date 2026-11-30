/**
 * Cross-site scripting: the two places the site writes raw HTML are blog posts (stored rich text,
 * rendered with dangerouslySetInnerHTML) and JSON-LD script tags (built from editable settings).
 * Each test feeds the payloads attackers actually use and checks nothing executable survives.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { isSafeHref, isSafeImageSrc } from '@/lib/blog/content'
import { renderPost } from '@/lib/blog/render'
import { JsonLd } from '@/lib/seo/jsonld'

const SCRIPT_URLS = [
  'javascript:alert(1)',
  'JavaScript:alert(1)',
  ' javascript:alert(1)',
  'java\tscript:alert(1)',
  'java\nscript:alert(1)',
  'javascript&colon;alert(1)',
  '&#106;avascript:alert(1)',
  'vbscript:msgbox(1)',
  'data:text/html,<script>alert(1)</script>',
  'data:image/svg+xml;base64,PHN2Zz4=',
  'file:///etc/passwd',
]

const OFF_SITE_RELATIVE = ['//evil.example', '/\\evil.example', '/\\/evil.example', '\\\\evil.example']

describe('link and image checks', () => {
  it('refuse script, data and file URLs in any disguise', () => {
    for (const url of SCRIPT_URLS) {
      expect(isSafeHref(url), url).toBe(false)
      expect(isSafeImageSrc(url), url).toBe(false)
    }
  })

  it('refuse "relative" paths that browsers resolve to another site', () => {
    for (const url of OFF_SITE_RELATIVE) {
      expect(isSafeHref(url), url).toBe(false)
      expect(isSafeImageSrc(url), url).toBe(false)
    }
  })

  it('accept ordinary links and images', () => {
    for (const url of ['/en/book', '/hi/blog/oiling?x=1#top', 'https://www.example.com/a', 'http://example.com', 'mailto:care@example.com', 'tel:+911234567890', '#faq']) {
      expect(isSafeHref(url), url).toBe(true)
    }
    for (const url of ['/uploads/blog/a.webp', 'https://cdn.example/x.webp']) {
      expect(isSafeImageSrc(url), url).toBe(true)
    }
    expect(isSafeImageSrc('mailto:x@example.com')).toBe(false)
  })

  it('refuse non-strings and empty values', () => {
    for (const v of [undefined, null, 1, {}, [], '', '   ', '#']) {
      expect(isSafeHref(v)).toBe(false)
    }
  })
})

const text = (t: string, marks?: unknown[]) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) })

describe('rendered blog posts', () => {
  it('drop every unsafe link and image, keeping the text', () => {
    const r = renderPost({
      type: 'doc',
      content: [
        ...[...SCRIPT_URLS, ...OFF_SITE_RELATIVE].map((href) => ({ type: 'paragraph', content: [text('click', [{ type: 'link', attrs: { href } }])] })),
        ...[...SCRIPT_URLS, ...OFF_SITE_RELATIVE].map((src) => ({ type: 'image', attrs: { src, alt: 'x' } })),
      ],
    })
    expect(r.html).not.toMatch(/<a\b/)
    expect(r.html).not.toMatch(/<img\b/)
    expect(r.html).not.toMatch(/javascript|vbscript|data:|file:/i)
    expect(r.html).toContain('<p>click</p>')
  })

  it('escape markup in text and in attribute values', () => {
    const r = renderPost({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('</p><script>alert(1)</script><img src=x onerror=alert(1)>')] },
        { type: 'image', attrs: { src: 'https://cdn.example/x.webp', alt: '" onerror="alert(1)', title: "'><script>alert(1)</script>" } },
        { type: 'paragraph', content: [text('link', [{ type: 'link', attrs: { href: 'https://example.com/"><script>alert(1)</script>' } }])] },
      ],
    })
    // Inside a double-quoted attribute, "<script>" is inert text; what matters is that no value can
    // end early. Blank every quoted value and check nothing executable is left in the markup.
    const markup = r.html.replace(/="[^"]*"/g, '=""')
    expect(markup).not.toContain('<script')
    for (const tag of markup.match(/<[^>]*>/g) ?? []) expect(tag).not.toMatch(/\son\w+=/i)
    expect(r.html).toContain('alt="&quot; onerror=&quot;alert(1)"')
    expect(r.html).toContain('&lt;/p&gt;&lt;script&gt;')
  })

  it('drop event-handler and style attributes on every node type', () => {
    const evil = { onclick: 'alert(1)', onmouseover: 'alert(1)', style: 'background:url(javascript:alert(1))', class: 'x', id: 'login' }
    const r = renderPost({
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: evil, content: [text('p', [{ type: 'bold', attrs: evil }])] },
        { type: 'heading', attrs: { level: 2, ...evil }, content: [text('h')] },
        { type: 'blockquote', attrs: evil, content: [{ type: 'paragraph', content: [text('q')] }] },
        { type: 'callout', attrs: { tone: '"><script>alert(1)</script>', ...evil }, content: [{ type: 'paragraph', content: [text('c')] }] },
        { type: 'bulletList', attrs: evil, content: [{ type: 'listItem', attrs: evil, content: [{ type: 'paragraph', content: [text('li')] }] }] },
      ],
    })
    expect(r.html).not.toMatch(/\son\w+=/i)
    expect(r.html).not.toContain('style=')
    expect(r.html).not.toContain('<script')
    expect(r.html).not.toContain('javascript')
  })

  it('limit headings to H2 and H3 (no H1 that could pose as the page title)', () => {
    const r = renderPost({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [text('Fake title')] }] })
    expect(r.html).not.toContain('<h1')
  })
})

describe('JSON-LD', () => {
  it('cannot be closed early by "</script>" in editable content', () => {
    const html = renderToStaticMarkup(
      createElement(JsonLd, { data: { name: '</script><script>alert(1)</script>', description: '<!-- <script>' } }),
    )
    expect(html.match(/<\/script>/gi)).toHaveLength(1) // only the real closing tag
    expect(html).not.toContain('<script>alert')
    expect(html).not.toContain('<!--')
    // Still valid JSON that decodes back to the original text.
    const json = html.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')
    expect(JSON.parse(json).name).toBe('</script><script>alert(1)</script>')
  })
})
