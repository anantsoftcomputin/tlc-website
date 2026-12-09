import { experienceRecordSchema, experienceProductSchema } from "./experience.js";
import type { ZodType } from "zod";
import { voiceSessionSchema } from "./assistant-experience.js";
import { bookingSchema, quoteSchema } from "./commerce.js";
import {
  conversationMessageSchema,
  conversationSchema,
} from "./conversation.js";
import {
  customerEventSchema,
  customerSchema,
  travelHistorySchema,
} from "./customer.js";
import {
  accountingSyncSchema,
  cancellationRequestSchema,
  financeDocumentSchema,
  financeJournalSchema,
  financePeriodSchema,
  ledgerEntrySchema,
  paymentSchema,
  supplierSchema,
  supplierSettlementSchema,
} from "./finance.js";
import { leadActivitySchema, leadSchema } from "./lead.js";
import { campaignSchema, offerSchema, propensitySchema } from "./marketing.js";
import {
  alertSchema,
  auditLogSchema,
  crmTaskSchema,
  dailyAnalyticsSchema,
  importJobSchema,
  modelRecordSchema,
  personaSchema,
  staffAnalyticsSchema,
  usageRecordSchema,
} from "./operations.js";
import { organizationSchema } from "./organization.js";
import {
  householdTravelProfileSchema,
  preferenceSignalSchema,
} from "./travel-intelligence.js";
import { userSchema } from "./user.js";

export type SchemaCatalogEntry = {
  collection: string;
  description: string;
  orgScoped: boolean;
  serverWritesOnly?: boolean;
  schema: ZodType;
};

export const schemaCatalog: readonly SchemaCatalogEntry[] = [
  { collection: "orgs/{orgId}/travelExperiences/{id}", description: "Staff-curated experience, restrictions, source evidence and licensed media reference.", orgScoped: true, serverWritesOnly: true, schema: experienceRecordSchema },
  { collection: "orgs/{orgId}/travelExperiences/{id}/experienceProducts/{productId}", description: "Manual supplier variant with private references and booking conditions.", orgScoped: true, serverWritesOnly: true, schema: experienceProductSchema },
  {
    collection: "orgs/{orgId}",
    description:
      "Organization identity, branding, thresholds and automation guardrails.",
    orgScoped: false,
    schema: organizationSchema,
  },
  {
    collection: "users/{uid}",
    description: "Staff identity, role, organization and commercial targets.",
    orgScoped: true,
    schema: userSchema,
  },
  {
    collection: "customers/{customerId}",
    description: "Customer 360 profile, consent, segments, vector and CLV.",
    orgScoped: true,
    schema: customerSchema,
  },
  {
    collection: "customers/{customerId}/travelHistory/{tripId}",
    description: "Normalized historical and booked travel records.",
    orgScoped: true,
    schema: travelHistorySchema,
  },
  {
    collection: "customers/{customerId}/events/{eventId}",
    description: "Append-only customer behaviour and model training events.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: customerEventSchema,
  },
  {
    collection: "households/{householdId}",
    description: "Permissioned shared and per-traveller household preferences.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: householdTravelProfileSchema,
  },
  {
    collection: "preferenceSignals/{signalId}",
    description:
      "Immutable preference evidence with provenance and model-training permission.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: preferenceSignalSchema,
  },
  {
    collection: "leads/{leadId}",
    description:
      "Assigned sales opportunity, requirement, SLA and AI suggestions.",
    orgScoped: true,
    schema: leadSchema,
  },
  {
    collection: "leads/{leadId}/activities/{activityId}",
    description: "Append-only lead timeline.",
    orgScoped: true,
    schema: leadActivitySchema,
  },
  {
    collection: "tasks/{taskId}",
    description: "Assigned CRM follow-up and operational task.",
    orgScoped: true,
    schema: crmTaskSchema,
  },
  {
    collection: "conversations/{conversationId}",
    description: "Channel conversation, handover state and summary.",
    orgScoped: true,
    schema: conversationSchema,
  },
  {
    collection: "conversations/{conversationId}/messages/{messageId}",
    description: "Messages, delivery, sentiment and grounded tool calls.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: conversationMessageSchema,
  },
  {
    collection: "voiceSessions/{voiceSessionId}",
    description:
      "Consent-aware voice session state, transcript links and latency evidence.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: voiceSessionSchema,
  },
  {
    collection: "quotes/{quoteId}",
    description:
      "Versioned itinerary cart with server-recomputed totals and approvals.",
    orgScoped: true,
    schema: quoteSchema,
  },
  {
    collection: "bookings/{bookingId}",
    description:
      "Approved booking, travellers, supplier references and profitability.",
    orgScoped: true,
    schema: bookingSchema,
  },
  {
    collection: "payments/{paymentId}",
    description: "Payment and refund lifecycle.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: paymentSchema,
  },
  {
    collection: "ledger/{entryId}",
    description: "Receivable, payable, commission and incentive ledger.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: ledgerEntrySchema,
  },
  {
    collection: "financeJournals/{journalId}",
    description: "Append-only balanced finance journal.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: financeJournalSchema,
  },
  {
    collection: "supplierSettlements/{settlementId}",
    description: "Approved supplier payment and payable allocations.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: supplierSettlementSchema,
  },
  {
    collection: "cancellationRequests/{cancellationId}",
    description:
      "Approved item-level cancellation and customer refund lifecycle.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: cancellationRequestSchema,
  },
  {
    collection: "financeDocuments/{documentId}",
    description: "Immutable GST invoice, receipt, or credit note.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: financeDocumentSchema,
  },
  {
    collection: "accountingSyncs/{syncId}",
    description: "Idempotent external accounting synchronization attempt.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: accountingSyncSchema,
  },
  {
    collection: "financePeriods/{periodId}",
    description: "Reconciled finance reporting period and close status.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: financePeriodSchema,
  },
  {
    collection: "suppliers/{supplierId}",
    description: "Supplier directory and adapter selection.",
    orgScoped: true,
    schema: supplierSchema,
  },
  {
    collection: "offers/{offerId}",
    description: "Grounded inventory offer and targeting content.",
    orgScoped: true,
    schema: offerSchema,
  },
  {
    collection: "campaigns/{campaignId}",
    description: "Approved audience, channel, schedule and outcome metrics.",
    orgScoped: true,
    schema: campaignSchema,
  },
  {
    collection: "propensity/{customerId_offerId}",
    description: "Explainable customer-to-offer score.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: propensitySchema,
  },
  {
    collection: "alerts/{alertId}",
    description: "Deduplicated supervisor red flag and evidence.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: alertSchema,
  },
  {
    collection: "analyticsDaily/{orgId_date}",
    description: "Pre-aggregated organization KPIs.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: dailyAnalyticsSchema,
  },
  {
    collection: "analyticsStaff/{uid_month}",
    description: "Pre-aggregated staff performance KPIs.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: staffAnalyticsSchema,
  },
  {
    collection: "personas/{personaId}",
    description: "Editable AI assistant persona and escalation policy.",
    orgScoped: true,
    schema: personaSchema,
  },
  {
    collection: "auditLogs/{logId}",
    description: "Immutable before/after record for sensitive writes.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: auditLogSchema,
  },
  {
    collection: "imports/{importId}",
    description:
      "Customer import mapping, validation, deduplication and results.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: importJobSchema,
  },
  {
    collection: "models/{version}",
    description: "TLC-owned model version, metrics and weight location.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: modelRecordSchema,
  },
  {
    collection: "usage/{month_provider}",
    description: "Provider calls, reliability, latency and cost tracking.",
    orgScoped: true,
    serverWritesOnly: true,
    schema: usageRecordSchema,
  },
];
