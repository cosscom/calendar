import { CodePanes } from "@/components/site/code-panes";
import { highlight } from "@/components/site/highlight";
import { ADD_COMMAND, COMPONENTS_JSON_SNIPPET, envLine } from "@/lib/registry-setup";

export async function TokenSetup({ token }: { token: string }) {
  const env = envLine(token);
  const [envHtml, jsonHtml, addHtml] = await Promise.all([
    highlight(env, "dotenv"),
    highlight(COMPONENTS_JSON_SNIPPET, "json"),
    highlight(ADD_COMMAND, "bash"),
  ]);

  return (
    <CodePanes
      panes={[
        { title: ".env.local", code: env, html: envHtml, copy: token, copyLabel: "Copy token" },
        { title: "components.json", code: COMPONENTS_JSON_SNIPPET, html: jsonHtml, copyLabel: "Copy registry config" },
        { title: "terminal", code: ADD_COMMAND, html: addHtml, command: true, copyLabel: "Copy install command" },
      ]}
    />
  );
}
