/**
 * Sanitizes HTML email content by removing dangerous elements.
 * Removes: script tags, event handlers, iframe, object/embed, javascript: URLs
 * Preserves: safe structural HTML (p, div, span, a, img, table, etc.)
 */
export function sanitizeHtml(html: string): string {
  let sanitized = html;

  // Remove script tags and content
  sanitized = sanitized.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  sanitized = sanitized.replace(/<script[^>]*\/>/gi, '');

  // Remove iframe, object, embed, applet tags
  sanitized = sanitized.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');
  sanitized = sanitized.replace(/<iframe[^>]*\/>/gi, '');
  sanitized = sanitized.replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '');
  sanitized = sanitized.replace(/<embed[^>]*\/?>/gi, '');
  sanitized = sanitized.replace(/<applet\b[^<]*(?:(?!<\/applet>)<[^<]*)*<\/applet>/gi, '');

  // Remove event handlers (on*)
  sanitized = sanitized.replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Remove javascript: URLs
  sanitized = sanitized.replace(/href\s*=\s*["']?\s*javascript:[^"'>]*/gi, 'href="#"');
  sanitized = sanitized.replace(/src\s*=\s*["']?\s*javascript:[^"'>]*/gi, 'src=""');
  sanitized = sanitized.replace(/action\s*=\s*["']?\s*javascript:[^"'>]*/gi, 'action=""');

  // Remove data: URLs in src (potential XSS vector)
  sanitized = sanitized.replace(/src\s*=\s*["']?\s*data:text\/html[^"'>]*/gi, 'src=""');

  return sanitized;
}
