import { ValidationResult } from '../types/common';

/**
 * Validates an alias prefix according to the following rules:
 * - Length between 3 and 64 characters inclusive
 * - Only alphanumeric characters (a-z, A-Z, 0-9), dots (.), and hyphens (-) allowed
 * - Must NOT start or end with a dot or hyphen
 * - Must NOT contain consecutive dots (..) or consecutive hyphens (--)
 */
export function validatePrefix(prefix: string): ValidationResult {
  const errors: string[] = [];

  // Check length
  if (prefix.length < 3 || prefix.length > 64) {
    errors.push('Prefix must be between 3 and 64 characters');
  }

  // Check allowed characters
  if (!/^[a-zA-Z0-9.\-]+$/.test(prefix)) {
    errors.push('Prefix can only contain alphanumeric characters, dots, and hyphens');
  }

  // Check start/end characters
  if (/^[.\-]/.test(prefix)) {
    errors.push('Prefix must not start with a dot or hyphen');
  }
  if (/[.\-]$/.test(prefix)) {
    errors.push('Prefix must not end with a dot or hyphen');
  }

  // Check consecutive dots or hyphens
  if (/\.\./.test(prefix)) {
    errors.push('Prefix must not contain consecutive dots');
  }
  if (/--/.test(prefix)) {
    errors.push('Prefix must not contain consecutive hyphens');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates a forwarding email address according to RFC 5322 basic format.
 * - Must have local-part@domain format
 * - Local part: allows alphanumeric, dots, underscores, hyphens, plus signs
 * - Domain: must have at least one dot, valid domain characters
 */
export function validateForwardingAddress(email: string): ValidationResult {
  const errors: string[] = [];

  if (!email || email.trim().length === 0) {
    errors.push('Email address is required');
    return { valid: false, errors };
  }

  // Split into local and domain parts
  const atIndex = email.lastIndexOf('@');
  if (atIndex === -1) {
    errors.push('Email address must contain an @ symbol');
    return { valid: false, errors };
  }

  const localPart = email.substring(0, atIndex);
  const domain = email.substring(atIndex + 1);

  // Validate local part
  if (localPart.length === 0) {
    errors.push('Email local part must not be empty');
  } else if (!/^[a-zA-Z0-9._%+\-]+$/.test(localPart)) {
    errors.push('Email local part contains invalid characters');
  }

  // Validate domain
  if (domain.length === 0) {
    errors.push('Email domain must not be empty');
  } else {
    // Domain must have at least one dot
    if (!domain.includes('.')) {
      errors.push('Email domain must contain at least one dot');
    }

    // Domain characters validation
    if (!/^[a-zA-Z0-9.\-]+$/.test(domain)) {
      errors.push('Email domain contains invalid characters');
    }

    // Domain must not start or end with dot or hyphen
    if (/^[.\-]/.test(domain) || /[.\-]$/.test(domain)) {
      errors.push('Email domain must not start or end with a dot or hyphen');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
