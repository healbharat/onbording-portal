/**
 * Escapes HTML special characters in untrusted variables before interpolating into email HTML.
 */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely renders an email template by HTML-escaping all variable values.
 */
export function renderSafeEmailTemplate(
  template: string,
  variables: Record<string, string>,
  escapeValues = true
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    const val = variables[key] ?? '';
    return escapeValues ? escapeHtml(val) : val;
  });
}

/**
 * Protects CSV exports against spreadsheet formula injection (=, +, -, @, tab, CR).
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmedStart = str.trimStart();
  const neutralized = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
