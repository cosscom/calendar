"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Mono } from "@/components/site/section";
import { focusResult } from "./focus-result";

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "failed"; message: string }
  | { kind: "done"; message?: string; redirectUrl?: string };

type Reply = { error?: string; message?: string; redirectUrl?: string };

export function WaitlistForm() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [rejected, setRejected] = useState<string | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  const email = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.kind === "done") focusResult(result.current);
    if (state.kind === "failed") focusResult(failure.current);
  }, [state.kind]);
  useEffect(() => {
    if (rejected) email.current?.focus();
  }, [rejected]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind === "sending") return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const body = (await res.json()) as Reply;
      if (res.ok) setState({ kind: "done", message: body.message, redirectUrl: body.redirectUrl });
      else if (res.status === 400) {
        setRejected(body.error ?? "That email doesn't look right.");
        setState({ kind: "idle" });
      } else setState({ kind: "failed", message: body.error ?? "Something went wrong." });
    } catch {
      setState({ kind: "failed", message: "Couldn't reach the waitlist. Try again in a minute." });
    }
  }

  if (state.kind === "done") {
    return (
      <Alert ref={result} tabIndex={-1} role="status" variant="success" className="scroll-mt-20">
        <AlertTitle>You’re on the list.</AlertTitle>
        <AlertDescription>
          {state.message ?? "We'll send one email when your copy is ready."}
          {state.redirectUrl && (
            <Button className="self-start" render={<a href={state.redirectUrl} />}>
              Continue
            </Button>
          )}
        </AlertDescription>
      </Alert>
    );
  }

  const sending = state.kind === "sending";
  return (
    <Form className="@container flex flex-col gap-4" aria-busy={sending} errors={rejected ? { email: rejected } : {}} onSubmit={submit}>
      <div className="grid gap-4 @md:grid-cols-2">
        <Field name="name">
          <FieldLabel>Name</FieldLabel>
          <Input autoComplete="name" required maxLength={120} placeholder="Ada Lovelace" />
          <FieldError match="valueMissing">Tell us what to call you.</FieldError>
        </Field>
        <Field name="email">
          <FieldLabel>Work email</FieldLabel>
          <Input
            ref={email}
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            placeholder="you@yourteam.dev"
            onChange={() => setRejected(null)}
          />
          <FieldError match="valueMissing">Enter the email we should write to.</FieldError>
          <FieldError match="typeMismatch">That doesn’t look like an email address.</FieldError>
          {rejected && <FieldError match>{rejected}</FieldError>}
        </Field>
      </div>
      <Field name="company">
        <FieldLabel>Company</FieldLabel>
        <Input autoComplete="organization" maxLength={120} placeholder="Optional" />
      </Field>
      <Field name="notes">
        <FieldLabel>What are you building?</FieldLabel>
        <Textarea rows={3} maxLength={1000} placeholder="A sentence is plenty. Optional." />
      </Field>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" hidden />
      {state.kind === "failed" && (
        <Alert ref={failure} tabIndex={-1} variant="error" className="scroll-mt-20">
          <AlertTitle>{state.message}</AlertTitle>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" loading={sending}>
          Join waitlist
        </Button>
        <Mono>no spam · one email when it’s your turn</Mono>
      </div>
    </Form>
  );
}
