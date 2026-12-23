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
  const resendKey = String(raw.resend_api_key ?? '').trim();
  // Node quotes a key it cannot put in a header, and that message would end up in the log.
  if (/[^\x21-\x7e]/.test(resendKey)) throw new Error(`resend_api_key in ${file} holds a space, line break or other character that does not belong in a key`);
  return { emails: raw.emails.map(normalise), resendKey, mailFrom: raw.mail_from ?? '' };
}
