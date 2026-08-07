"use server";

import { currentUser } from "@/server/identity";
import { scheduling } from "@/server/scheduling";
import { asCalendarId, asUserId } from "@/server/shared";

import type { ActionResult } from "../calendar/types";

export async function completeOnboardingAction(): Promise<ActionResult<null>> {
  const user = await currentUser();
  if (!user) {
    return {
      ok: false,
      error: { type: "Unauthenticated", message: "Please sign in again." },
    };
  }

  const result = await scheduling.markOnboarded(asUserId(user.id));
  return result.ok
    ? { ok: true, data: null }
    : { ok: false, error: { type: result.error.type, message: result.error.message } };
}

export async function setDefaultCalendarAction(
  calendarId: string,
): Promise<ActionResult<null>> {
  const user = await currentUser();
  if (!user) {
    return {
      ok: false,
      error: { type: "Unauthenticated", message: "Please sign in again." },
    };
  }

  const result = await scheduling.setDefaultCalendar(
    asUserId(user.id),
    asCalendarId(calendarId),
  );
  return result.ok
    ? { ok: true, data: null }
    : { ok: false, error: { type: result.error.type, message: result.error.message } };
}
