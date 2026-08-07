/** Typed people errors — `message` is user-presentable, `type` is the branch tag. */

export interface NotEntitled {
  readonly type: "NotEntitled";
  readonly message: string;
}

export interface PersonNotFound {
  readonly type: "PersonNotFound";
  readonly personId: string;
  readonly message: string;
}

export interface NoteNotFound {
  readonly type: "NoteNotFound";
  readonly noteId: string;
  readonly message: string;
}

export interface EventNotFound {
  readonly type: "EventNotFound";
  readonly eventId: string;
  readonly message: string;
}

export type PeopleError =
  | NotEntitled
  | PersonNotFound
  | NoteNotFound
  | EventNotFound;

export const notEntitled = (): NotEntitled => ({
  type: "NotEntitled",
  message: "Contacts are a Pro feature.",
});

export const personNotFound = (personId: string): PersonNotFound => ({
  type: "PersonNotFound",
  personId,
  message: "No such person.",
});

export const noteNotFound = (noteId: string): NoteNotFound => ({
  type: "NoteNotFound",
  noteId,
  message: "No such note.",
});

export const eventNotFound = (eventId: string): EventNotFound => ({
  type: "EventNotFound",
  eventId,
  message: "No such event.",
});
