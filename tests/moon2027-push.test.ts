import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import source from "../data/moon-calendar-2027.json";
import { berlinMoonDateKey, getMoonRitual2027, moonPushHint } from "../server/moon-ritual-data";

// Deliberately pure: never import the sender, DB, server bootstrap or any network module.
const senderSource = readFileSync("server/moon-rituals.ts", "utf8");
const rituals = source.mond.filter(entry => entry.phase === "Vollmond" || entry.phase === "Neumond");
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

describe("Mond-Push: ausschließlich Originaltermine und Originaltexte 2027", () => {
  it("uses exactly 25 of the original 49 dates (12 full, 13 new), never quarters", () => {
    expect(source.mond).toHaveLength(49);
    expect(rituals).toHaveLength(25);
    const mapped = source.mond.map(entry => getMoonRitual2027(entry.datum)).filter(Boolean);
    expect(mapped).toHaveLength(25);
    expect(mapped.filter(entry => entry!.phase === "vollmond")).toHaveLength(12);
    expect(mapped.filter(entry => entry!.phase === "neumond")).toHaveLength(13);
    expect(new Set(mapped.map(entry => entry!.date)).size).toBe(25);
  });

  it.each(source.mond)("resolves or excludes original $phase on $datum", entry => {
    const result = getMoonRitual2027(entry.datum);
    if (entry.phase !== "Vollmond" && entry.phase !== "Neumond") {
      expect(result).toBeUndefined();
      return;
    }
    expect(result).toMatchObject({
      date: entry.datum,
      phase: entry.phase === "Vollmond" ? "vollmond" : "neumond",
      zodiac: entry.zeichen.replace(/^(im|in der|in den) /, ""),
      title: `${entry.phase} ${entry.zeichen} – ${entry.titel}`,
      body: [entry.titel, entry.worum, entry.schritte!.map((step, i) => `${i + 1}. ${step}`).join("\n"), entry.dein_satz].join("\n\n"),
    });
    expect(result!.body).toContain(entry.worum);
    for (const step of entry.schritte!) expect(result!.body).toContain(step);
    expect(result!.body).toContain(entry.dein_satz);
  });

  it.each(["2026-12-31", "2027-01-01", "2027-01-06", "2027-12-28", "2027-12-31", "2028-01-01"])("does not invent an event on %s", date => {
    expect(getMoonRitual2027(date)).toBeUndefined();
  });

  it("retains first and last rituals and both August new moons", () => {
    expect(getMoonRitual2027("2027-01-07")?.title).toContain("Mein erster Schritt");
    expect(getMoonRitual2027("2027-12-27")?.title).toContain("Mein Jahr 2028");
    expect(getMoonRitual2027("2027-08-02")?.phase).toBe("neumond");
    expect(getMoonRitual2027("2027-08-31")?.phase).toBe("neumond");
  });

  it("retains the original JSON bytes", () => {
    expect(sha256(readFileSync("data/moon-calendar-2027.json"))).toBe("0182818da191c51c5e6fafa868043dad4246434ef073a9904bb3f67e55a38870");
  });
});

describe("Mond-Push: Europe/Berlin unabhängig vom Host und DST", () => {
  it.each([
    ["2026-12-31T23:00:00Z", "2027-01-01"],
    ["2027-01-06T22:59:59Z", "2027-01-06"],
    ["2027-01-06T23:00:00Z", "2027-01-07"],
    ["2027-03-27T22:59:59Z", "2027-03-27"],
    ["2027-03-27T23:00:00Z", "2027-03-28"],
    ["2027-03-28T00:59:59Z", "2027-03-28"],
    ["2027-03-28T01:00:00Z", "2027-03-28"],
    ["2027-03-28T22:00:00Z", "2027-03-29"],
    ["2027-04-20T22:00:00Z", "2027-04-21"],
    ["2027-10-30T22:00:00Z", "2027-10-31"],
    ["2027-10-31T00:30:00Z", "2027-10-31"],
    ["2027-10-31T01:30:00Z", "2027-10-31"],
    ["2027-10-31T22:59:59Z", "2027-10-31"],
    ["2027-10-31T23:00:00Z", "2027-11-01"],
    ["2027-12-31T23:00:00Z", "2028-01-01"],
  ])("maps %s to Berlin date %s", (instant, expected) => {
    expect(berlinMoonDateKey(new Date(instant))).toBe(expected);
  });

  it("selects the source event using the Berlin day, not the UTC day", () => {
    const key = berlinMoonDateKey(new Date("2027-04-20T22:30:00Z"));
    expect(getMoonRitual2027(key)).toMatchObject({ date: "2027-04-21", phase: "vollmond" });
  });
});

describe("Mond-Push: kurze Hinweise und Legacy-Schutz", () => {
  it.each(["vollmond", "neumond"] as const)("keeps %s hint short and points to Mond in the new app", phase => {
    const hint = moonPushHint(phase);
    expect(hint.length).toBeLessThanOrEqual(120);
    expect(hint).toContain("unter Mond in der neuen App");
    expect(hint).not.toContain("1.");
    expect(hint).not.toContain("Schau unter Rituale");
  });

  it("mentions stones and moonlight only in the full-moon notification", () => {
    expect(moonPushHint("vollmond")).toContain("Lege deine Steine heute Nacht ins Mondlicht");
    expect(moonPushHint("neumond")).not.toMatch(/Steine|Kristalle|Mondlicht/);
  });

  it.each([
    ["VOLLMOND_RITUALE_2026", "e4e7f91ef15a81b873453863deecf785d60c635d76e850446559f49d3d20a83e"],
    ["NEUMOND_RITUALE_2026", "4e4f22657d5c56f01726eae7ba58a066353ff119bc00e90f47c468da954309de"],
  ])("keeps %s byte-identical to the existing original", (name, hash) => {
    const block = senderSource.match(new RegExp(`const ${name}: MoonEvent\\[\\] = (\\[[\\s\\S]*?\\n\\]);`))![1];
    expect(sha256(block)).toBe(hash);
  });

  it("wires the new lookup and hints into the sender, retaining full DB body and both push channels", () => {
    expect(senderSource).toContain("const todayStr = berlinMoonDateKey(now)");
    expect(senderSource).toContain("getMoonRitual2027(todayStr)");
    expect(senderSource).toContain('const keyword = type === "vollmond" ? "Vollmond" : "Neumond"');
    expect(senderSource).toContain("const pushHint = moonPushHint(type)");
    expect(senderSource).toMatch(/createPushMessage\(\{\s*title: ritual\.title,\s*body: ritual\.body,/);
    expect(senderSource).toMatch(/sendWebPushToAll\(\{ title: ritual\.title, body: pushHint/);
    expect(senderSource).toMatch(/const messages = chunk\.map[\s\S]*?body: pushHint/);
  });
});
