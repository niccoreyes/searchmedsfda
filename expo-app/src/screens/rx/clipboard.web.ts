/**
 * Rejects when nothing was copied. WebKit allows a copy only while the press is being handled,
 * so call this directly from it, with nothing awaited before.
 */
export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
