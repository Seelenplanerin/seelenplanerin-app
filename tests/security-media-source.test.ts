import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, writeFile, rm, symlink } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { EventEmitter } from "node:events";
const net = vi.hoisted(() => ({ request: vi.fn(), lookup: vi.fn() }));
vi.mock("node:https", () => ({ request: net.request }));
vi.mock("node:dns/promises", () => ({ lookup: net.lookup }));
import { audioByteRange, checkedAudioOrigin, isPublicAudioAddress, openPrivateAudioSource } from "../server/private-audio-source";
import { visibleCommunityPosts } from "../lib/community-sample-posts";
let root: string;
beforeEach(async () => { root = await mkdtemp(path.join(os.tmpdir(), "security-media-")); delete process.env.PRIVATE_AUDIO_ROOT; delete process.env.PRIVATE_AUDIO_REQUIRE_LOCAL; });
afterEach(async () => { delete process.env.PRIVATE_AUDIO_ROOT; delete process.env.PRIVATE_AUDIO_REQUIRE_LOCAL; await rm(root, { recursive: true, force: true }); });
describe("private source SSRF and path protections", () => {
  it.each(["http://files.manuscdn.com/a.mp3", "https://127.0.0.1/a.mp3", "https://169.254.169.254/a.mp3", "https://files.manuscdn.com.attacker.invalid/a.mp3", "https://user:pass@files.manuscdn.com/a.mp3", "https://files.manuscdn.com:8443/a.mp3", "https://files.manuscdn.com/../a.mp3", "https://files.manuscdn.com/%2e%2e/a.mp3", "https://files.manuscdn.com/%252e%252e/a.mp3", "https://files.manuscdn.com/a.html"])("rejects unsafe origin %s", value => expect(() => checkedAudioOrigin(value)).toThrow());
  it.each(["127.0.0.1", "10.1.1.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.1.1", "::1", "::ffff:127.0.0.1", "224.1.1.1"])("denies internal/reserved addresses %s", value => expect(isPublicAudioAddress(value)).toBe(false));
  it("pins only public IPv4 destinations", async () => { net.lookup.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]); await expect(openPrivateAudioSource({ id: "1", origin: "https://files.manuscdn.com/a.mp3" }, { head: true, signal: new AbortController().signal })).rejects.toThrow(); expect(net.request).not.toHaveBeenCalled(); expect(isPublicAudioAddress("8.8.8.8")).toBe(true); });
  it("pins vetted DNS, forwards only audio headers and no credentials/redirects", async () => {
    net.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    const upstreamResponse = { statusCode: 206, headers: { "content-type": "audio/mpeg", "content-length": "3", "content-range": "bytes 0-2/3", location: "https://private.invalid/origin.mp3", "set-cookie": "secret", etag: "origin-revealing" }, destroy: vi.fn() };
    let options: any;
    net.request.mockImplementation((_url, opts, callback) => { options = opts; const req = Object.assign(new EventEmitter(), { setTimeout: vi.fn(), end: () => callback(upstreamResponse) }); return req; });
    const result = await openPrivateAudioSource({ id: "1", origin: "https://files.manuscdn.com/a.mp3" }, { head: true, range: "bytes=0-2", signal: new AbortController().signal });
    expect(result.headers).toEqual({ "Accept-Ranges": "bytes", "Content-Type": "audio/mpeg", "Content-Length": "3", "Content-Range": "bytes 0-2/3" });
    expect(options.headers).toEqual({ "Accept-Encoding": "identity", Range: "bytes=0-2" });
    const callback = vi.fn(); options.lookup("ignored.invalid", {}, callback); expect(callback).toHaveBeenCalledWith(null, "8.8.8.8", 4);
    upstreamResponse.statusCode = 302;
    await expect(openPrivateAudioSource({ id: "1", origin: "https://files.manuscdn.com/a.mp3" }, { head: true, signal: new AbortController().signal })).rejects.toThrow("Upstream unavailable");
  });
  it("serves local bytes and HEAD with no network", async () => {
    process.env.PRIVATE_AUDIO_ROOT = root; process.env.PRIVATE_AUDIO_REQUIRE_LOCAL = "1";
    const filename = "a".repeat(64) + ".mp3"; await writeFile(path.join(root, filename), "abcdef"); await writeFile(path.join(root, "manifest.json"), JSON.stringify({ 1: filename }));
    const stream = await openPrivateAudioSource({ id: "1", origin: "unused" }, { head: false, range: "bytes=1-3", signal: new AbortController().signal });
    const chunks = []; for await (const chunk of stream.body!) chunks.push(chunk); expect(Buffer.concat(chunks).toString()).toBe("bcd"); expect(stream.status).toBe(206); expect(stream.headers["Content-Range"]).toBe("bytes 1-3/6");
    const head = await openPrivateAudioSource({ id: "1", origin: "unused" }, { head: true, signal: new AbortController().signal }); expect(head.body).toBeUndefined(); expect(head.headers["Content-Length"]).toBe("6"); expect(net.request).not.toHaveBeenCalled();
  });
  it("returns 416 on unsatisfiable local ranges", async () => { process.env.PRIVATE_AUDIO_ROOT = root; const filename = "b".repeat(64) + ".mp3"; await writeFile(path.join(root, filename), "abc"); await writeFile(path.join(root, "manifest.json"), JSON.stringify({ 1: filename })); const result = await openPrivateAudioSource({ id: "1", origin: "unused" }, { head: false, range: "bytes=99-100", signal: new AbortController().signal }); expect(result.status).toBe(416); expect(result.headers["Content-Range"]).toBe("bytes */3"); });
  it("refuses manifest traversal and symlink files", async () => { process.env.PRIVATE_AUDIO_ROOT = root; await writeFile(path.join(root, "manifest.json"), JSON.stringify({ 1: "../escape.mp3" })); await expect(openPrivateAudioSource({ id: "1", origin: "unused" }, { head: true, signal: new AbortController().signal })).rejects.toThrow(); const filename = "b".repeat(64) + ".mp3"; await symlink("/etc/passwd", path.join(root, filename)); await writeFile(path.join(root, "manifest.json"), JSON.stringify({ 1: filename })); await expect(openPrivateAudioSource({ id: "1", origin: "unused" }, { head: true, signal: new AbortController().signal })).rejects.toThrow(); });
  it("fails closed when local-only storage is absent", async () => { process.env.PRIVATE_AUDIO_REQUIRE_LOCAL = "1"; await expect(openPrivateAudioSource({ id: "1", origin: "https://files.manuscdn.com/a.mp3" }, { head: true, signal: new AbortController().signal })).rejects.toThrow(); expect(net.request).not.toHaveBeenCalled(); });
  it("parses suffix/open ranges and rejects inversions", () => { expect(audioByteRange("bytes=-2", 6)).toEqual({ start: 4, end: 5 }); expect(audioByteRange("bytes=2-", 6)).toEqual({ start: 2, end: 5 }); expect(() => audioByteRange("bytes=4-2", 6)).toThrow(); expect(() => audioByteRange("bytes=-0", 6)).toThrow(); });
});
describe("legacy sample display filter, no storage mutation", () => {
  it("filters only exact known fixtures, preserving edited and genuine posts", () => {
    const fixture = { id: "default-4", titel: "Frage zu Heilsteinen", text: "Welchen Heilstein empfehlt ihr für mehr Schutz im Alltag? Ich trage gerade Rosenquarz aber spüre dass ich etwas Stärkeres brauche.", von: "Julia K.", istLara: false };
    const real = { ...fixture, id: "user-1" }; const edited = { ...fixture, text: "Echter eigener Inhalt" };
    const posts = Object.freeze([Object.freeze(fixture), Object.freeze(real), Object.freeze(edited)]); const visible = visibleCommunityPosts(posts);
    expect(visible).toEqual([real, edited]); expect(posts).toHaveLength(3); expect(visibleCommunityPosts([])).toEqual([]);
  });
});
