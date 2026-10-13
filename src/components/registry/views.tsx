import Link from "next/link";
import type { ReactNode } from "react";
import { PageHero } from "@/components/site/page-hero";
import { Mono, Row } from "@/components/site/section";
import { TEXT_LINK } from "@/components/site/text-link";
import { Card } from "@/components/ui/card";
import { Landed } from "./landed";
import { RotateToken } from "./rotate-token";
import { TokenRequest } from "./token-request";
import { TokenSetup } from "./token-setup";
import WHAT_LANDS from "./what-lands.json";

function RegistryHero({ label, title, lede, children }: { label: string; title: string; lede: string; children?: ReactNode }) {
  return (
    <PageHero
      standalone
      eyebrow={[
        "registry",
        <span key="label" className="text-foreground">
          {label}
        </span>,
      ]}
      title={title}
      lede={lede}
    >
      {children && <Row>{children}</Row>}
    </PageHero>
  );
}

type Action = (formData: FormData) => Promise<void>;

export function TokenReady({ token, rotated, rotate }: { token: string; rotated: boolean; rotate: () => Promise<void> }) {
  return (
    <RegistryHero
      label="your token"
      title={rotated ? "Rotated. This is the new one." : "Here's your token."}
      lede={
        rotated
          ? "Every previously issued token just stopped working — update KLOQ_REGISTRY_TOKEN wherever it lives."
          : "The same setup as day one. Rotating mints a new token and kills every old one."
      }
    >
      <div className="max-w-2xl py-8">
        <TokenSetup token={token} />
        <div className="mt-6">
          <RotateToken rotate={rotate} />
        </div>
      </div>
    </RegistryHero>
  );
}

export function TokenAsk({ request, sent, expired }: { request: Action; sent: boolean; expired: boolean }) {
  return (
    <RegistryHero
      label="your token"
      title="Get a sign-in link."
      lede="Enter the email you bought with and we'll send a link that shows your registry token — and lets you rotate it. The link expires in 30 minutes."
    >
      <div className="max-w-md py-8">
        <TokenRequest action={request} sent={sent} expired={expired} />
      </div>
    </RegistryHero>
  );
}

export function WelcomeReady({ token }: { token: string }) {
  return (
    <RegistryHero
      label="welcome"
      title="The source is yours."
      lede="This is your registry token — it's also in your inbox. Three steps and components/kloq/ lands in your repo."
    >
      <div className="grid grid-cols-1 items-stretch gap-10 py-8 lg:grid-cols-12 lg:gap-14">
        <div className="min-w-0 lg:col-span-7">
          <TokenSetup token={token} />
          <Mono className="mt-4 block">
            Lost it, or want a fresh one? Rotate any time at{" "}
            <Link href="/registry/token" className={TEXT_LINK}>
              kloq.dev/registry/token
            </Link>
            .
          </Mono>
        </div>
        <div className="flex flex-col max-lg:hidden lg:col-span-5">
          <Card className="flex-1 overflow-hidden">
            <Landed />
          </Card>
          <Mono className="mt-4 block">as promised — accepted, on the calendar. {WHAT_LANDS.files} files under components/kloq/.</Mono>
        </div>
      </div>
    </RegistryHero>
  );
}

export function WelcomePending() {
  return (
    <RegistryHero
      label="welcome"
      title="Payment is still processing."
      lede="Refresh in a moment — your token will be here, and a copy lands in your inbox as soon as the payment settles."
    />
  );
}
