"use client";

import { useCallback, useState, type ReactElement } from "react";

import { startCheckoutAction } from "@/app/(app)/billing-actions";
import { Button } from "@/components/ui/button";
import { toastManager } from "@/components/ui/toast";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";

export interface UpgradeDialogProps {
  open: boolean;
  /** The one sentence — named where the gate lives. */
  sentence?: string;
  price?: string;
  onUpgrade: () => void;
  onDismiss: () => void;
}

/** The only upgrade dialog in the app. See PLAN.pro.md — the class rules. */
export function UpgradeDialog({
  open,
  sentence = "A second connected account is a Pro thing.",
  price = "$8/mo, or $80 a year",
  onUpgrade,
  onDismiss,
}: UpgradeDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
    >
      <DialogPopup showCloseButton={false} className="max-w-sm">
        <DialogHeader>
          <DialogTitle>kloq Pro</DialogTitle>
          <DialogDescription>{sentence}</DialogDescription>
        </DialogHeader>
        <DialogFooter variant="bare" className="sm:items-center sm:justify-between">
          <span className="text-muted-foreground text-sm">{price}</span>
          <div className="flex gap-2 max-sm:flex-col-reverse">
            <Button variant="ghost" onClick={onDismiss}>
              Not now
            </Button>
            <Button onClick={onUpgrade}>Upgrade</Button>
          </div>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/**
 * The one upgrade flow every gate shares: open with a sentence, `Upgrade`
 * starts a monthly checkout, `Not now` runs the surface's dismissal memory.
 */
export function useUpgradeFlow(): {
  openUpgrade: (sentence: string, onDismissed?: () => void) => void;
  upgradeDialog: ReactElement;
} {
  const [gate, setGate] = useState<{
    sentence: string;
    onDismissed?: () => void;
  } | null>(null);

  const openUpgrade = useCallback(
    (sentence: string, onDismissed?: () => void) =>
      setGate({ sentence, onDismissed }),
    [],
  );

  const dismiss = useCallback(() => {
    setGate((current) => {
      current?.onDismissed?.();
      return null;
    });
  }, []);

  const upgrade = useCallback(async () => {
    const result = await startCheckoutAction("monthly");
    if (result.ok) {
      window.location.assign(result.data.url);
      return;
    }
    if (result.error.type === "BillingNotConfigured") {
      toastManager.add({ title: "Billing isn't set up on this install." });
    } else {
      toastManager.add({
        title: "Couldn't start checkout",
        description: result.error.message,
      });
    }
    setGate(null);
  }, []);

  const upgradeDialog = (
    <UpgradeDialog
      open={gate !== null}
      sentence={gate?.sentence}
      price="$8/mo"
      onUpgrade={() => void upgrade()}
      onDismiss={dismiss}
    />
  );

  return { openUpgrade, upgradeDialog };
}
