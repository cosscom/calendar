"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MenuIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Menu, MenuLinkItem, MenuPopup, MenuTrigger } from "@/components/ui/menu";

export type NavItem = { href: string; label: string };

const isCurrent = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** Inline links from md; one menu with the same links below it. */
export function HeaderNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => {
        const current = isCurrent(pathname, item.href);
        return (
          <Button
            key={item.href}
            size="sm"
            variant="ghost"
            className="max-md:hidden"
            aria-current={current ? "page" : undefined}
            data-pressed={current ? "" : undefined}
            render={<Link href={item.href} />}
          >
            {item.label}
          </Button>
        );
      })}
    </>
  );
}

export function HeaderMenu({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <Menu>
      <MenuTrigger render={<Button size="icon-sm" variant="ghost" className="md:hidden" aria-label="Menu" />}>
        <MenuIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        {items.map((item) => (
          <MenuLinkItem
            key={item.href}
            aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
            className="aria-[current=page]:bg-accent"
            render={<Link href={item.href} />}
          >
            {item.label}
          </MenuLinkItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

export function FooterNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
          className="-my-1.5 rounded-sm py-1.5 hover:text-foreground aria-[current=page]:text-foreground"
        >
          {item.label}
        </Link>
      ))}
    </>
  );
}
