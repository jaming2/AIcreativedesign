export default function Logo({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#2457d6" />
      <circle cx="11" cy="9" r="2.6" fill="#fff" />
      <circle cx="11" cy="23" r="2.6" fill="#fff" />
      <circle cx="22" cy="16" r="2.6" fill="#fff" />
      <path d="M11 11.6v8.8M11 16h8" stroke="#fff" strokeWidth="2" fill="none" />
    </svg>
  )
}
