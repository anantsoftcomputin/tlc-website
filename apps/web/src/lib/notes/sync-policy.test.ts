import { describe, expect, it } from "vitest";
import { needsTaraSync, type SyncNote } from "./sync-policy";
const note: SyncNote = {
  id: "00000000-0000-4000-8000-000000000010",
  context: { key: "general", title: "My ideas", href: "/saved" },
  body: "A quiet room",
  shareWithTara: false,
  serverShared: false,
  pending: true,
  revision: 0,
  updatedAt: "2026-12-06T12:00:00.000Z",
};
describe("notebook sync keeps Tara available", () => {
  it.each([
    { label: "new private note", change: {}, wait: false },
    {
      label: "edit to a previously private note",
      change: { revision: 2 },
      wait: false,
    },
    { label: "newly shared idea", change: { shareWithTara: true }, wait: true },
    {
      label: "withdrawn sharing",
      change: { revision: 2, serverShared: true },
      wait: true,
    },
    {
      label: "cleared shared note",
      change: { revision: 2, serverShared: true, body: "" },
      wait: true,
    },
    {
      label: "already synced shared note",
      change: { shareWithTara: true, pending: false },
      wait: false,
    },
  ])("$label", ({ change, wait }) => {
    expect(needsTaraSync({ ...note, ...change })).toBe(wait);
  });
});
