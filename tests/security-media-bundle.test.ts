import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";

// Compile entry dependency graphs in-memory only. No Expo export, server import or file writes.
describe("new public client dependency graphs never include private source origins", () => {
  it("contains no private server modules/CDN origins in Community client dependencies", async () => {
    const sources: string[] = [];
    const resolveLocal = (specifier: string, importer: string) => {
      const stem = specifier.startsWith("@/") ? path.resolve(specifier.slice(2)) : path.resolve(path.dirname(importer), specifier);
      return [stem, ...[".web.ts", ".web.tsx", ".ts", ".tsx", ".js"].map(ext => stem + ext), path.join(stem, "index.ts")].find(file => existsSync(file));
    };
    const result = await build({ entryPoints: ["app/(tabs)/community.tsx", "app/community-premium.tsx"], bundle: true, write: false, outdir: "in-memory", platform: "browser", plugins: [{ name: "local-client-graph", setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => {
        if (args.kind === "entry-point") return { path: path.resolve(args.path) };
        if (args.path.startsWith(".") || args.path.startsWith("@/")) {
          const resolved = resolveLocal(args.path, args.importer);
          if (resolved && /\.(?:ts|tsx|js)$/.test(resolved)) return { path: resolved };
        }
        return { path: args.path, external: true };
      });
      builder.onLoad({ filter: /\.(?:ts|tsx|js)$/ }, args => {
        const content = readFileSync(args.path, "utf8"); sources.push(args.path);
        return { contents: content, loader: args.path.endsWith("tsx") ? "tsx" : "ts" };
      });
    } }] });
    expect(sources.some(file => file.includes("/server/"))).toBe(false);
    for (const output of result.outputFiles) {
      expect(output.text).not.toContain("files.manuscdn.com");
      expect(output.text).not.toContain("user_upload_by_module");
      expect(output.text).not.toContain("jEDpvKWUVuUWSAfe");
    }
  });
});
