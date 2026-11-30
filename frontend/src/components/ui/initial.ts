/** First letter of a name for avatars (handles Cyrillic and surrogate pairs). */
export function initialOf(name: string): string {
  const [first] = Array.from(name.trim());
  return (first ?? "?").toLocaleUpperCase();
}
