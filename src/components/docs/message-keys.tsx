import en from "../../../packages/kloq/messages/en.json";
import { Code } from "./ui/inline-code";
import { tableComponents } from "./ui/table";

const { table: Table, thead: Thead, tbody: Tbody, tr: Tr, th: Th, td: Td } = tableComponents;

const MESSAGES = Object.entries(en as Record<string, string>);

/** A key belongs to the area its first word names: `panel_create` to `panel`, `quick_add_title` to `quick`. */
const areaOf = (key: string) => key.slice(0, key.indexOf("_"));

const PLACEHOLDER = /(\{\{\w+\}\})/;

/** The English with its `{{placeholders}}` set apart, so they read as slots and not as text to translate. */
function English({ text }: { text: string }) {
  return text.split(PLACEHOLDER).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="font-mono text-[0.85em] text-muted-foreground">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/**
 * Every key whose first word is one of `areas`, with its English. Read from the
 * JSON the package ships, so the page cannot list a key that is not there or
 * miss one that is.
 */
export function MessageKeys({ areas }: { areas: string[] }) {
  const rows = MESSAGES.filter(([key]) => areas.includes(areaOf(key)));
  return (
    <Table data-message-keys>
      <Thead>
        <Tr>
          <Th>Key</Th>
          <Th>English</Th>
        </Tr>
      </Thead>
      <Tbody>
        {rows.map(([key, text]) => (
          <Tr key={key} data-message-key={key}>
            <Td>
              <Code>{key}</Code>
            </Td>
            <Td>
              <English text={text} />
            </Td>
          </Tr>
        ))}
      </Tbody>
    </Table>
  );
}

/** How many strings there are — the page says so in its first paragraph. */
export function MessageCount() {
  return <>{MESSAGES.length}</>;
}
