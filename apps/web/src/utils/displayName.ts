/** First + last token for greetings (falls back sensibly for single names). */
export function displayNameForGreeting(fullName?: string | null): string {
  if (!fullName?.trim()) return 'there';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1]}`;
}
