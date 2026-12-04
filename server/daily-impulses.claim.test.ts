import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableConfig } from "drizzle-orm/mysql-core";
import { pushMessages } from "../drizzle/schema";

const database = vi.hoisted(() => ({
  values: vi.fn(), insert: vi.fn(), createPool: vi.fn(), drizzle: vi.fn(), end: vi.fn(),
  persistedIds: new Set<number>(),
}));
vi.mock("mysql2/promise", () => ({ default: { createPool: database.createPool } }));
vi.mock("drizzle-orm/mysql2", () => ({ drizzle: database.drizzle }));
import { claimDailyImpulsePush, resetDb } from "./db";

const payload = { title: "Dein Impuls für heute 🤍", body: "Dein Wert hängt nicht an deiner Liste.", data: JSON.stringify({ type: "tagesimpuls", date: "2027-01-13", url: "/", route: "/(tabs)", screen: "home" }) };
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  resetDb();
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "mysql://offline:offline@never-connect.invalid/offline");
  database.persistedIds.clear();
  database.end.mockResolvedValue(undefined);
  database.createPool.mockReturnValue({ on: vi.fn(), end: database.end });
  database.drizzle.mockReturnValue({ insert: database.insert });
  database.insert.mockReturnValue({ values: database.values });
  database.values.mockImplementation(async (row: { id: number }) => {
    if (database.persistedIds.has(row.id)) throw { cause: { code: "ER_DUP_ENTRY", errno: 1062 } };
    database.persistedIds.add(row.id);
    return [{ insertId: 0 }]; // Explicit negative ID, not driver insertId.
  });
});
afterEach(() => {
  resetDb();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Dauerhafter Tagesclaim in der vorhandenen Tabelle, nur Mock-DB", () => {
  it("vorhandenes Schema hat signed INT, unique primary key und AUTO_INCREMENT", () => {
    const config = getTableConfig(pushMessages);
    expect(config.name).toBe("push_messages");
    const id = config.columns.find(column => column.name === "id")!;
    expect(id.getSQLType()).toBe("int");
    expect(id.primary).toBe(true);
    expect((id as unknown as { autoIncrement: boolean }).autoIncrement).toBe(true);
    expect(id.getSQLType()).not.toContain("unsigned");
  });
  it("insertet den deterministischen -YYYYMMDD Primärschlüssel in push_messages", async () => {
    expect(await claimDailyImpulsePush("2027-01-13", payload)).toBe(-20270113);
    expect(database.insert).toHaveBeenCalledWith(pushMessages);
    expect(database.values).toHaveBeenCalledWith({ ...payload, id: -20270113 });
    expect(database.values).toHaveBeenCalledTimes(1);
  });
  it("parallele Aufrufe wählen genau einen Gewinner per Insert/PK", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => claimDailyImpulsePush("2027-01-13", payload)));
    expect(results.filter(id => id === -20270113)).toHaveLength(1);
    expect(results.filter(id => id === null)).toHaveLength(19);
    expect(database.persistedIds.size).toBe(1);
  });
  it("Doppelclaim bleibt auch nach DB-/Prozess-Neustart ausgeschlossen", async () => {
    expect(await claimDailyImpulsePush("2027-01-13", payload)).toBe(-20270113);
    resetDb(); // The DB mock's persisted primary keys survive connection reset.
    expect(await claimDailyImpulsePush("2027-01-13", payload)).toBeNull();
    expect(await claimDailyImpulsePush("2027-01-14", payload)).toBe(-20270114);
    expect(database.persistedIds.size).toBe(2);
  });
  it("behandelt echte Duplicate-Key-Fehler ohne title/UTC-Read und ohne Änderungsquery", async () => {
    database.values.mockRejectedValue({ cause: { code: "ER_DUP_ENTRY", errno: 1062, sqlMessage: "private-id" } });
    expect(await claimDailyImpulsePush("2027-01-13", payload)).toBeNull();
    expect(database.values).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
  });
  it.each(["2027-02-30", "2026-13-05", "2026-12-00", "2026-2-05", "", "2026-12-05;DELETE", "0000-01-01"])("ungültiges Datum wird vor jedem DB-Zugriff abgewiesen: %s", async date => {
    await expect(claimDailyImpulsePush(date, payload)).rejects.toThrow();
    expect(database.createPool).not.toHaveBeenCalled();
    expect(database.insert).not.toHaveBeenCalled();
  });
  it("unbestätigtes INSERT nach Verbindungsabbruch wird niemals wiederholt", async () => {
    database.values.mockRejectedValue({ query: "INSERT INTO push_messages ... private", params: ["private-token"], cause: { code: "ECONNRESET", message: "private-password" } });
    await expect(claimDailyImpulsePush("2027-01-13", payload)).rejects.toThrow("nicht sicher reserviert");
    expect(database.values).toHaveBeenCalledTimes(1);
    expect(database.end).toHaveBeenCalledTimes(1);
    const logs = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logs).toContain("ECONNRESET");
    expect(logs).not.toMatch(/private|INSERT|params/);
  });
  it("andere DB-Fehler werden nicht als Duplikat verschluckt oder ungeprüft wiederholt", async () => {
    database.values.mockRejectedValue({ cause: { code: "ER_BAD_FIELD_ERROR", errno: 1054 } });
    await expect(claimDailyImpulsePush("2027-01-13", payload)).rejects.toThrow("nicht sicher reserviert");
    expect(database.values).toHaveBeenCalledTimes(1);
  });
  it("überschreibt einen zur Laufzeit eingeschleusten positiven id mit dem sicheren Claim", async () => {
    await claimDailyImpulsePush("2027-01-13", { ...payload, id: 123 } as typeof payload);
    expect(database.values).toHaveBeenCalledWith({ ...payload, id: -20270113 });
  });
});
