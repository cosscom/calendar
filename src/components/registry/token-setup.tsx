import { CopyButton } from "@/components/landing/copy-button";
import { highlight } from "@/components/landing/install-data";
import { ADD_COMMAND, COMPONENTS_JSON_SNIPPET, envLine } from "@/lib/registry-setup";

export async function TokenSetup({ token }: { token: string }) {
  const panes = [
    { file: ".env.local", code: envLine(token), lang: "dotenv", copy: token, copyLabel: "Copy token" },
    { file: "components.json", code: COMPONENTS_JSON_SNIPPET, lang: "json" },
    { file: "terminal", code: ADD_COMMAND, lang: "bash", command: true, copy: ADD_COMMAND, copyLabel: "Copy install command" },
  ];
  const html = await Promise.all(panes.map((p) => highlight(p.code, p.lang)));

  return (
    <div className="overflow-hidden rounded-xl border bg-zinc-950 text-zinc-100 shadow-lg dark:border-zinc-800">
      {panes.map((pane, i) => (
        <div key={pane.file} className="border-b border-zinc-800 last:border-b-0">
          <div className="flex items-center justify-between gap-3 px-4 pt-2.5 font-mono text-[11px] text-zinc-500">
            <span>{pane.file}</span>
            {pane.copy && <CopyButton text={pane.copy} label={pane.copyLabel} />}
          </div>
          <pre className={`overflow-x-auto px-4 pb-3.5 font-mono text-[13px] leading-6 ${pane.command ? "pt-0.5" : "pt-1.5"}`}>
            {pane.command ? (
              <code>
                <span className="select-none text-zinc-500">$ </span>
                <span dangerouslySetInnerHTML={{ __html: html[i] }} />
              </code>
            ) : (
              <code dangerouslySetInnerHTML={{ __html: html[i] }} />
            )}
          </pre>
        </div>
      ))}
    </div>
  );
}
