#!/usr/bin/env node
/**
 * LOCAL COPY ONLY, NEVER executed automatically. No network, DB, deletion or source mutation.
 * Plan: [{ id: 123, isPremium: 1, title: "...", sourcePath: "/absolute/approved-local-file.mp3" },
 *        { id: "mantra", sourcePath: "/absolute/approved-local-mantra.mp3" }]
 * Dry run: node scripts/prepare-private-audio.mjs /absolute/plan.json /absolute/private-root
 * Copy only after a separate approval: append --apply-approved-local-copy
 * Deployment/storage/CDN changes and origin retirement remain separate manual approvals.
 */
import { createHash } from "node:crypto";
import { readFile, mkdir, copyFile, writeFile, realpath, lstat } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";

async function main() {
  const [planFile, target, flag] = process.argv.slice(2);
  if (!planFile || !target || (flag && flag !== "--apply-approved-local-copy")) throw new Error("Usage: prepare-private-audio.mjs PLAN.json PRIVATE_ROOT [--apply-approved-local-copy]");
  if (![planFile, target].every(path.isAbsolute)) throw new Error("Absolute paths required");
  // Resolve the existing parent too: symlinks must not place a private root into a served app tree.
  const app = await realpath(process.cwd());
  const parent = await realpath(path.dirname(target));
  const destination = path.join(parent, path.basename(target));
  if (destination === app || destination.startsWith(app + path.sep) || /(?:^|\/)(?:public|web-dist|dist|assets|static)(?:\/|$)/i.test(destination)) throw new Error("Private root must be outside served/application trees");
  try { if ((await lstat(target)).isSymbolicLink()) throw new Error("Symlink target forbidden"); } catch (error) { if (error.code !== "ENOENT") throw error; }
  const plan = JSON.parse(await readFile(planFile, "utf8"));
  if (!Array.isArray(plan) || !plan.length || plan.length > 1000) throw new Error("Invalid plan");
  const manifest = Object.create(null), copies = [];
  for (const item of plan) {
    const id = String(item.id);
    if (!(id === "mantra" || (/^[1-9]\d{0,9}$/.test(id) && item.isPremium === 1))) throw new Error("Public or invalid audio entry forbidden");
    // The two public originals must not be included, even in a misclassified plan.
    if (typeof item.title === "string" && /(?:^|\W)(?:mut|selbstliebe)(?:$|\W)/i.test(item.title)) throw new Error("Public originals excluded");
    if (manifest[id]) throw new Error("Duplicate audio ID");
    if (typeof item.sourcePath !== "string" || !path.isAbsolute(item.sourcePath)) throw new Error("Local absolute source required; URLs forbidden");
    const info = await lstat(item.sourcePath);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 500 * 1024 * 1024) throw new Error("Invalid source file");
    const extension = path.extname(item.sourcePath).toLowerCase();
    if (!/^\.(?:mp3|m4a|mp4|wav|ogg|aac)$/.test(extension)) throw new Error("Unsupported audio type");
    const digest = createHash("sha256").update(await readFile(item.sourcePath)).digest("hex");
    const name = digest + extension;
    manifest[id] = name; copies.push([item.sourcePath, path.join(destination, name)]);
  }
  console.log(`Validated ${copies.length} private entries; public originals excluded. No origin URLs, paths or customer data printed.`);
  if (!flag) { console.log("DRY RUN: no files written. Separate approval required before local copy, storage setup and origin retirement."); return; }
  await mkdir(destination, { recursive: false, mode: 0o700 });
  const copied = new Set();
  for (const [source, output] of copies) {
    if (copied.has(output)) continue;
    await copyFile(source, output, constants.COPYFILE_EXCL);
    copied.add(output);
  }
  // Exclusive manifest write; never replace a pre-existing mapping. No DB changes required.
  await writeFile(path.join(destination, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  console.log("Local private copies prepared. No old files deleted; no DB/network/deploy action taken.");
}
main().catch(() => { console.error("Private-audio preparation stopped safely. Check local plan and destination; no source file is modified."); process.exitCode = 1; });
