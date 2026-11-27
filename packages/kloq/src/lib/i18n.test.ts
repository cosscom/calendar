import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSettings } from "./calendar-config";
import {
  createTranslator,
  EN_T,
  snakeKey,
  type KloqMessages,
} from "./i18n";
import { EN } from "./messages/en";
import { describeRRule } from "./rrule";

const en = EN as Record<string, string>;
const keys = Object.keys(en);
const SUFFIX = /_(zero|one|two|few|many|other)$/;
const PLACEHOLDER = /\{\{(\w+)\}\}/g;
const placeholders = (s: string) => [...s.matchAll(PLACEHOLDER)].map((m) => m[1]).sort();

describe("the English catalogue", () => {
  // i18next's JSON format: one flat namespace of snake_case keys
  it("names every key in snake_case", () => {
    expect(keys.filter((k) => !/^[a-z0-9]+(_[a-z0-9]+)*$/.test(k))).toEqual([]);
  });

  // a trailing `_one` on a single-form key would be read as a plural form, here and by i18next
  it("ends a key in a plural category only when it is a plural form", () => {
    for (const key of keys.filter((k) => SUFFIX.test(k))) {
      const base = key.replace(SUFFIX, "");
      expect(en[`${base}_one`], `${base}_one`).toBeTypeOf("string");
      expect(en[`${base}_other`], `${base}_other`).toBeTypeOf("string");
    }
  });

  it("asks for the same values in both forms of a plural", () => {
    for (const key of keys.filter((k) => k.endsWith("_one"))) {
      const other = en[key.replace(/_one$/, "_other")];
      const drop = (names: string[]) => names.filter((n) => n !== "count");
      expect(drop(placeholders(en[key])), key).toEqual(drop(placeholders(other)));
    }
  });

  // the file a host adds to i18next as a namespace; `npm run messages:build` writes it
  it("matches the JSON file the package ships", () => {
    const shipped = readFileSync(new URL("../../messages/en.json", import.meta.url), "utf8");
    expect(JSON.parse(shipped)).toEqual(en);
    expect(Object.keys(JSON.parse(shipped))).toEqual(keys);
  });

  it("writes placeholders with double braces only", () => {
    expect(keys.filter((k) => /[{}]/.test(en[k].replace(PLACEHOLDER, "")))).toEqual([]);
  });
});

describe("createTranslator", () => {
  it("reads in English with nothing passed", () => {
    expect(EN_T("event_untitled")).toBe("Untitled");
    expect(EN_T("announce_moved_to", { event: "Standup", when: "Tuesday" })).toBe(
      "Standup moved to Tuesday",
    );
  });

  it("takes a host's override and leaves every other key in English", () => {
    const t = createTranslator({ messages: { event_untitled: "(no title)" } });
    expect(t("event_untitled")).toBe("(no title)");
    expect(t("event_new")).toBe("New event");
  });

  it("fills placeholders wherever the translation puts them", () => {
    const t = createTranslator({
      messages: { announce_moved_to: "Verschoben auf {{when}}: {{ event }}" },
    });
    expect(t("announce_moved_to", { event: "Standup", when: "Dienstag" })).toBe(
      "Verschoben auf Dienstag: Standup",
    );
  });

  it("picks the English plural by count", () => {
    expect(EN_T.n("count_events", 1)).toBe("1 event");
    expect(EN_T.n("count_events", 0)).toBe("0 events");
    expect(EN_T.n("count_events", 12)).toBe("12 events");
  });

  it("picks a translated plural by the locale's own rules", () => {
    const messages: KloqMessages = {
      count_events_zero: "لا أحداث",
      count_events_one: "حدث واحد",
      count_events_two: "حدثان",
      count_events_few: "{{count}} أحداث",
      count_events_many: "{{count}} حدثًا",
      count_events_other: "{{count}} حدث",
    };
    const t = createTranslator({ locale: "ar-u-nu-latn", messages });
    expect(t.n("count_events", 0)).toBe("لا أحداث");
    expect(t.n("count_events", 1)).toBe("حدث واحد");
    expect(t.n("count_events", 2)).toBe("حدثان");
    expect(t.n("count_events", 3)).toBe("3 أحداث");
    expect(t.n("count_events", 11)).toBe("11 حدثًا");
    expect(t.n("count_events", 100)).toBe("100 حدث");
  });

  it("falls back to the translation's `_other` for a form it left out", () => {
    const t = createTranslator({ locale: "ru", messages: { count_events_other: "{{count}} соб." } });
    expect(t.n("count_events", 1)).toBe("1 соб.");
    expect(t.n("count_events", 3)).toBe("3 соб.");
  });

  // French counts zero as singular; an English string must not become "0 event"
  it("counts an untranslated plural by English rules, whatever the locale", () => {
    const t = createTranslator({ locale: "fr" });
    expect(t.n("count_events", 0)).toBe("0 events");
    expect(t.n("count_events", 1)).toBe("1 event");
  });

  it("writes numbers the locale's way only when a locale is set", () => {
    expect(EN_T.number(1234)).toBe("1234");
    expect(createTranslator({ locale: "ar-EG" }).number(12)).toBe("١٢");
    expect(createTranslator({ locale: "de" }).n("count_events", 1234)).toBe("1.234 events");
  });

  it("joins a list in the catalogue's grammar", () => {
    expect(EN_T.list([])).toBe("");
    expect(EN_T.list(["Mon"])).toBe("Mon");
    expect(EN_T.list(["Mon", "Wed"])).toBe("Mon and Wed");
    expect(EN_T.list(["Mon", "Wed", "Fri"])).toBe("Mon, Wed and Fri");
    expect(EN_T.list(["Mon", "Wed", "Fri"], "or")).toBe("Mon, Wed or Fri");
    const ar = createTranslator({
      messages: {
        list_and_pair: "{{a}} و{{b}}",
        list_and_end: "{{a}} و{{b}}",
        list_middle: "{{a}}، {{b}}",
      },
    });
    expect(ar.list(["أ", "ب", "ج"])).toBe("أ، ب وج");
  });

  it("prints an unknown key rather than nothing", () => {
    const t = EN_T as unknown as (key: string) => string;
    expect(t("not_a_key")).toBe("not_a_key");
  });
});

describe("a host's own `t`", () => {
  const catalogue: Record<string, string> = {
    event_untitled: "Ohne Titel",
    announce_moved_to: "{{event}} verschoben auf {{when}}",
    count_events_one: "{{count}} Termin",
    count_events_other: "{{count}} Termine",
  };
  // i18next's shape: resolves a plural from `count`, interpolates, answers a missing key with the key
  const host = (key: string, vars: Record<string, string | number> = {}) => {
    const form = typeof vars.count === "number" ? `${key}_${vars.count === 1 ? "one" : "other"}` : key;
    const found = catalogue[form] ?? catalogue[key];
    return found ? found.replace(PLACEHOLDER, (_, name: string) => String(vars[name])) : key;
  };

  it("is asked before the calendar falls back to English", () => {
    const t = createTranslator({ locale: "de", t: host });
    expect(t("event_untitled")).toBe("Ohne Titel");
    expect(t("announce_moved_to", { event: "Standup", when: "Dienstag" })).toBe(
      "Standup verschoben auf Dienstag",
    );
    expect(t("event_new")).toBe("New event");
  });

  it("is asked for a counted string by its base key, with the count", () => {
    const calls: [string, unknown][] = [];
    const t = createTranslator({
      locale: "de",
      t: (key, vars) => {
        calls.push([key, vars]);
        return host(key, vars);
      },
    });
    expect(t.n("count_events", 1)).toBe("1 Termin");
    expect(t.n("count_events", 3)).toBe("3 Termine");
    expect(calls[0]).toEqual(["count_events", { count: 1 }]);
    // one the host has not got is counted in English
    expect(t.n("count_guests", 1)).toBe("1 guest");
  });

  it("loses to `messages`, and may throw or return nothing", () => {
    const t = createTranslator({
      messages: { event_untitled: "(none)" },
      t: (key) => {
        if (key === "event_new") throw new Error("no such key");
        return key === "event_untitled" ? "from t" : (undefined as unknown as string);
      },
    });
    expect(t("event_untitled")).toBe("(none)");
    expect(t("event_new")).toBe("New event");
    expect(t("event_all_day")).toBe("All day");
  });

  it("reaches the settings", () => {
    expect(createSettings({ t: host }).t("event_untitled")).toBe("Ohne Titel");
  });
});

describe("a translated recurrence summary", () => {
  it("takes its sentence from the messages and its names from the locale", () => {
    const t = createTranslator({
      locale: "de",
      messages: {
        rrule_every_week_one: "Jede Woche",
        rrule_every_week_other: "Alle {{count}} Wochen",
        rrule_on: "{{base}} am {{days}}",
        rrule_until: "{{rule}}, bis {{date}}",
        list_and_pair: "{{a}} und {{b}}",
        list_and_end: "{{a}} und {{b}}",
      },
    });
    expect(describeRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20261212", { t })).toBe(
      "Alle 2 Wochen am Mo und Mi, bis 12. Dez. 2026",
    );
  });

  it("is unchanged in English", () => {
    expect(describeRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20261212")).toBe(
      "Every 2 weeks on Mon and Wed, until 12 Dec 2026",
    );
  });
});

describe("snakeKey", () => {
  it("writes an id the way it appears inside a key", () => {
    expect(snakeKey("prev-period")).toBe("prev_period");
    expect(snakeKey("view-3days")).toBe("view_3days");
    expect(snakeKey("Create & edit")).toBe("create_edit");
    expect(snakeKey("Quick add")).toBe("quick_add");
  });
});

describe("the settings", () => {
  it("carry a host's messages", () => {
    expect(createSettings({ messages: { event_new: "Neu" } }).t("event_new")).toBe("Neu");
  });
});
