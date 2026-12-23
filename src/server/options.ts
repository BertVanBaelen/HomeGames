import { readFileSync } from 'node:fs';

export interface Options {
  emails: string[];
  resendKey: string;
  mailFrom: string;
}

export const normalise = (email: string): string => email.trim().toLowerCase();

/** Throws when the file cannot be understood: starting with an empty list would remove every passkey. */
export function loadOptions(file: string): Options {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(raw?.emails) || !raw.emails.every((e: unknown) => typeof e === 'string')) throw new Error(`${file} has no list of emails`);
  return { emails: raw.emails.map(normalise), resendKey: raw.resend_api_key ?? '', mailFrom: raw.mail_from ?? '' };
}
