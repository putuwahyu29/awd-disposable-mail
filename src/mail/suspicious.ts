const EXECUTABLE_EXTENSIONS = ['.exe', '.bat', '.cmd', '.scr', '.js', '.vbs', '.msi', '.ps1', '.com', '.pif'];

const PHISHING_PATTERNS = [
  /bit\.ly/i, /tinyurl\.com/i, /goo\.gl/i,
  /verify.*account/i, /confirm.*identity/i,
  /suspend/i, /account.*terminat/i,
  /login.*immediately/i, /update.*payment/i,
  /paypal.*\.(?!com)/i, /apple.*\.(?!com)/i, /microsoft.*\.(?!com)/i,
];

export interface SuspiciousResult {
  isSuspicious: boolean;
  reason: string | null;
}

/**
 * Detects suspicious emails based on attachment types and URL patterns.
 */
export function detectSuspicious(
  attachmentFilenames: string[],
  bodyText: string
): SuspiciousResult {
  // Check for executable attachments
  for (const filename of attachmentFilenames) {
    const lower = filename.toLowerCase();
    for (const ext of EXECUTABLE_EXTENSIONS) {
      if (lower.endsWith(ext)) {
        return { isSuspicious: true, reason: `Executable attachment: ${filename}` };
      }
    }
  }

  // Check for phishing URL patterns in body
  for (const pattern of PHISHING_PATTERNS) {
    if (pattern.test(bodyText)) {
      return { isSuspicious: true, reason: `Suspicious URL/content pattern detected` };
    }
  }

  return { isSuspicious: false, reason: null };
}
