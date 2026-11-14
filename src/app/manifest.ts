import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'KeshDerma Clinic',
    short_name: 'KeshDerma',
    description: 'Complete Hair & Skin Care with Ayurveda',
    start_url: '/',
    display: 'standalone',
    background_color: '#fbf8f1',
    theme_color: '#0b3d1b',
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
