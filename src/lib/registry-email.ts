import "server-only";
import { Resend } from "resend";
import { ADD_COMMAND, COMPONENTS_JSON_SNIPPET, envLine } from "@/lib/registry-setup";

const FROM = process.env.KLOQ_EMAIL_FROM ?? "kloq <no-reply@kloq.dev>";

let client: Resend | null = null;

function resend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return (client ??= new Resend(key));
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const pre = (code: string) =>
  `<pre style="background:#f4f4f5;border-radius:8px;padding:12px 16px;font-family:ui-monospace,monospace;font-size:13px;overflow-x:auto">${escapeHtml(code)}</pre>`;

export async function sendTokenEmail(to: string, token: string): Promise<boolean> {
  const api = resend();
  if (!api) return false;
  const setup = `${envLine(token)}\n\n# components.json\n${COMPONENTS_JSON_SNIPPET}\n\n${ADD_COMMAND}`;
  const { error } = await api.emails.send({
    from: FROM,
    to,
    subject: "Your kloq Source token",
    text: `Thanks for buying kloq Source.\n\nYour registry token:\n\n${token}\n\nPut it in .env.local, point components.json at the registry, and install:\n\n${setup}\n\nLose it or want a new one? https://kloq.dev/registry/token\n\n— kloq`,
    html: [
      `<p>Thanks for buying kloq Source.</p>`,
      `<p>Your registry token:</p>`,
      pre(token),
      `<p>Put it in <code>.env.local</code>, point <code>components.json</code> at the registry, and install:</p>`,
      pre(setup),
      `<p>Lose it or want a new one? <a href="https://kloq.dev/registry/token">kloq.dev/registry/token</a></p>`,
      `<p>— kloq</p>`,
    ].join("\n"),
  });
  if (error) throw new Error(`Resend: ${error.message}`);
  return true;
}

export async function sendLinkEmail(to: string, url: string): Promise<boolean> {
  const api = resend();
  if (!api) return false;
  const { error } = await api.emails.send({
    from: FROM,
    to,
    subject: "Your kloq Source token link",
    text: `This link shows your kloq registry token and lets you rotate it. It expires in 30 minutes.\n\n${url}\n\nIf you didn't ask for this, ignore it — nothing changes until the link is used.\n\n— kloq`,
    html: [
      `<p>This link shows your kloq registry token and lets you rotate it. It expires in 30 minutes.</p>`,
      `<p><a href="${escapeHtml(url)}">Open your token</a></p>`,
      `<p>If you didn't ask for this, ignore it — nothing changes until the link is used.</p>`,
      `<p>— kloq</p>`,
    ].join("\n"),
  });
  if (error) throw new Error(`Resend: ${error.message}`);
  return true;
}
