/** Nur interne Pfade als Rücksprungziel zulassen (kein Open Redirect). */
export function safeNext(next: string | null): string {
  if (!next?.startsWith('/')) return '/';
  // Auflösen wie der Browser: "//host", "/\\host" und Steuerzeichen führen sonst nach draußen
  const here = 'http://jotion.invalid';
  try {
    const u = new URL(next, here);
    return u.origin === here ? u.pathname + u.search + u.hash : '/';
  } catch {
    return '/';
  }
}
