import { expect, it } from "vitest";
import {
  bookingUtilityKind,
  utilityEvent,
  permittedRecipient,
} from "./booking-utility.js";

it("classifies all booking utility milestones from their owning records", () => {
  const booking = {
    customerId: "traveller",
    bookingNumber: "TLC-001",
    items: [{ itemStatus: "pending" }],
    status: "pendingApproval",
  };
  expect(
    bookingUtilityKind("inquiries", {
      leadId: "lead",
      customerId: "traveller",
    }),
  ).toBe("enquiry-received");
  expect(bookingUtilityKind("bookings", booking)).toBe("booking-requested");
  const pending = {
    ...booking,
    status: "processing",
    approvedAt: "2026-12-09",
  };
  expect(utilityEvent("bookings", pending, booking)).toBe("supplier-pending");
  expect(
    bookingUtilityKind("bookings", {
      ...pending,
      status: "confirmed",
      paymentStatus: "paid",
    }),
  ).toBeNull();
  const confirmed = {
    ...pending,
    status: "confirmed",
    items: [{ itemStatus: "confirmed", description: "Hotel" }],
  };
  expect(utilityEvent("bookings", confirmed, pending)).toBe(
    "booking-confirmed",
  );
  expect(
    utilityEvent(
      "bookings",
      {
        ...confirmed,
        items: [{ itemStatus: "confirmed", description: "Revised hotel" }],
      },
      confirmed,
    ),
  ).toBe("booking-changed");
  expect(utilityEvent("bookings", confirmed, confirmed)).toBeNull();
  expect(
    utilityEvent("bookings", { ...confirmed, status: "cancelled" }, confirmed),
  ).toBe("booking-cancelled");
  const refund = {
    bookingId: "booking",
    type: "refund",
    status: "refunded",
    paidAt: "2026-12-09",
  };
  expect(bookingUtilityKind("payments", refund)).toBe("refund-processed");
  expect(
    bookingUtilityKind("payments", { ...refund, status: "pending" }),
  ).toBeNull();
});

it("requires the current organization, phone and verified traveller grant", () => {
  const address = "919876543210",
    customer = {
      orgId: "org",
      verifiedClientUid: "a",
      phones: ["+91 9876543210"],
      bookingWhatsApp: { uid: "a", enabled: true, address },
    };
  expect(permittedRecipient(customer, "org", address)).toBe(true);
  expect(permittedRecipient(customer, "other", address)).toBe(false);
  expect(
    permittedRecipient({ ...customer, verifiedClientUid: "b" }, "org", address),
  ).toBe(false);
  expect(permittedRecipient({ ...customer, phones: [] }, "org", address)).toBe(
    false,
  );
  expect(
    permittedRecipient(
      { ...customer, bookingWhatsApp: undefined, consent: { whatsapp: true } },
      "org",
      address,
    ),
  ).toBe(false);
});
