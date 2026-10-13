"use client";

import { useActionState } from "react";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export function RotateToken({ rotate }: { rotate: () => Promise<void> }) {
  const [, submit, pending] = useActionState(async () => {
    await rotate();
    return null;
  }, null);

  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive-outline" />}>Rotate token</AlertDialogTrigger>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Rotate this token?</AlertDialogTitle>
          <AlertDialogDescription>
            Every token issued so far stops working the moment you confirm. CI and teammates keep failing until they have the new one.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Keep this token</AlertDialogClose>
          <form action={submit} aria-busy={pending}>
            <Button type="submit" variant="destructive" loading={pending} className="w-full">
              Rotate token
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
