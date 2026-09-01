"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string }
  | { kind: "done"; message?: string; redirectUrl?: string };

export function WaitlistForm() {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = (await res.json()) as { error?: string; message?: string; redirectUrl?: string };
      if (!res.ok) setState({ kind: "error", message: body.error ?? "Something went wrong." });
      else setState({ kind: "done", message: body.message, redirectUrl: body.redirectUrl });
    } catch {
      setState({ kind: "error", message: "Couldn't reach the waitlist. Try again in a minute." });
    }
  }

  if (state.kind === "done") {
    return (
      <div role="status" className="rounded-xl border bg-card px-5 py-4 text-sm">
        <p className="font-medium">You’re on the list.</p>
        <p className="mt-1 text-muted-foreground">
          {state.message ?? "We'll email you when your copy of Source is ready to land."}
        </p>
        {state.redirectUrl && (
          <Button className="mt-4" render={<a href={state.redirectUrl} />}>
            Continue
          </Button>
        )}
      </div>
    );
  }

  const sending = state.kind === "sending";
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-busy={sending}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wl-name">Name</Label>
          <Input id="wl-name" name="name" autoComplete="name" required maxLength={120} placeholder="Ada Lovelace" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wl-email">Work email</Label>
          <Input id="wl-email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@yourteam.dev" />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="wl-company">Company</Label>
        <Input id="wl-company" name="company" autoComplete="organization" maxLength={120} placeholder="Optional" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="wl-notes">What are you building?</Label>
        <Textarea id="wl-notes" name="notes" rows={3} maxLength={1000} placeholder="A sentence is plenty. Optional." />
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {state.kind === "error" && (
        <p role="alert" className="text-sm text-destructive-foreground">
          {state.message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" loading={sending}>
          Join waitlist
        </Button>
        <p className="font-mono text-xs text-muted-foreground">no spam · one email when it’s your turn</p>
      </div>
    </form>
  );
}
