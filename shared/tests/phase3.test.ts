import { describe, expect, it } from 'vitest';
import { escapeHtml, renderSafeEmailTemplate, sanitizeCsvCell } from '../src/index.js';

describe('Phase 3 Security & Sanitization Utilities', () => {
  it('escapes HTML injection in email template variables', () => {
    const rendered = renderSafeEmailTemplate(
      '<p>Hello {{candidateName}}</p>',
      { candidateName: '<script>alert("xss")</script>' },
      true
    );
    expect(rendered).toBe('<p>Hello &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;</p>');
    expect(escapeHtml("A & B 'C'")).toBe('A &amp; B &#39;C&#39;');
  });

  it('neutralizes CSV formula injection prefixes', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(sanitizeCsvCell('Normal Name')).toBe('"Normal Name"');
  });
});
