import { describe, expect, it } from 'vitest'
import { renderPost } from '@/lib/blog/render'

describe('renderPost', () => {
  it('renders schema nodes to HTML with heading anchors and a TOC', () => {
    const r = renderPost({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Hello ' }, { type: 'text', text: 'world', marks: [{ type: 'bold' }] }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Daily routine' }] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Oil the scalp' }] }] }] },
        { type: 'callout', attrs: { tone: 'caution' }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'See a doctor if…' }] }] },
        { type: 'image', attrs: { src: 'https://cdn.example/x.webp', alt: 'Scalp oiling' } },
      ],
    })
    expect(r.html).toContain('<p>Hello <strong>world</strong></p>')
    expect(r.html).toContain('<h2 id="daily-routine">Daily routine</h2>')
    expect(r.html).toContain('<ul><li><p>Oil the scalp</p></li></ul>')
    expect(r.html).toContain('<aside data-tone="caution" class="kd-callout" data-callout="">')
    expect(r.html).toMatch(/<img[^>]+src="https:\/\/cdn\.example\/x\.webp"[^>]+alt="Scalp oiling"/)
    expect(r.toc).toEqual([{ id: 'daily-routine', text: 'Daily routine', level: 2 }])
    expect(r.text).toBe('Hello world\nDaily routine\nOil the scalp\nSee a doctor if…')
    expect(r.readingMinutes).toBe(1)
  })

  it('strips unknown nodes, attributes and scripts', () => {
    const r = renderPost({
      type: 'doc',
      content: [
        { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] },
        { type: 'paragraph', attrs: { onclick: 'x()' }, content: [{ type: 'text', text: '<b>not html</b>', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] },
        { type: 'youtube', attrs: { src: 'https://www.youtube.com/embed/x' } },
      ],
    })
    expect(r.html).toBe('<p>alert(1)</p><p>&lt;b&gt;not html&lt;/b&gt;</p>')
    expect(r.html).not.toContain('<script')
    expect(r.html).not.toContain('onclick')
    expect(r.html).not.toContain('javascript:')
  })

  it('marks external links and leaves internal links alone', () => {
    const r = renderPost(
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'ext', marks: [{ type: 'link', attrs: { href: 'https://who.int' } }] },
              { type: 'text', text: ' int', marks: [{ type: 'link', attrs: { href: 'https://keshderma.example/en/book' } }] },
            ],
          },
        ],
      },
      { siteOrigin: 'https://keshderma.example' },
    )
    expect(r.html).toContain('<a target="_blank" rel="noopener noreferrer" href="https://who.int">ext</a>')
    expect(r.html).toContain('<a href="https://keshderma.example/en/book"> int</a>')
  })
})
