/**
 * The note→event attach scorer. Candidates are the user's events within
 * ±2h of the note's claimed time (the caller applies the window); the score
 * is attendee mentions in the note plus title token overlap. A note attaches
 * only to a *unique* high scorer — a tie or a weak best goes to the review
 * tray instead, because a wrong attach is worse than no attach.
 */

export interface NoteForAttach {
  readonly title: string;
  readonly body: string;
}

export interface AttachCandidate {
  readonly eventId: string;
  readonly title: string;
  readonly participants: ReadonlyArray<{
    readonly email: string;
    readonly name?: string;
  }>;
}

export const ATTACH_WINDOW_MS = 2 * 60 * 60 * 1000;

/** Below this, even a unique best scorer stays in the review tray. */
export const ATTACH_THRESHOLD = 2;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "about", "this", "that",
  "meeting", "notes", "note", "call", "chat", "catch",
]);

export function titleTokens(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const token of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (token.length >= 3 && !STOPWORDS.has(token)) tokens.add(token);
  }
  return tokens;
}

export function scoreNoteAgainstEvent(
  note: NoteForAttach,
  candidate: AttachCandidate,
): number {
  const haystack = `${note.title}\n${note.body}`.toLowerCase();

  let score = 0;
  for (const participant of candidate.participants) {
    const name = participant.name?.trim().toLowerCase();
    if (
      (name && name.length >= 3 && haystack.includes(name)) ||
      haystack.includes(participant.email.toLowerCase())
    ) {
      score += 2;
    }
  }

  const noteTitle = titleTokens(note.title);
  for (const token of titleTokens(candidate.title)) {
    if (noteTitle.has(token)) score += 1;
  }

  return score;
}

/** The event to attach to, or null → review tray. */
export function pickAttachTarget(
  note: NoteForAttach,
  candidates: readonly AttachCandidate[],
): string | null {
  let best: { eventId: string; score: number } | null = null;
  let tied = false;

  for (const candidate of candidates) {
    const score = scoreNoteAgainstEvent(note, candidate);
    if (!best || score > best.score) {
      best = { eventId: candidate.eventId, score };
      tied = false;
    } else if (score === best.score) {
      tied = true;
    }
  }

  if (!best || tied || best.score < ATTACH_THRESHOLD) return null;
  return best.eventId;
}
