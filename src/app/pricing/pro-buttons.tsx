"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { startCheckoutAction, openPortalAction } from "@/app/(app)/billing-actions";

export function CheckoutButtons({ signedIn }: { signedIn: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const buy = (plan: "monthly" | "annual" | "lifetime") =>
    startTransition(async () => {
      setError(null);
      const result = await startCheckoutAction(plan);
      if (result.ok) window.location.assign(result.data.url);
      else setError(result.error.message);
    });

  if (!signedIn) {
    return (
      <div className="flex flex-col gap-3">
        <Button className="w-full" render={<Link href="/sign-up" />}>
          Go Pro — $8/mo
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Sign up first; the calendar part is free anyway.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Button className="w-full" loading={pending} onClick={() => buy("monthly")}>
        Go Pro — $8/mo
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Or{" "}
        <button
          type="button"
          className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline"
          onClick={() => buy("annual")}
        >
          $80/yr
        </button>{" "}
        ·{" "}
        <button
          type="button"
          className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline"
          onClick={() => buy("lifetime")}
        >
          $129 once — founders&apos; lifetime
        </button>
      </p>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </div>
  );
}

export function ManageBillingButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      className="w-full"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await openPortalAction();
          if (result.ok) window.location.assign(result.data.url);
        })
      }
    >
      Manage billing
    </Button>
  );
}
