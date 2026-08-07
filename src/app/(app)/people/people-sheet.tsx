"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

import type { CalEvent } from "kloq";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { toastManager } from "@/components/ui/toast";

import { listEventsAction } from "../calendar/actions";
import {
  attachNoteAction,
  importNotesAction,
  listPeopleAction,
  listUnattachedNotesAction,
  personPeekAction,
  personTimelineAction,
  removePersonAction,
  type MeetingDTO,
  type NoteDTO,
  type PersonDTO,
} from "../people-actions";

const TIMELINE_GATE_SENTENCE = "Meeting history and notes are a Pro thing.";
const IMPORT_GATE_SENTENCE = "Importing notes is a Pro thing.";

const ATTACH_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface PeopleSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personId: string | null;
  onPersonSelect: (personId: string | null) => void;
  peopleBeta: boolean;
  onUpgrade: (sentence: string) => void;
  onPeopleLoaded: (people: PersonDTO[]) => void;
}

interface PeekData {
  person: PersonDTO;
  lastMeeting: MeetingDTO | null;
  nextMeeting: MeetingDTO | null;
}

type Timeline =
  | { status: "ok"; meetings: MeetingDTO[]; notes: NoteDTO[] }
  | { status: "gated" }
  | { status: "error"; message: string };

function initials(person: Pick<PersonDTO, "displayName" | "email">): string {
  const source = person.displayName?.trim() || person.email;
  const words = source.split(/\s+/).filter(Boolean);
  const letters =
    words.length >= 2
      ? `${words[0]![0]}${words[1]![0]}`
      : source.slice(0, 1);
  return letters.toUpperCase();
}

function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 90) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

const fmtDay = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const fmtInstant = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const fmtMeeting = (m: MeetingDTO): string =>
  m.allDay ? fmtDay(m.startAt) : fmtInstant(m.startAt);

const fmtEventWhen = (ev: CalEvent): string =>
  ev.allDay ? fmtDay(ev.start) : fmtInstant(ev.start);

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-medium text-muted-foreground">{children}</h3>
  );
}

function GatedRow({
  sentence,
  onUpgrade,
}: {
  sentence: string;
  onUpgrade: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
      <p className="text-sm text-muted-foreground">{sentence}</p>
      <Button size="sm" variant="outline" onClick={onUpgrade}>
        Upgrade
      </Button>
    </div>
  );
}

export function PeopleSheet({
  open,
  onOpenChange,
  personId,
  onPersonSelect,
  peopleBeta,
  onUpgrade,
  onPeopleLoaded,
}: PeopleSheetProps) {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<PersonDTO[] | null>(null);
  const [listVersion, setListVersion] = useState(0);

  /* Keyed by person id, so switching people reads as "loading" without a
     synchronous reset in the fetch effect. */
  const [peekState, setPeekState] = useState<{
    forId: string;
    data: PeekData;
  } | null>(null);
  const [timelineState, setTimelineState] = useState<{
    forId: string;
    value: Timeline;
  } | null>(null);

  const [tray, setTray] = useState<NoteDTO[]>([]);
  const [trayVersion, setTrayVersion] = useState(0);
  const [attachTarget, setAttachTarget] = useState<NoteDTO | null>(null);
  const [attachEvents, setAttachEvents] = useState<CalEvent[] | null>(null);
  const [attaching, setAttaching] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importGated, setImportGated] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const q = query.trim();
    const timer = setTimeout(() => {
      void listPeopleAction(q || undefined).then((result) => {
        if (stale || !result.ok) return;
        setPeople(result.data);
        if (!q) onPeopleLoaded(result.data);
      });
    }, q ? 250 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, query, listVersion, onPeopleLoaded]);

  /* Silent on NotEntitled — the tray simply doesn't exist for a free user. */
  useEffect(() => {
    if (!open) return;
    void listUnattachedNotesAction().then((result) => {
      if (result.ok) setTray(result.data);
    });
  }, [open, trayVersion]);

  useEffect(() => {
    if (!open || personId === null) return;
    let stale = false;
    void personPeekAction(personId).then((result) => {
      if (!stale && result.ok)
        setPeekState({ forId: personId, data: result.data });
    });
    void personTimelineAction(personId).then((result) => {
      if (stale) return;
      const value: Timeline = result.ok
        ? {
            status: "ok",
            meetings: result.data.meetings,
            notes: result.data.notes,
          }
        : result.error.type === "NotEntitled"
          ? { status: "gated" }
          : { status: "error", message: result.error.message };
      setTimelineState({ forId: personId, value });
    });
    return () => {
      stale = true;
    };
  }, [open, personId]);

  const importFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setImporting(true);
    const files = await Promise.all(
      [...list].map(async (f) => ({ filename: f.name, content: await f.text() })),
    );
    const result = await importNotesAction(files);
    setImporting(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!result.ok) {
      if (result.error.type === "NotEntitled") {
        setImportGated(true);
        return;
      }
      toastManager.add({
        title: "Couldn't import notes",
        description: result.error.message,
      });
      return;
    }
    const { imported, attached, duplicates } = result.data;
    toastManager.add({
      title: "Notes imported",
      description: `${imported} imported — ${attached} attached, ${Math.max(0, imported - attached)} in the tray, ${duplicates} duplicates skipped.`,
    });
    setTrayVersion((v) => v + 1);
  };

  const openAttach = (note: NoteDTO) => {
    setAttachTarget(note);
    setAttachEvents(null);
    const at = new Date(note.noteAt).getTime();
    void listEventsAction(
      new Date(at - ATTACH_WINDOW_MS).toISOString(),
      new Date(at + ATTACH_WINDOW_MS).toISOString(),
    ).then((result) => {
      setAttachEvents(
        result.ok
          ? [...result.data].sort(
              (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
            )
          : [],
      );
    });
  };

  const attach = async (eventId: string) => {
    if (!attachTarget) return;
    setAttaching(true);
    const result = await attachNoteAction(attachTarget.id, eventId);
    setAttaching(false);
    if (!result.ok) {
      toastManager.add({
        title: "Couldn't attach note",
        description: result.error.message,
      });
      return;
    }
    toastManager.add({ title: "Note attached" });
    setAttachTarget(null);
    setTrayVersion((v) => v + 1);
  };

  const removePerson = async () => {
    if (!personId) return;
    setRemoving(true);
    const result = await removePersonAction(personId);
    setRemoving(false);
    setRemoveOpen(false);
    if (!result.ok) {
      toastManager.add({
        title: "Couldn't remove",
        description: result.error.message,
      });
      return;
    }
    toastManager.add({ title: "Person removed" });
    onPersonSelect(null);
    setListVersion((v) => v + 1);
  };

  const peek =
    peekState && peekState.forId === personId ? peekState.data : null;
  const timeline =
    timelineState && timelineState.forId === personId
      ? timelineState.value
      : null;
  const person =
    peek?.person ?? people?.find((p) => p.id === personId) ?? null;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetPopup>
          {personId === null ? (
            <>
              <SheetHeader>
                <SheetTitle>People</SheetTitle>
                <Input
                  type="search"
                  placeholder="Search people…"
                  aria-label="Search people"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </SheetHeader>
              <SheetPanel className="flex flex-col gap-6">
                {people === null ? (
                  <Spinner className="mx-auto my-8" />
                ) : people.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {query.trim()
                      ? "Nobody matches that search."
                      : "Nobody yet. People appear here as your meetings sync."}
                  </p>
                ) : (
                  <ul role="list" className="flex flex-col">
                    {people.map((p, i) => (
                      <li key={p.id}>
                        {i > 0 ? <Separator /> : null}
                        <button
                          type="button"
                          className="flex w-full items-center gap-3 py-2.5 text-left"
                          onClick={() => onPersonSelect(p.id)}
                        >
                          <Avatar className="bg-muted">
                            <AvatarFallback>{initials(p)}</AvatarFallback>
                          </Avatar>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {p.displayName ?? p.email}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {p.email}
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            {timeAgo(p.lastSeenAt)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {tray.length > 0 ? (
                  <section className="flex flex-col gap-2">
                    <SectionLabel>
                      {tray.length === 1
                        ? "1 note needs a home."
                        : `${tray.length} notes need a home.`}
                    </SectionLabel>
                    <div className="flex flex-col rounded-lg border">
                      {tray.map((note, i) => (
                        <div key={note.id}>
                          {i > 0 ? <Separator /> : null}
                          <div className="flex items-center gap-3 px-3 py-2">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm">
                                {note.title}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {fmtDay(note.noteAt)}
                              </span>
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground"
                              onClick={() => openAttach(note)}
                            >
                              Attach…
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
              </SheetPanel>
              <SheetFooter variant="bare" className="sm:justify-start">
                {importGated ? (
                  <GatedRow
                    sentence={IMPORT_GATE_SENTENCE}
                    onUpgrade={() => onUpgrade(IMPORT_GATE_SENTENCE)}
                  />
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground"
                      disabled={importing}
                      onClick={() => fileRef.current?.click()}
                    >
                      {importing ? <Spinner /> : null}
                      Import notes
                    </Button>
                    <input
                      ref={fileRef}
                      type="file"
                      hidden
                      multiple
                      accept=".md,.txt,text/markdown,text/plain"
                      aria-label="Import note files"
                      onChange={(e) => void importFiles(e.target.files)}
                    />
                  </>
                )}
              </SheetFooter>
            </>
          ) : (
            <>
              <SheetHeader>
                <div className="flex items-center gap-3">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Back to people"
                    onClick={() => onPersonSelect(null)}
                  >
                    <ArrowLeft />
                  </Button>
                  <Avatar className="size-9 bg-muted text-sm">
                    <AvatarFallback>
                      {person ? initials(person) : "·"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <SheetTitle className="truncate text-base">
                      {person ? (person.displayName ?? person.email) : "Person"}
                    </SheetTitle>
                    <p className="truncate text-xs text-muted-foreground">
                      {person?.email}
                    </p>
                  </div>
                </div>
              </SheetHeader>
              <SheetPanel className="flex flex-col gap-6">
                <section className="flex flex-col gap-2">
                  <SectionLabel>Meetings</SectionLabel>
                  {peek === null ? (
                    <Spinner className="mx-auto" />
                  ) : (
                    <div className="flex flex-col gap-1.5 text-sm">
                      <p className="flex items-baseline gap-2">
                        <span className="w-9 shrink-0 text-xs text-muted-foreground">
                          Next
                        </span>
                        {peek.nextMeeting ? (
                          <span className="min-w-0 truncate">
                            {peek.nextMeeting.title} ·{" "}
                            <span className="text-muted-foreground">
                              {fmtMeeting(peek.nextMeeting)}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            Nothing on the books.
                          </span>
                        )}
                      </p>
                      <p className="flex items-baseline gap-2">
                        <span className="w-9 shrink-0 text-xs text-muted-foreground">
                          Last
                        </span>
                        {peek.lastMeeting ? (
                          <span className="min-w-0 truncate">
                            {peek.lastMeeting.title} ·{" "}
                            <span className="text-muted-foreground">
                              {fmtMeeting(peek.lastMeeting)}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            No meetings yet.
                          </span>
                        )}
                      </p>
                    </div>
                  )}
                </section>

                {timeline === null ? (
                  <Spinner className="mx-auto" />
                ) : timeline.status === "gated" ? (
                  <GatedRow
                    sentence={TIMELINE_GATE_SENTENCE}
                    onUpgrade={() => onUpgrade(TIMELINE_GATE_SENTENCE)}
                  />
                ) : timeline.status === "error" ? (
                  <p className="text-sm text-muted-foreground">
                    {timeline.message}
                  </p>
                ) : (
                  <>
                    {peopleBeta ? (
                      <p className="text-[11px] text-muted-foreground">
                        Pro preview — free while in beta.
                      </p>
                    ) : null}
                    <section className="flex flex-col gap-2">
                      <SectionLabel>History</SectionLabel>
                      {timeline.meetings.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          No meetings recorded yet.
                        </p>
                      ) : (
                        <ul role="list" className="flex flex-col gap-1.5">
                          {timeline.meetings.map((m) => (
                            <li
                              key={m.eventId}
                              className="flex items-baseline gap-2 text-sm"
                            >
                              <span className="min-w-0 flex-1 truncate">
                                {m.title}
                              </span>
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {fmtMeeting(m)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                    {timeline.notes.length > 0 ? (
                      <section className="flex flex-col gap-2">
                        <SectionLabel>Notes</SectionLabel>
                        <ul role="list" className="flex flex-col gap-2">
                          {timeline.notes.map((note) => (
                            <li
                              key={note.id}
                              className="flex flex-col gap-1 rounded-lg border px-3 py-2"
                            >
                              <p className="flex items-baseline gap-2 text-sm">
                                <span className="min-w-0 flex-1 truncate font-medium">
                                  {note.title}
                                </span>
                                <span className="shrink-0 text-xs text-muted-foreground">
                                  {fmtDay(note.noteAt)}
                                </span>
                              </p>
                              <p className="line-clamp-3 whitespace-pre-line text-xs text-muted-foreground">
                                {note.body}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ) : null}
                  </>
                )}
              </SheetPanel>
              <SheetFooter variant="bare" className="sm:justify-start">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive-foreground"
                  onClick={() => setRemoveOpen(true)}
                >
                  Remove person
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetPopup>
      </Sheet>

      <Dialog
        open={attachTarget !== null}
        onOpenChange={(next) => {
          if (!next) setAttachTarget(null);
        }}
      >
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Attach note</DialogTitle>
            <DialogDescription>
              {attachTarget
                ? `"${attachTarget.title}" — ${fmtDay(attachTarget.noteAt)}. Pick the meeting it belongs to.`
                : null}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            {attachEvents === null ? (
              <Spinner className="mx-auto my-4" />
            ) : attachEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No events within a day of this note.
              </p>
            ) : (
              <ul role="list" className="flex max-h-64 flex-col overflow-y-auto">
                {attachEvents.map((ev) => (
                  <li key={ev.id}>
                    <button
                      type="button"
                      disabled={attaching}
                      className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-accent disabled:opacity-64"
                      onClick={() => void attach(ev.id)}
                    >
                      <span className="min-w-0 truncate">
                        {ev.title || "Untitled"}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {fmtEventWhen(ev)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </DialogPanel>
        </DialogPopup>
      </Dialog>

      <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this person?</AlertDialogTitle>
            <AlertDialogDescription>
              Their meeting history and note links are removed, and syncing
              will not bring them back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>
              Cancel
            </AlertDialogClose>
            <Button
              variant="destructive"
              disabled={removing}
              onClick={() => void removePerson()}
            >
              {removing ? <Spinner /> : null}
              Remove
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}
