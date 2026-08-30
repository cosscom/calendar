"use client";

import { useMemo, useState } from "react";
import { Kloq } from "kloq";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { seedsFor, sessionAdapter, storageKey, TENANTS, type Tenant } from "./data";

export default function CustomPersistenceExample() {
  const [tenant, setTenant] = useState<Tenant>("acme");
  const [generation, setGeneration] = useState(0);
  const adapter = useMemo(() => sessionAdapter(tenant), [tenant]);
  const seeds = useMemo(() => seedsFor(tenant), [tenant]);

  const clear = () => {
    adapter.clear();
    setGeneration((n) => n + 1);
  };

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5 font-mono text-xs text-muted-foreground">
        <span>tenant</span>
        <div role="group" aria-label="Tenant" className="inline-flex rounded-lg border bg-background p-0.5">
          {TENANTS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tenant === t}
              onClick={() => setTenant(t)}
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors",
                tenant === t ? "bg-foreground text-background" : "hover:text-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </div>
        <span className="truncate">sessionStorage · {storageKey(tenant)}</span>
        <Button size="xs" variant="outline" className="ml-auto font-mono text-xs" onClick={clear}>
          clear this tenant
        </Button>
      </div>

      <div className="h-[26rem]">
        {/* the key remounts the store: a new tenant loads its own copy, a clear starts from seeds */}
        <Kloq
          key={`${tenant}:${generation}`}
          storage={`tenant-${tenant}`}
          persistence={adapter}
          defaultEvents={seeds}
          designMode={false}
          responsive={false}
        >
          <Kloq.Toolbar />
        </Kloq>
      </div>
    </div>
  );
}
