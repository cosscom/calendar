/** Friendly copy for Better Auth's `?error=` codes after a failed linkSocial. */

const LINK_ERROR_COPY: Record<string, string> = {
  account_already_linked_to_different_user:
    "That Google account is already connected to a different kloq account. Disconnect it there first, or use another Google account.",
  email_doesnt_match:
    "Google returned a different email than expected. Try again and pick the account you meant.",
};

export function linkErrorMessage(code: string): string {
  return (
    LINK_ERROR_COPY[code] ??
    `Google connect failed (${code.replaceAll("_", " ")}).`
  );
}
