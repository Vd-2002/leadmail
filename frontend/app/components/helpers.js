/** Assemble full email text from structured draft fields. */
export function formatFullEmail(mail) {
  if (!mail) return "";
  return [mail.greeting, mail.body, mail.signature]
    .map((part) => (part || "").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** Count words in the email body. */
export function countWords(text) {
  if (!text || !text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}

/** Human-readable remaining time until a UTC ISO expiration timestamp (display only). */
export function formatTimeRemaining(expiresAt) {
  if (!expiresAt) return "";
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "Expired";
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 60) {
    return `Expires in ${Math.max(1, totalMinutes)} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  if (hours === 1) return "Expires in 1 hour";
  return `Expires in ${hours} hours`;
}
