import type { ComponentProps } from "react";

export function Table(props: ComponentProps<"table">) {
  return (
    <div className="docs-table not-prose">
      <table {...props} />
    </div>
  );
}
