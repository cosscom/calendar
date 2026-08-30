import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function Cards({ numbered = true, className, ...props }: ComponentProps<"div"> & { numbered?: boolean }) {
  return (
    <div
      {...props}
      data-numbered={numbered || undefined}
      className={cn("docs-cards not-prose my-6 grid gap-4 sm:grid-cols-2", className)}
    />
  );
}

export function Card({
  title,
  description,
  icon,
  href,
  external,
  className,
  children,
  ...props
}: Omit<ComponentProps<"div">, "title"> & {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  href?: string;
  external?: boolean;
}) {
  const body = (
    <>
      {icon && <span className="mb-3 block w-fit text-muted-foreground [&_svg]:size-4">{icon}</span>}
      <span className="block font-heading font-semibold tracking-tight">{title}</span>
      {description && <span className="mt-1.5 block text-pretty text-sm leading-relaxed text-muted-foreground">{description}</span>}
      {children && <span className="mt-2 block text-sm text-muted-foreground">{children}</span>}
    </>
  );
  const cls = cn(
    "docs-card flex h-full flex-col rounded-xl border bg-card p-4 shadow-xs transition-colors",
    href && "hover:border-foreground/30",
    className,
  );
  if (href && external) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cls}>
        {body}
      </a>
    );
  }
  if (href) {
    return (
      <Link href={href} className={cls}>
        {body}
      </Link>
    );
  }
  return (
    <div {...props} className={cls}>
      {body}
    </div>
  );
}
