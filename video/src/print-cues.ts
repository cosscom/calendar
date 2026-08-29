import { cues } from "./sfx";
const fps = 30;
const fmt = (f: number) => `${Math.floor(f / fps / 60)}:${String((f / fps) % 60).padStart(5, "0").replace(/(\.\d)\d*$/, "$1")}`;
const byName = new Map<string, number[]>();
for (const c of cues()) byName.set(c.sfx, [...(byName.get(c.sfx) ?? []), c.frame]);
for (const [name, frames] of byName) console.log(`${name}\t${frames.length}\t${frames.slice(0, 6).map(fmt).join(", ")}${frames.length > 6 ? ", …" : ""}`);
