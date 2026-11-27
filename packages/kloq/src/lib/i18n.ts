/**
 * i18n — the calendar's strings.
 *
 * Every string the calendar prints is a key in `EN` (`lib/messages/en.ts`).
 * English is the only language shipped. A host changes any of it two ways:
 * `<Kloq messages>`, a dictionary of overrides, or `<Kloq t>`, the lookup
 * function its own i18n library already gives it.
 *
 * The catalogue is written in i18next's JSON format, because that is what most
 * hosts already have: flat `snake_case` keys, `{{name}}` placeholders, and a
 * `_one` / `_other` suffix per plural form. So the English ships as a namespace
 * file a translation pipeline can take as is, and i18next's `t` can be passed
 * straight in.
 *
 * Messages are plain strings on purpose, not functions: a dictionary of strings
 * crosses the server/client boundary and sits in a JSON file a translator can
 * edit.
 *
 * - `{{name}}` is a placeholder, filled from the `vars` of the call.
 * - A key ending `_one` / `_other` is one plural form of the key before the
 *   suffix. `t.n("count_events", 3)` picks the form `Intl.PluralRules` asks for
 *   in the active locale, so a translation may add `_zero`, `_two`, `_few` and
 *   `_many` where its language has them, and falls back to `_other`.
 */

import { EN } from "./messages/en";

type En = typeof EN;

/** Plural categories, as `Intl.PluralRules` names them. */
type PluralCategory = "zero" | "one" | "two" | "few" | "many" | "other";

type PluralSuffixed = {
  [K in keyof En]: K extends `${string}_${PluralCategory}` ? K : never;
}[keyof En];

/** A key that takes a count: `"count_events"` for `count_events_one` / `count_events_other`. */
export type KloqPluralKey = {
  [K in keyof En]: K extends `${infer Base}_other` ? Base : never;
}[keyof En];

/** A key with one form. */
export type KloqMessageKey = Exclude<keyof En, PluralSuffixed>;

type Placeholders<S> = S extends `${string}{{${infer Name}}}${infer Rest}`
  ? Name | Placeholders<Rest>
  : never;

type Value = string | number;

type VarsOf<S> = [Placeholders<S>] extends [never]
  ? [vars?: undefined]
  : [vars: Record<Placeholders<S>, Value>];

type PluralVarsOf<S> = [Exclude<Placeholders<S>, "count">] extends [never]
  ? [vars?: undefined]
  : [vars: Record<Exclude<Placeholders<S>, "count">, Value>];

/**
 * What `<Kloq messages>` takes: any subset of the calendar's strings. Missing
 * keys read in English.
 */
export type KloqMessages = {
  [K in KloqMessageKey | `${KloqPluralKey}_${PluralCategory}`]?: string;
};

/**
 * A complete translation: every single-form key and the `_other` form of every
 * plural. The other plural forms are optional — a language without them
 * (Japanese has only `other`) leaves them out.
 */
export type KloqLocaleMessages = KloqMessages & {
  [K in KloqMessageKey | `${KloqPluralKey}_other`]: string;
};

/**
 * What `<Kloq t>` takes: the host's own lookup — i18next's `t`, or anything
 * shaped like it. It is called with one of the calendar's keys and the values
 * for its placeholders, and a counted string is asked for by its base key with
 * `count` among the values, the way i18next resolves plurals. Returning the
 * key, an empty string or nothing means "not translated", and the calendar
 * prints its English.
 */
export type KloqTranslator = (key: string, vars?: Record<string, string | number>) => string;

/** The lookup every component reads its strings through: `t("key")`, `t.n("key", count)`, `t.list([...])`. */
export interface KloqTranslate {
  /** One string, its `{{placeholders}}` filled from `vars`. */
  <K extends KloqMessageKey>(key: K, ...vars: VarsOf<En[K]>): string;
  /** The plural form of `key` for `count`. `{{count}}` is filled for you. */
  n<K extends KloqPluralKey>(
    key: K,
    count: number,
    ...vars: PluralVarsOf<En[`${K}_other` & keyof En]>
  ): string;
  /** `"Mon, Wed and Fri"` — or `"or"` — in the messages' own list grammar. */
  list(items: readonly string[], kind?: "and" | "or"): string;
  /** A number as the locale writes it; `String(n)` when the host set no locale. */
  number(n: number): string;
  /** the locale the plural rules and numbers follow; `undefined` is the English default */
  readonly locale: string | undefined;
}

type Snake<S extends string> = S extends `${infer A} & ${infer B}`
  ? Snake<`${A}_${B}`>
  : S extends `${infer A} ${infer B}`
    ? Snake<`${A}_${B}`>
    : S extends `${infer A}-${infer B}`
      ? Snake<`${A}_${B}`>
      : Lowercase<S>;

/** An id as it appears inside a key: `"prev-period"` → `"prev_period"`, `"Create & edit"` → `"create_edit"`. */
export const snakeKey = <S extends string>(id: S): Snake<S> =>
  id.replace(/[^A-Za-z0-9]+/g, "_").toLowerCase() as Snake<S>;

const table = EN as Record<string, string>;

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

function pluralRules(locale: string | undefined): Intl.PluralRules | null {
  try {
    return new Intl.PluralRules(locale);
  } catch {
    return null;
  }
}

function numberFormat(locale: string | undefined): Intl.NumberFormat | null {
  try {
    return new Intl.NumberFormat(locale);
  } catch {
    return null;
  }
}

/**
 * Build the lookup for a locale, a set of overrides and the host's own `t`.
 * A key is read from `messages` first, then asked of `t`, then printed in
 * English.
 *
 * A plural key the host did not translate reads in English *by English rules*:
 * French counts zero as singular, and "0 event" is wrong in the language the
 * string is actually written in.
 */
export function createTranslator(
  opts: { locale?: string; messages?: KloqMessages; t?: KloqTranslator } = {},
): KloqTranslate {
  const { locale, t: host } = opts;
  const own = (opts.messages ?? {}) as Record<string, string | undefined>;
  // built on first use: most calendars never count anything in a second language
  let rules: Intl.PluralRules | null | undefined;
  let numbers: Intl.NumberFormat | null | undefined;

  const number = (n: number): string => {
    if (locale === undefined) return String(n);
    if (numbers === undefined) numbers = numberFormat(locale);
    return numbers ? numbers.format(n) : String(n);
  };

  const fill = (template: string, vars: Record<string, Value> | undefined): string => {
    if (!vars) return template;
    return template.replace(PLACEHOLDER, (whole, name: string) => {
      const value = vars[name];
      if (value === undefined) return whole;
      return typeof value === "number" ? number(value) : value;
    });
  };

  // a host's lookup answers a key it does not have with the key itself, or with nothing
  const ask = (key: string, vars: Record<string, Value> | undefined): string | undefined => {
    if (!host) return undefined;
    let answer: unknown;
    try {
      answer = host(key, vars);
    } catch {
      return undefined;
    }
    return typeof answer === "string" && answer !== "" && answer !== key ? answer : undefined;
  };

  const one = (key: string, vars?: Record<string, Value>): string => {
    const mine = own[key];
    if (mine !== undefined) return fill(mine, vars);
    return ask(key, vars) ?? fill(table[key] ?? key, vars);
  };

  const t = one as KloqTranslate;

  t.n = ((key: string, count: number, vars?: Record<string, Value>) => {
    const other = `${key}_other`;
    const counted = { ...vars, count };
    if (own[other] !== undefined) {
      if (rules === undefined) rules = pluralRules(locale);
      const category = rules ? rules.select(count) : "other";
      return fill(own[`${key}_${category}`] ?? (own[other] as string), counted);
    }
    const theirs = ask(key, counted);
    if (theirs !== undefined) return theirs;
    const english = (count === 1 ? table[`${key}_one`] : undefined) ?? table[other];
    return fill(english ?? key, counted);
  }) as KloqTranslate["n"];

  t.list = (items, kind = "and") => {
    if (items.length === 0) return "";
    if (items.length === 1) return items[0];
    const last = items[items.length - 1];
    if (items.length === 2) return one(`list_${kind}_pair`, { a: items[0], b: last });
    let head = items[0];
    for (let i = 1; i < items.length - 1; i++) head = one("list_middle", { a: head, b: items[i] });
    return one(`list_${kind}_end`, { a: head, b: last });
  };

  t.number = number;

  Object.defineProperty(t, "locale", { value: locale, enumerable: true });
  return t;
}

/** English, no locale: what every helper uses when it is called without a translator. */
export const EN_T: KloqTranslate = createTranslator();
