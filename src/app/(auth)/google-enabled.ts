import "server-only";

/**
 * Is Google sign-in actually available?
 *
 * The same question `identity/auth.ts` asks when it decides whether to
 * register the provider, asked the same way — from the environment — rather
 * than by probing the Better Auth instance. A probe would couple the login
 * page to the shape of a config object and would have to run on every render;
 * two reads of one env pair cannot disagree.
 *
 * The button is conditional because an unregistered provider does not fail
 * politely: pressing it would take the user to a 404 from the auth handler.
 * A calendar that works without Google has to *look* like one.
 */
export function googleSignInEnabled(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}
