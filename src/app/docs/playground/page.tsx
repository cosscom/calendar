import type { Metadata } from "next";

import { KloqPlayground, type Knob } from "@/components/docs/playground";
import { DocPage, P, Pager } from "@/components/docs/doc-kit";

export const metadata: Metadata = {
  title: "kloq — playground",
  description: "Every prop on knobs: a live calendar and a snippet that rewrites itself as you flip them.",
};

const KNOBS: Knob[] = [
  {
    kind: "select",
    prop: "defaultView",
    options: [
      { label: "day", value: "day" },
      { label: "week", value: "week" },
      { label: "3-day", value: 3 },
      { label: "month", value: "month" },
      { label: "agenda", value: "agenda" },
      { label: "year", value: "year" },
    ],
    defaultValue: "week",
    hint: "Uncontrolled start view",
  },
  {
    kind: "select",
    prop: "density",
    options: [
      { label: "comfortable", value: "comfortable" },
      { label: "compact", value: "compact" },
    ],
    defaultValue: "comfortable",
    hint: "Hour height, type and padding together",
  },
  {
    kind: "select",
    prop: "weekStartsOn",
    options: [
      { label: "Monday", value: 1 },
      { label: "Sunday", value: 0 },
      { label: "Saturday", value: 6 },
    ],
    defaultValue: 1,
  },
  {
    kind: "number",
    prop: "dayStartHour",
    min: 0,
    max: 12,
    defaultValue: 0,
    hint: "Clips the top of the grid",
  },
  {
    kind: "number",
    prop: "dayEndHour",
    min: 12,
    max: 24,
    defaultValue: 24,
    hint: "Clips the bottom (exclusive)",
  },
  {
    kind: "select",
    prop: "snapMinutes",
    options: [
      { label: "5 min", value: 5 },
      { label: "10 min", value: 10 },
      { label: "15 min", value: 15 },
      { label: "30 min", value: 30 },
    ],
    defaultValue: 15,
    hint: "Drag/keyboard snap grid",
  },
  {
    kind: "number",
    prop: "zoom",
    min: 0,
    max: 10,
    defaultValue: 4,
    hint: "Ladder index; 4 = 100%",
  },
  {
    kind: "select",
    prop: "workingHours",
    options: [
      { label: "9–17", value: { start: 9, end: 17 } },
      { label: "8–20", value: { start: 8, end: 20 } },
      { label: "off", value: false },
    ],
    defaultValue: { start: 9, end: 17 },
    hint: "Off-hours tint",
  },
  { kind: "boolean", prop: "hour12", defaultValue: true, hint: "12-hour clock labels" },
  { kind: "boolean", prop: "showWeekNumbers", defaultValue: false, hint: "ISO weeks in the gutter corner" },
  {
    kind: "select",
    prop: "displayTimeZone",
    options: [
      { label: "local", value: "" },
      { label: "New York", value: "America/New_York" },
      { label: "London", value: "Europe/London" },
      { label: "Tokyo", value: "Asia/Tokyo" },
    ],
    defaultValue: "",
    hint: "Travel to time zone",
  },
];

export default function PlaygroundPage() {
  return (
    <DocPage
      badge="Getting started"
      title="Playground"
      lead={
        <>
          The props that change how the calendar draws, each on a knob. The
          snippet under the calendar rewrites itself as you flip them —
          copy it out when it looks right.
        </>
      }
    >
      <KloqPlayground knobs={KNOBS} toolbar height="32rem" />
      <P>
        Every knob here is a plain prop on <code>&lt;Kloq&gt;</code>; the
        deeper surfaces — controlled state, slots, themes, the command
        registry — get their own pages, several with smaller playgrounds of
        their own.
      </P>
      <Pager slug="playground" />
    </DocPage>
  );
}
