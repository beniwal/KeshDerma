/**
 * Three overlapping circles for Vata, Pitta and Kapha with the emblem colours: a quiet visual
 * for Prakriti (constitution) without stock imagery. Labels come from the dictionary.
 */
export function TridoshaDiagram({ labels, caption }: { labels: [string, string, string]; caption?: string }) {
  const [vata, pitta, kapha] = labels
  return (
    <figure className="relative mx-auto w-full max-w-[22rem]">
      <svg viewBox="0 0 320 300" className="w-full" role="img" aria-label={labels.join(', ')}>
        <defs>
          <radialGradient id="kd-dosha-v" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#dde9d8" />
            <stop offset="100%" stopColor="#c6dbbf" stopOpacity="0.55" />
          </radialGradient>
          <radialGradient id="kd-dosha-p" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#f6ebd0" />
            <stop offset="100%" stopColor="#eedcaa" stopOpacity="0.6" />
          </radialGradient>
          <radialGradient id="kd-dosha-k" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#eff5ec" />
            <stop offset="100%" stopColor="#dde9d8" stopOpacity="0.7" />
          </radialGradient>
        </defs>
        <g style={{ mixBlendMode: 'multiply' }}>
          <circle cx="160" cy="105" r="82" fill="url(#kd-dosha-v)" stroke="#2e7838" strokeOpacity="0.35" />
          <circle cx="112" cy="190" r="82" fill="url(#kd-dosha-p)" stroke="#a87818" strokeOpacity="0.45" />
          <circle cx="208" cy="190" r="82" fill="url(#kd-dosha-k)" stroke="#1e6232" strokeOpacity="0.3" />
        </g>
        <circle cx="160" cy="162" r="20" fill="#ffffff" stroke="#c09024" strokeWidth="1" />
        <path d="M160 172 V160" stroke="#a87818" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M160 161 C 156 161 153 158 152.5 153.5 C 157 153.5 160 156 160 161 Z" fill="#c09024" />
        <path d="M160 161 C 164 161 167 158 167.5 153.5 C 163 153.5 160 156 160 161 Z" fill="#c09024" />
        <text x="160" y="78" textAnchor="middle" className="fill-green-900 font-display text-[22px] font-medium">
          {vata}
        </text>
        <text x="92" y="222" textAnchor="middle" className="fill-gold-800 font-display text-[22px] font-medium">
          {pitta}
        </text>
        <text x="228" y="222" textAnchor="middle" className="fill-green-800 font-display text-[22px] font-medium">
          {kapha}
        </text>
      </svg>
      {caption && <figcaption className="mt-2 text-center text-[0.8rem] font-semibold tracking-[0.16em] text-muted uppercase">{caption}</figcaption>}
    </figure>
  )
}
