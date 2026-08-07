"use client";

/**
 * The People surface mounted over `/calendar`: ⌘K registration, the sheet's
 * open/selection state, and the shared upgrade flow. The calendar client only
 * renders this — everything else lives here (see PLAN.pro.md, Feature 2).
 */

import { useCallback, useEffect, useState } from "react";

import { registerCommands } from "kloq";

import { useUpgradeFlow } from "@/components/upgrade-dialog";

import { listPeopleAction, type PersonDTO } from "../people-actions";
import { PeopleSheet } from "./people-sheet";

const RECENT_COMMAND_COUNT = 8;

export function PeopleSurface({ peopleBeta = false }: { peopleBeta?: boolean }) {
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  const [recent, setRecent] = useState<PersonDTO[]>([]);
  const { openUpgrade, upgradeDialog } = useUpgradeFlow();

  useEffect(() => {
    void listPeopleAction().then((result) => {
      if (result.ok) setRecent(result.data.slice(0, RECENT_COMMAND_COUNT));
    });
  }, []);

  const handlePeopleLoaded = useCallback((rows: PersonDTO[]) => {
    setRecent(rows.slice(0, RECENT_COMMAND_COUNT));
  }, []);

  useEffect(
    () =>
      registerCommands(
        {
          id: "people:browse",
          label: "Browse people…",
          keywords: "contacts person people",
          group: "People",
          run: () => {
            setPersonId(null);
            setOpen(true);
          },
        },
        ...recent.map((p, i) => ({
          id: `people:open:${p.id}`,
          label: `Open person — ${p.displayName ?? p.email}`,
          keywords: p.email,
          group: "People",
          order: i + 1,
          run: () => {
            setPersonId(p.id);
            setOpen(true);
          },
        })),
      ),
    [recent],
  );

  return (
    <>
      <PeopleSheet
        open={open}
        onOpenChange={setOpen}
        personId={personId}
        onPersonSelect={setPersonId}
        peopleBeta={peopleBeta}
        onUpgrade={openUpgrade}
        onPeopleLoaded={handlePeopleLoaded}
      />
      {upgradeDialog}
    </>
  );
}
