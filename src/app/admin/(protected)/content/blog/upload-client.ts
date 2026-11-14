/** Browser helper: send an image to the blog upload route and get its public URL back. */
export async function uploadBlogImage(file: File, kind: 'cover' | 'inline', alt = ''): Promise<{ url: string } | { error: string }> {
  if (file.size > 10 * 1024 * 1024) return { error: 'Images must be smaller than 10 MB.' }
  const fd = new FormData()
  fd.set('file', file)
  fd.set('kind', kind)
  fd.set('alt', alt)
  try {
    const res = await fetch('/admin/content/blog/upload', { method: 'POST', body: fd })
    const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
    if (!res.ok || !body.url) return { error: body.error ?? 'Upload failed. Please try again.' }
    return { url: body.url }
  } catch {
    return { error: 'Upload failed. Check your connection and try again.' }
  }
}
