/** A list version such as `2026.12.10.0810` starts with its date. */
export function listDate(version: string): string | undefined {
  const [year, month, day] = version.split('.').map(Number);
  if (!year || !month || !day || month > 12 || day > 31) return undefined;
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${day} ${months[month - 1]} ${year}`;
}
