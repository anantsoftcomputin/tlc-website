import { describe, expect, it } from "vitest";
import { supervisorAlertKey } from "./supervisor-alert-key.js";
describe("lead reminder alerts", () => {
  it("does not let a resolved follow-up suppress a later reminder", () => {
    const first = supervisorAlertKey(
      "FOLLOWUP_MISSED",
      "lead-1",
      "2027-01-01T10:00:00Z",
    );
    const second = supervisorAlertKey(
      "FOLLOWUP_MISSED",
      "lead-1",
      "2027-01-02T10:00:00Z",
    );
    expect(first.id).not.toBe(second.id);
    expect(first.dedupeKey).not.toBe(second.dedupeKey);
    expect(
      supervisorAlertKey("FOLLOWUP_MISSED", "lead-1", "2027-01-01T10:00:00Z"),
    ).toEqual(first);
  });
  it("preserves existing identities for unrelated supervisor findings", () => {
    expect(
      supervisorAlertKey(
        "FIRST_RESPONSE_MISSED",
        "lead-1",
        "2027-01-01T10:00:00Z",
      ),
    ).toEqual({
      id: "first_response_missed-lead-1",
      dedupeKey: "FIRST_RESPONSE_MISSED:lead-1",
    });
  });
});
