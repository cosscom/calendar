/**
 * EmailPort — the seam between Better Auth's transactional emails and whatever
 * actually sends them. Resend arrives with the hosting decision (PLAN.app.md,
 * milestone 5); until then the console adapter prints the link so local
 * sign-up and password reset are testable without a mail provider.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  /** Plain text body. Templates land with the real provider. */
  text: string;
}

export interface EmailPort {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Dev adapter. Deliberately loud: an unverifiable email address in local dev
 * should be an inconvenience, not a mystery.
 */
export const consoleEmailPort: EmailPort = {
  async send({ to, subject, text }) {
    console.info(
      `\n[email:dev] to=${to}\n[email:dev] subject=${subject}\n${text}\n`,
    );
  },
};

/** Swapped for a Resend-backed adapter once the API key exists. */
export const emailPort: EmailPort = consoleEmailPort;
