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
