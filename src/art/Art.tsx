// Lean 原創圖形。直接內嵌 SVG，線條跟著 currentColor，明暗主題共用一份。

/** 字標：四個字母由直立漸漸傾斜，朱橘圓點是停下來的位置。 */
export function Wordmark() {
  return (
    <svg className="wordmark" viewBox="0 0 132 44" width="72" height="24" fill="none" stroke="currentColor" strokeWidth="7.5" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4v33.250h18" />
      <path transform="translate(28 41) skewX(-5)" d="M4.250-14.500h22.500a11.250 11.250 0 1 0-3.500 8.200" />
      <g transform="translate(59 41) skewX(-10)">
        <circle cx="13.500" cy="-14.250" r="10.250" />
        <path d="M24-28.500V0" />
      </g>
      <path transform="translate(90 41) skewX(-15)" d="M4.250-28.500V0M4.250-13.500c0-6.500 3.700-11 8.750-11s8.500 3.500 8.500 10V0" />
      <circle cx="125" cy="35.500" r="5.500" fill="var(--brand)" stroke="none" />
    </svg>
  )
}

/** 收音機：刻度數等於媒體數，指針停在目前這一家。純裝飾。 */
export function Radio({ position, total }: { position: number; total: number }) {
  const gap = total > 1 ? 136 / (total - 1) : 0
  return (
    <svg className="radio" viewBox="0 0 208 172" width="87" height="72" fill="none" stroke="currentColor" strokeWidth="4.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M152 44 180 9M52 44V32q0-9 9-9h62q9 0 9 9v12M58 156v10M150 156v10" />
      <circle cx="181" cy="8" r="5" fill="var(--brand)" stroke="none" />
      <rect x="6" y="44" width="196" height="112" rx="16" fill="var(--surface)" />
      <path d="M6 82h196" />
      {Array.from({ length: total }, (_, tick) => (
        <path key={tick} d={`M${36 + tick * gap} 58v10`} strokeWidth="3" />
      ))}
      <path className="radio-needle" d="M36 52v22" stroke="var(--brand)" strokeWidth="7" style={{ transform: `translateX(${position * gap}px)` }} />
      <circle cx="54" cy="119" r="21" />
      <circle cx="154" cy="119" r="21" />
      <circle cx="59" cy="116" r="7.500" fill="currentColor" stroke="none" />
      <circle cx="159" cy="116" r="7.500" fill="currentColor" stroke="none" />
      <path d="M94 124q10 10 20 0" />
    </svg>
  )
}
