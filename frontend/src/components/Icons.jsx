/* Iconos de línea estilo Suno: SVG inline, stroke 1.8, monocromos. */
const P = {
  sparkle: (
    <>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
      <path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
    </>
  ),
  library: (
    <>
      <rect x="3.5" y="4.5" width="4" height="15" rx="1" />
      <rect x="10" y="4.5" width="4" height="15" rx="1" />
      <path d="M16.8 5.6l3.4 13" />
    </>
  ),
  play: <path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="7" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
      <rect x="13.6" y="5.5" width="3.4" height="13" rx="1" fill="currentColor" stroke="none" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M15.8 15.8L20 20" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11" />
      <path d="M7.5 11.5L12 16l4.5-4.5" />
      <path d="M5 19.5h14" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 6.5h15" />
      <path d="M9 6.5V4.8c0-.7.6-1.3 1.3-1.3h3.4c.7 0 1.3.6 1.3 1.3v1.7" />
      <path d="M6.5 6.5l1 13c.1.8.7 1.4 1.5 1.4h6c.8 0 1.4-.6 1.5-1.4l1-13" />
      <path d="M10 10.5v6M14 10.5v6" />
    </>
  ),
  sliders: (
    <>
      <path d="M5 7.5h6M15 7.5h4M5 16.5h3M12 16.5h7" />
      <circle cx="13" cy="7.5" r="2" />
      <circle cx="10" cy="16.5" r="2" />
    </>
  ),
  chevron: <path d="M6 9.5l6 6 6-6" />,
  music: (
    <>
      <path d="M9 18.5V6l10-2.5V16" />
      <circle cx="6.7" cy="18.7" r="2.4" />
      <circle cx="16.7" cy="16.2" r="2.4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.6 2.3 4 5.2 4 8.5s-1.4 6.2-4 8.5c-2.6-2.3-4-5.2-4-8.5s1.4-6.2 4-8.5z" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5.4l3.4 2" />
    </>
  ),
}

export default function Icon({ name, size = 18, className = '' }) {
  return (
    <svg
      className={'icon ' + className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {P[name]}
    </svg>
  )
}
