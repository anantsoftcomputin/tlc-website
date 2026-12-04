import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  create: vi.fn(),
  resolveJourney: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: mocks.user }));
vi.mock("@/lib/ai/planning-neural", () => ({
  planningExposureIds: vi.fn(async () => []),
}));
vi.mock("@/lib/firebase/admin", () => ({ isFirebaseAdminConfigured: true }));
vi.mock("@/lib/security/public-request", () => ({
  checkPublicRequest: vi.fn(async () => null),
  consumePublicRateLimit: vi.fn(async () => ({ allowed: true })),
}));
vi.mock("@/repositories/firebase/firestore-inquiry-repository", () => ({
  FirestoreInquiryRepository: class {
    create = mocks.create;
  },
}));
vi.mock("@/repositories/firebase/vacation-repository", () => ({
  resolveVacationShortlist: vi.fn(),
}));
vi.mock("@/repositories/firebase/journey-repository", () => ({
  resolveJourney: mocks.resolveJourney,
}));
vi.mock(
  "@/lib/validation/inquiry",
  async () => await import("../../../lib/validation/inquiry"),
);
import { POST } from "./route";

const contact = { fullName: "Test Traveller", phone: "+91 98765 43210" };
const selection = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  planId: "22222222-2222-4222-8222-222222222222",
  revision: 1,
};
function request(path: string, data: unknown) {
  return new Request(`https://tlcholidays.in${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

describe("itinerary quote authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.mockResolvedValue(null);
    mocks.create.mockResolvedValue({ id: "inquiry-1" });
  });
  it("requires login on the quote endpoint", async () => {
    const response = await POST(request("/api/concierge/plan/quote", contact));
    expect(response.status).toBe(401);
    expect((await response.json()).code).toBe("login-required");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("cannot bypass login by submitting a journey to the general endpoint", async () => {
    const response = await POST(
      request("/api/inquiries", { ...contact, journeySelection: selection }),
    );
    expect(response.status).toBe(401);
    expect(mocks.resolveJourney).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("keeps ordinary contact enquiries available without login", async () => {
    const response = await POST(request("/api/inquiries", contact));
    expect(response.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledOnce();
  });
  it("allows an authenticated user through to existing quote validation", async () => {
    mocks.user.mockResolvedValue({ uid: "traveller", role: "customer" });
    const response = await POST(
      request("/api/concierge/plan/quote", {
        ...contact,
        journeySelection: selection,
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/agree to a response/);
  });
});
