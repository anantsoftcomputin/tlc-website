import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  user: null as null | {
    uid: string;
    orgId: string;
    role: string;
    emailVerified: boolean;
    email: string;
  },
  rows: new Map<string, Record<string, unknown>>(),
  rateAllowed: true,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: async () => mock.user,
}));
vi.mock("@/lib/security/public-request", () => ({
  consumePublicRateLimit: async () => ({
    allowed: mock.rateAllowed,
    retryAfter: 60,
  }),
}));
vi.mock("@/lib/firebase/admin", () => {
  function snapshot(path: string) {
    return { exists: mock.rows.has(path), data: () => mock.rows.get(path) };
  }
  function ref(path: string): unknown {
    return {
      path,
      collection: (name: string) => ref(`${path}/${name}`),
      doc: (name: string) => ref(`${path}/${name}`),
      get: async () => snapshot(path),
      limit: () => ({
        get: async () => ({
          docs: [...mock.rows]
            .filter(
              ([key]) =>
                key.startsWith(`${path}/`) &&
                key.slice(path.length + 1).indexOf("/") === -1,
            )
            .map(([key]) => snapshot(key)),
        }),
      }),
    };
  }
  return {
    getAdminFirestore: () => ({
      collection: (name: string) => ref(name),
      runTransaction: async (callback: (tx: unknown) => unknown) =>
        callback({
          get: async (r: { path: string }) => snapshot(r.path),
          set: (r: { path: string }, data: Record<string, unknown>) =>
            mock.rows.set(r.path, data),
          delete: (r: { path: string }) => mock.rows.delete(r.path),
        }),
    }),
  };
});
import { GET, PUT, DELETE } from "@/app/api/client/notes/route";
import { taraNotebookContext } from "./server";
import { noteContextSchema } from "./schema";
const id = "00000000-0000-4000-8000-000000000010";
const payload = {
  id,
  context: {
    key: "destination:bangkok",
    title: "Bangkok",
    href: "/destinations/thailand",
  },
  body: "A quieter hotel, close to the river.",
  shareWithTara: false,
  revision: 0,
};
function request(body: unknown, origin = "https://tlc.test") {
  return new Request("https://tlc.test/api/client/notes", {
    method: "PUT",
    headers: { origin, host: "tlc.test", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
const getNotes = () => GET(new Request("https://tlc.test/api/client/notes"));
const path = (uid = "alice") => `users/${uid}/travelNotes/${id}`;
beforeEach(() => {
  mock.rows.clear();
  mock.user = {
    uid: "alice",
    orgId: process.env.TLC_ORG_ID || "tlc-vacations",
    role: "customer",
    emailVerified: true,
    email: "alice@example.test",
  };
  mock.rateAllowed = true;
});
describe("private travel notebook", () => {
  it("requires verified customer identity and trusted origin for writes", async () => {
    expect((await PUT(request(payload, "https://evil.test"))).status).toBe(403);
    mock.user = null;
    expect((await getNotes()).status).toBe(401);
    const guest = await GET(new Request("https://tlc.test/api/client/notes?mode=device"));
    expect(guest.status).toBe(204);
    expect(await guest.text()).toBe("");
    expect(guest.headers.get("cache-control")).toContain("no-store");
    expect((await PUT(request(payload))).status).toBe(401);
    expect(mock.rows.size).toBe(0);
  });
  it("rejects owner injection, unsafe links and oversized notes", async () => {
    for (const body of [
      { ...payload, uid: "bob" },
      { ...payload, body: "a".repeat(4001) },
      { ...payload, context: { ...payload.context, href: "//evil.test" } },
    ])
      expect((await PUT(request(body))).status).toBe(400);
    expect(
      noteContextSchema.safeParse({ ...payload.context, href: "/\\evil.test" })
        .success,
    ).toBe(false);
  });
  it("scopes all writes and reads to the authenticated UID", async () => {
    await PUT(request(payload));
    expect(mock.rows.has(path())).toBe(true);
    mock.user!.uid = "bob";
    expect((await (await getNotes()).json()).notes).toEqual([]);
    await PUT(request({ ...payload, body: "Bob’s own ideas" }));
    expect(mock.rows.get(path())?.body).toBe(payload.body);
    expect(mock.rows.get(path("bob"))?.body).toBe("Bob’s own ideas");
  });
  it("prevents lost updates and returns the current owned copy for conflict resolution", async () => {
    await PUT(request(payload));
    const conflict = await PUT(request({ ...payload, body: "Stale device" }));
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).note.body).toBe(payload.body);
    expect(mock.rows.get(path())?.revision).toBe(1);
    await PUT(
      request({ ...payload, body: "Confirmed device copy", revision: 1 }),
    );
    expect(mock.rows.get(path())?.revision).toBe(2);
  });
  it("only exposes explicitly shared notes to Tara, and reads fresh consent each time", async () => {
    await PUT(request(payload));
    expect(await taraNotebookContext()).toEqual([]);
    await PUT(request({ ...payload, revision: 1, shareWithTara: true }));
    expect(await taraNotebookContext()).toEqual([
      { context: payload.context, body: payload.body },
    ]);
    await PUT(request({ ...payload, revision: 2, shareWithTara: false }));
    expect(await taraNotebookContext()).toEqual([]);
    mock.user!.uid = "bob";
    expect(await taraNotebookContext()).toEqual([]);
  });
  it("preserves authored spaces and line breaks during autosave", async () => {
    const body = "A quieter room, \nwith a balcony. ";
    const saved = await PUT(request({ ...payload, body, shareWithTara: true }));
    expect((await saved.json()).note.body).toBe(body);
    expect((await (await getNotes()).json()).notes[0].body).toBe(body);
    expect((await taraNotebookContext())[0].body).toBe(body.trim());
  });
  it("clears shared text immediately so an empty note is never sent to Tara", async () => {
    await PUT(request({ ...payload, shareWithTara: true }));
    expect((await taraNotebookContext()).length).toBe(1);
    await PUT(
      request({ ...payload, revision: 1, body: "", shareWithTara: true }),
    );
    expect(await taraNotebookContext()).toEqual([]);
    expect(mock.rows.get(path())?.body).toBe("");
  });
  it("deletes with revision protection and does not expose cross-organisation data", async () => {
    await PUT(request(payload));
    expect((await DELETE(request({ id, revision: 0 }))).status).toBe(409);
    expect((await DELETE(request({ id, revision: 1 }))).status).toBe(200);
    expect(mock.rows.has(path())).toBe(false);
    mock.rows.set(path(), {
      ...payload,
      updatedAt: new Date().toISOString(),
      orgId: "other",
    });
    expect((await (await getNotes()).json()).notes).toEqual([]);
    expect((await PUT(request(payload))).status).toBe(403);
  });
  it("enforces note limits and rate limits", async () => {
    mock.rows.set("users/alice/travelNotebook/state", { count: 100 });
    expect((await PUT(request(payload))).status).toBe(422);
    mock.rateAllowed = false;
    expect((await PUT(request(payload))).status).toBe(429);
  });
  it("marks reads private and uncached", async () => {
    const response = await getNotes();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
