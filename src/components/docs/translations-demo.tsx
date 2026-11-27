"use client";

import { useState } from "react";
import type { KloqMessages, KloqView } from "@kloq/kloq";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Dot, Live, LiveFrame, StatusBar, StatusText } from "./ui/live-frame";
import { LiveKloq } from "./ui/live-kloq";

/** A handful of the calendar's strings in German — what a host would pass, not something kloq ships. */
const DE: KloqMessages = {
  nav_today_label: "Heute",
  nav_today_hint: "Zu heute springen",
  nav_view_switcher: "{{view}}, Kalenderansicht",
  view_label_day: "Tag",
  view_label_3: "3 Tage",
  view_label_week: "Woche",
  view_label_month: "Monat",
  view_label_year: "Jahr",
  view_label_agenda: "Terminliste",
  step_previous_week: "Vorherige Woche",
  step_next_week: "Nächste Woche",
  grid_lane_label: "Ganztägig",
  grid_now_jump: "Jetzt",
  event_untitled: "Ohne Titel",
  event_new: "Neuer Termin",
  event_all_day: "Ganztägig",
  count_events_one: "{{count}} Termin",
  count_events_other: "{{count}} Termine",
  count_no_events: "keine Termine",
  announce_moved_to: "{{event}} verschoben auf {{when}}",
  panel_title_label: "Titel",
  panel_done: "Fertig",
  panel_create: "Termin erstellen",
  panel_discard: "Verwerfen",
  panel_delete: "Termin löschen",
  panel_export: ".ics exportieren",
  panel_close_hint: "schließen",
  panel_row_calendar: "Kalender",
  panel_row_color: "Farbe",
  panel_row_show_as: "Status",
  panel_row_rrule: "Serie",
  panel_row_reminders: "Erinnern",
  panel_row_location: "Ort",
  panel_row_meeting_url: "Call",
  panel_row_attendees: "Gäste",
  panel_row_add: "Neu",
  panel_availability_busy: "Beschäftigt",
  panel_availability_free: "Frei",
  panel_description_placeholder: "Beschreibung hinzufügen",
  rrule_preset_none: "Wiederholt sich nicht",
  menu_edit: "Bearbeiten",
  menu_duplicate: "Duplizieren",
  menu_copy: "Kopieren",
  menu_cut: "Ausschneiden",
  menu_copy_ics: "Als ICS kopieren",
  menu_delete: "Löschen",
  menu_new_event: "Neuer Termin hier",
  menu_new_all_day_event: "Neuer ganztägiger Termin hier",
  menu_paste: "Einfügen",
  menu_jump_to_now: "Zu jetzt springen",
  menu_view: "Ansicht",
};

type Language = "en" | "de";

/** The same calendar in English and with a host's German overrides, switched live. */
export function TranslationsDemo() {
  const [language, setLanguage] = useState<Language>("de");
  const [view, setView] = useState<KloqView>("week");
  const german = language === "de";
  return (
    <LiveFrame data-doc-demo>
      <StatusBar>
        <StatusText>
          <Live />
          <Dot />
          <span>{german ? 'locale="de-DE" messages={de}' : "no props"}</span>
        </StatusText>
        <div className="flex items-center py-1">
          <SegmentedControl
            size="sm"
            aria-label="Language"
            value={language}
            onValueChange={(next) => setLanguage(next as Language)}
          >
            <SegmentedControlItem value="en">English</SegmentedControlItem>
            <SegmentedControlItem value="de">Deutsch</SegmentedControlItem>
          </SegmentedControl>
        </div>
      </StatusBar>
      <div className="h-120 bg-background">
        <LiveKloq
          toolbar
          persistence={false}
          designMode={false}
          view={view}
          onViewChange={setView}
          responsive={{ mediumBreakpoint: 0 }}
          locale={german ? "de-DE" : undefined}
          messages={german ? DE : undefined}
        />
      </div>
    </LiveFrame>
  );
}
