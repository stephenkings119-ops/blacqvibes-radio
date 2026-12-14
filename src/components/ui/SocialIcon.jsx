const PATHS = {
  facebook: (
    <path
      d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5V11H8.5v3H11v7h2.5Z"
      fill="currentColor"
    />
  ),
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="17.3" cy="6.7" r="1.3" fill="currentColor" />
    </>
  ),
  youtube: (
    <>
      <rect x="2.8" y="5.5" width="18.4" height="13" rx="3.8" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M10.2 9.3v5.4l4.8-2.7-4.8-2.7Z" fill="currentColor" />
    </>
  ),
  tiktok: (
    <path
      d="M16.6 3c.4 2.4 1.9 4 4.4 4.4v3c-1.6 0-3-.5-4.4-1.4v6.2a5.3 5.3 0 1 1-5.3-5.3c.3 0 .7 0 1 .1v3.2a2.1 2.1 0 1 0 1.7 2V3h2.6Z"
      fill="currentColor"
    />
  ),
  x: (
    <path
      d="M4 3l6 8.1L4.4 21h2.4l4.3-7.2 3.7 7.2H20l-6.3-8.5L19.4 3h-2.4l-3.9 6.5L9.6 3H4Z"
      fill="currentColor"
    />
  ),
  whatsapp: (
    <path
      d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Zm4.5 12.1c-.3.6-1.4 1.2-1.9 1.2-.5.1-1 .3-3.3-.7-2.8-1.2-4.6-4-4.7-4.2-.2-.2-1.2-1.5-1.2-2.9s.8-2.1 1-2.3c.3-.3.6-.3.8-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.6c-.2.2-.3.4-.1.7.2.3.8 1.3 1.7 2.1 1.2 1.1 2.2 1.4 2.5 1.5.3.1.5.1.7-.2l1-1.2c.2-.2.4-.2.7-.1l2.1 1c.3.1.5.3.6.4 0 .1 0 .6-.1 1.1Z"
      fill="currentColor"
    />
  ),
  telegram: (
    <path
      d="M21.9 3.2 18.8 18c-.2 1-.8 1.3-1.7.8l-4.7-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.4-5.2 9.4-8.5c.4-.4-.1-.6-.7-.2L7 11.7 2.7 10.4c-1-.3-1-1 .2-1.4l16.8-6.5c.8-.3 1.5.2 1.4 1Z"
      fill="currentColor"
    />
  ),
  soundcloud: (
    <>
      <path d="M2 18.5h.4v-5H2a1.5 1.5 0 0 0 0 5Zm2.2 0h.5v-7h-.5a1 1 0 0 0 0 7Zm2.2 0h.5v-8.5h-.5a1 1 0 0 0 0 8.5Zm2.2 0h.5V8h-.5a1 1 0 0 0 0 10.5Z" fill="currentColor" />
      <path
        d="M12 17.5h5.5a3.5 3.5 0 0 0 1.2-6.7 5 5 0 0 0-9.4-1.5A4.5 4.5 0 0 0 12 17.5Z"
        fill="currentColor"
      />
    </>
  ),
  spotify: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7.6 9.6c3-1 6.2-.7 8.8.8M8.1 12.1c2.4-.8 5-.5 7 .7M8.6 14.5c1.9-.6 3.9-.4 5.5.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </>
  ),
  custom: (
    <>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </>
  ),
};

export default function SocialIcon({ platform, className = "social-icon" }) {
  const content = PATHS[platform] || PATHS.custom;
  return (
    <svg aria-hidden="true" className={className} focusable="false" viewBox="0 0 24 24">
      {content}
    </svg>
  );
}
