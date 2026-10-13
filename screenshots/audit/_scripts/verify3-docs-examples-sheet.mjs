// contact sheets for the round-3 docs-examples re-audit: node …-sheet.mjs <out.png> <maxHeight> <file…>
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
const [out, maxH, ...files] = process.argv.slice(2);
const html = `<body style="margin:0;background:#888;display:flex;gap:12px;padding:12px;align-items:flex-start;flex-wrap:wrap;font:11px monospace">${files
  .map((f) => `<figure style="margin:0"><figcaption style="color:#fff;background:#000;padding:2px 4px;max-width:100%">${path.basename(f).replace("verify-", "").replace(".png", "")}</figcaption><img src="file://${path.resolve(f)}" style="display:block;max-height:${maxH}px"></figure>`)
  .join("")}</body>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: Number(process.env.W ?? 1900), height: 800 } });
fs.writeFileSync(out + ".html", html);
await p.goto("file://" + path.resolve(out + ".html"));
await p.waitForLoadState("networkidle");
await p.screenshot({ path: out, fullPage: true });
await b.close();
