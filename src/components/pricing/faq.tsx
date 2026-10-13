import { cn } from "@/lib/utils";

export function Faq({ items, className }: { items: readonly (readonly [string, string])[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-12 border-t md:grid-cols-2", className)}>
      {items.map(([question, answer]) => (
        <div key={question} className="border-b py-5">
          <dt className="font-medium">{question}</dt>
          <dd className="mt-1.5 text-pretty text-sm leading-6 text-muted-foreground">{answer}</dd>
        </div>
      ))}
    </dl>
  );
}
