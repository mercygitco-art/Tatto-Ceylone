import { socialProfiles } from "@/app/ui/social-links";

type SocialProfileName = (typeof socialProfiles)[number]["name"];

export default function SocialIcon({ name }: { name: SocialProfileName }) {
  if (name === "Facebook") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor" d="M13.4 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.5 1.6-1.5h1.7V3.9c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3V10H7.2v3h2.8v8h3.4Z" />
      </svg>
    );
  }

  if (name === "Instagram") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17.5" cy="6.8" r="1" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M20.5 11.7a8.4 8.4 0 0 1-12.4 7.4L3 20l.9-4.8a8.4 8.4 0 1 1 16.6-3.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M8.2 7.1c.3-.3.8-.2 1 .2l1 2c.1.3.1.6-.1.8l-.6.7a9.5 9.5 0 0 0 3.7 3.7l.7-.6c.2-.2.5-.2.8-.1l2 1c.4.2.5.7.2 1-.5.7-1.3 1.1-2.2.9a11.8 11.8 0 0 1-7.5-7.5c-.2-.8.2-1.7 1-2.1Z" fill="currentColor" />
    </svg>
  );
}
