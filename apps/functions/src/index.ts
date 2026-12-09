export { normalizeCustomerWhatsAppPhones } from "./whatsapp-contacts.js";
export { draftPersonalTravelCampaigns, refreshPersonalRecommendations } from "./pattern-campaigns.js";
export { completeBooking, refreshProfileFromTravelHistory, updateCompletedTripRefunds } from "./trip-completion.js";
export {
  notifyClientEnquiryReceived,
  notifyClientPaymentReceived,
  notifyClientBookingConfirmed,
  notifyClientFinanceDocument,
} from "./lifecycle-notifications.js";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { HttpsError, onRequest } from "firebase-functions/v2/https";
import { onCall } from "./secure-call.js";
import { setGlobalOptions } from "firebase-functions/v2/options";
import { buildBootstrapDocuments, initialOrgId } from "./bootstrap.js";
export { fulfilSupplierItem } from "./supplier-fulfilment.js";
export {
  listTboCities,
  refreshTboCatalogue,
  syncTboCatalogue,
} from "./tbo-catalogue.js";
export {
  backfillCustomerSearch,
  indexCustomerSearch,
} from "./customer-search-index.js";
export {
  commitCustomerImport,
  previewCustomerImport,
} from "./customer-import.js";
export {
  addLeadActivity,
  createLeadFromInquiry,
  updateLead,
} from "./lead-workflow.js";
export {
  captureInboundLead,
  updateLeadAssignmentSettings,
} from "./lead-automation.js";
export {
  buildFeatureStore,
  refreshAiCore,
  runAiSupervisor,
  updateAlertStatus,
} from "./ai-jobs.js";
export {
  activateMarketingOffer,
  approveMarketingCampaign,
  approveMarketingOffer,
  deliverScheduledCampaigns,
  expireMarketingOffers,
  pauseMarketingOffer,
  recordMarketingEvent,
  requestCampaignApproval,
  saveMarketingCampaign,
  saveMarketingOffer,
  scoreActiveOffersNightly,
  scoreMarketingOffer,
  sendMarketingCampaign,
} from "./marketing-workflow.js";
export {
  activateMarketingModel,
  trainMarketingModel,
  trainMarketingModelsWeekly,
} from "./marketing-model-lifecycle.js";
export {
  aggregateManagementAnalytics,
  refreshManagementAnalytics,
} from "./management-analytics.js";
export {
  inventoryProviderStatus,
  priceCheckInventory,
  searchFlightInventory,
  searchHotelInventory,
  updateInventoryProviders,
} from "./inventory.js";
export {
  approveQuote,
  createQuote,
  reviseQuote,
  sendQuote,
} from "./quote-workflow.js";
export {
  expireQuotes,
  getSharedQuote,
  respondToQuote,
} from "./quote-sharing.js";
export {
  approveBooking,
  createBooking,
  updateBookingDocument,
  updateBookingItem,
} from "./booking-workflow.js";
export {
  createPaymentLink,
  reconcilePayment,
  recordPayment,
} from "./payment-workflow.js";
export { razorpayWebhook, sendPaymentReminders } from "./payment-automation.js";
export {
  createSupplierSettlement,
  initializeBookingFinance,
} from "./finance-workflow.js";
export {
  approveSupplierSettlement,
  paySupplierSettlement,
  rejectSupplierSettlement,
} from "./supplier-settlement-actions.js";
export {
  approveCancellationRequest,
  createCancellationRequest,
  rejectCancellationRequest,
} from "./cancellation-workflow.js";
export {
  executeCancellationRefund,
  reconcileRefund,
} from "./refund-workflow.js";
export {
  issueFinanceDocument,
  issuePaymentReceipt,
  updateTaxProfile,
} from "./finance-document-workflow.js";
export { syncAccountingDocument } from "./accounting-workflow.js";
export {
  closeFinancePeriod,
  reopenFinancePeriod,
} from "./finance-period-workflow.js";
export {
  deliverWhatsAppConversationMessage,
  whatsappConversationWebhook,
  emailConversationWebhook,
  notifyClientQuoteReady,
  deliverConversationOutbox,
  answerConversationMessage,
  recoverCommunicationJobs,
} from "./conversation-workflow.js";

// Cloud Run reserves CPU quota for every function's maximum instances. With about ninety
// functions, a cap of 20 each exhausted the regional quota and blocked deploys.
setGlobalOptions({ region: "asia-south1", maxInstances: 5 });

const app = getApps()[0] ?? initializeApp();
const database = getFirestore(app);

export const health = onRequest((_, response) => {
  response
    .status(200)
    .json({ service: "tlc-travel-os", status: "ok", region: "asia-south1" });
});

export const bootstrapOrganization = onCall(async (request) => {
  if (!request.auth)
    throw new HttpsError("unauthenticated", "Authentication is required.");
  if (!request.auth.token.email)
    throw new HttpsError(
      "failed-precondition",
      "The account requires an email address.",
    );
  if (!["super_admin", "owner"].includes(String(request.auth.token.role))) {
    throw new HttpsError(
      "permission-denied",
      "Only the platform administrator can bootstrap an organization.",
    );
  }

  const now = new Date().toISOString();
  const documents = buildBootstrapDocuments({
    actorUid: request.auth.uid,
    email: String(request.auth.token.email),
    displayName: String(request.auth.token.name || "TLC Owner"),
    now,
  });

  await database.runTransaction(async (transaction) => {
    const orgRef = database.collection("orgs").doc(initialOrgId);
    const userRef = database.collection("users").doc(request.auth!.uid);
    const existing = await transaction.get(orgRef);
    if (existing.exists && existing.data()?.ownerUid !== request.auth!.uid) {
      throw new HttpsError(
        "already-exists",
        "The TLC organization has already been bootstrapped.",
      );
    }
    transaction.set(
      orgRef,
      {
        ...documents.organization,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    transaction.set(
      userRef,
      {
        ...documents.user,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    transaction.set(database.collection("auditLogs").doc(), {
      orgId: initialOrgId,
      actorUid: request.auth!.uid,
      action: "organization.bootstrap",
      collection: "orgs",
      docId: initialOrgId,
      before: null,
      after: { name: documents.organization.name, ownerUid: request.auth!.uid },
      ts: FieldValue.serverTimestamp(),
    });
  });

  await getAuth(app).setCustomUserClaims(request.auth.uid, {
    ...request.auth.token,
    role: "owner",
    orgId: initialOrgId,
  });

  return { orgId: initialOrgId, role: "owner", refreshTokenRequired: true };
});
export {manageExperienceResearch,runExperienceResearch} from "./experience-research.js";
export {manageExperienceSessions} from "./experience-commerce.js";
export { bookingUtilityChanged,enquiryUtilityCreated,refundUtilityProcessed } from "./booking-utility.js";
