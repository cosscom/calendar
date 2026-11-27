import en from "../../../../packages/kloq/messages/en.json";

export const dynamic = "force-static";

/**
 * Every string the calendar prints, in English, as the i18next namespace file a
 * host translates: `curl https://www.kloq.dev/messages/en.json > locales/en/kloq.json`.
 * The same file the npm package ships as `@kloq/kloq/messages/en.json`.
 */
export function GET() {
  return new Response(`${JSON.stringify(en, null, 2)}\n`, {
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
