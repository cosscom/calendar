"use client";

import { useActionState, useEffect, useRef } from "react";
import { focusResult } from "@/components/waitlist/focus-result";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

export function TokenRequest({
  action,
  sent,
  expired,
}: {
  action: (formData: FormData) => Promise<void>;
  sent: boolean;
  expired: boolean;
}) {
  const [, submit, pending] = useActionState(async (_: null, formData: FormData) => {
    await action(formData);
    return null;
  }, null);

  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sent) focusResult(result.current);
  }, [sent]);

  if (sent) {
    return (
      <Alert ref={result} tabIndex={-1} role="status" variant="success" className="scroll-mt-20">
        <AlertTitle>Check your inbox.</AlertTitle>
        <AlertDescription>If that email bought kloq Source, a link is on its way. It expires in 30 minutes.</AlertDescription>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {expired && (
        <Alert variant="warning">
          <AlertTitle>That link has expired.</AlertTitle>
          <AlertDescription>Ask for a fresh one below.</AlertDescription>
        </Alert>
      )}
      <Form action={submit} aria-busy={pending}>
        <Field name="email">
          <FieldLabel>Purchase email</FieldLabel>
          <div className="flex w-full gap-2">
            <Input type="email" autoComplete="email" required placeholder="you@yourteam.dev" />
            <Button type="submit" loading={pending}>
              Send link
            </Button>
          </div>
          <FieldError match="valueMissing">Enter the email you bought with.</FieldError>
          <FieldError match="typeMismatch">That doesn’t look like an email address.</FieldError>
        </Field>
      </Form>
    </div>
  );
}
