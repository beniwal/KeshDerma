import { describe, expect, it } from 'vitest'
import { parseYouTubeId, youTubeEmbedUrl, youTubeThumbnail, youTubeWatchUrl } from '@/lib/reviews/youtube'

const ID = 'dQw4w9WgXcQ'

describe('parseYouTubeId', () => {
  it.each([
    [ID],
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://youtube.com/watch?v=${ID}&t=42s&list=PL123`],
    [`https://m.youtube.com/watch?feature=share&v=${ID}`],
    [`https://youtu.be/${ID}`],
    [`https://youtu.be/${ID}?si=abcdef`],
    [`youtu.be/${ID}`],
    [`www.youtube.com/watch?v=${ID}`],
    [`https://www.youtube.com/embed/${ID}`],
    [`https://www.youtube-nocookie.com/embed/${ID}?autoplay=1`],
    [`https://www.youtube.com/shorts/${ID}`],
    [`https://www.youtube.com/live/${ID}?feature=shared`],
    [`https://www.youtube.com/v/${ID}`],
    [`  https://www.youtube.com/watch?v=${ID}  `],
  ])('extracts the id from %s', (input) => {
    expect(parseYouTubeId(input)).toBe(ID)
  })

  it.each([
    [''],
    [null],
    [undefined],
    ['not a url'],
    ['dQw4w9WgXc'], // 10 characters
    ['dQw4w9WgXcQQ'], // 12 characters
    ['https://vimeo.com/123456789'],
    [`https://evil.example/watch?v=${ID}`],
    [`https://youtube.com.evil.example/watch?v=${ID}`],
    ['https://www.youtube.com/watch?v=short'],
    ['https://www.youtube.com/@clinicchannel'],
    ['javascript:alert(1)'],
  ])('rejects %s', (input) => {
    expect(parseYouTubeId(input as string | null | undefined)).toBeNull()
  })

  it('only returns ids the database check accepts', () => {
    const id = parseYouTubeId(`https://youtu.be/${ID}`)!
    expect(id).toMatch(/^[A-Za-z0-9_-]{11}$/)
  })
})

describe('YouTube URLs', () => {
  it('uses the hqdefault thumbnail, the privacy-enhanced autoplay embed and the watch page', () => {
    expect(youTubeThumbnail(ID)).toBe(`https://i.ytimg.com/vi/${ID}/hqdefault.jpg`)
    expect(youTubeEmbedUrl(ID)).toMatch(new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${ID}\\?autoplay=1`))
    expect(youTubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`)
  })
})
