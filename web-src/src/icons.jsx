const P = {
  server: <><rect x="5" y="3" width="14" height="7" rx="1.5"/><rect x="5" y="14" width="14" height="7" rx="1.5"/><path d="M8 6.5h.01M8 17.5h.01M12 6.5h4M12 17.5h4"/></>,
  pc: <><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/></>,
  laptop: <><rect x="5" y="5" width="14" height="10" rx="1.2"/><path d="M3 19h18l-2-4H5z"/></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></>,
  camera: <><rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3"/><circle cx="9.5" cy="12" r="2.3"/></>,
  light: <><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></>,
  sensor: <><path d="M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0z"/><path d="M12 9v6"/><path d="M18 5c1.3 1 1.3 3 0 4M20 3c2.6 2 2.6 6 0 8"/></>,
  printer: <><path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="1.5"/><rect x="7" y="14" width="10" height="7"/></>,
  router: <><rect x="3" y="12" width="18" height="7" rx="1.5"/><path d="M7 12V8M17 12V8M7 15.5h.01M10 15.5h.01"/></>,
}
export default function Icon({ type, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
         strokeLinecap="round" strokeLinejoin="round">{P[type] || P.pc}</svg>
  )
}
