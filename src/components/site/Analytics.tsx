import Script from 'next/script'
import { getSiteSettings } from '@/lib/settings'

/**
 * Loads the analytics provider chosen in Admin → Settings, after the page is idle,
 * so it never competes with the first paint on slow connections.
 */
export async function Analytics() {
  const { analytics } = await getSiteSettings()
  if (analytics.provider === 'ga4' && /^G-[A-Z0-9]+$/.test(analytics.id)) {
    return (
      <>
        <Script src={`https://www.googletagmanager.com/gtag/js?id=${analytics.id}`} strategy="lazyOnload" />
        <Script id="ga4" strategy="lazyOnload">
          {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${analytics.id}',{anonymize_ip:true});`}
        </Script>
      </>
    )
  }
  if (analytics.provider === 'plausible' && /^[a-z0-9.-]+$/i.test(analytics.id)) {
    return <Script src="https://plausible.io/js/script.js" data-domain={analytics.id} strategy="lazyOnload" />
  }
  return null
}

/** Fire a funnel event from client code (no-op when no provider is loaded). */
export const trackEventScript = `window.kdTrack=function(n,p){try{if(window.gtag)window.gtag('event',n,p||{});if(window.plausible)window.plausible(n,{props:p||{}})}catch(e){}}`
