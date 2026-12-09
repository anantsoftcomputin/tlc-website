import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

it("keeps push signing keys and device subscriptions server-only for every role", async () => {
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "orgPushKeys", "tlc-vacations"), { publicKey: "fixture-public", privateKey: "fixture-private" });
    await setDoc(doc(context.firestore(), "pushSubscriptions", "fixture-device"), { orgId: "tlc-vacations", uid: "owner", subscription: { endpoint: "fixture-only" } });
  });
  for (const role of ["owner", "sales", "customer"]) {
    const db = environment.authenticatedContext(role, { role, orgId: "tlc-vacations" }).firestore();
    await assertFails(getDoc(doc(db, "orgPushKeys", "tlc-vacations")));
    await assertFails(getDoc(doc(db, "pushSubscriptions", "fixture-device")));
    await assertFails(updateDoc(doc(db, "pushSubscriptions", "fixture-device"), { uid: role }));
  }
});

let environment: RulesTestEnvironment;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: "demo-tlc-rules",
    firestore: {
      host: process.env.FIRESTORE_EMULATOR_HOST?.split(":")[0] || "127.0.0.1",
      port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(":")[1] || 8080),
      rules: readFileSync(
        new URL("../../../firebase/firestore.rules", import.meta.url),
        "utf8",
      ),
    },
  });
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "destinations", "published"), {
      orgId: "tlc-vacations",
      status: "published",
      name: "Published",
    });
    await setDoc(doc(context.firestore(), "destinations", "draft"), {
      orgId: "tlc-vacations",
      status: "draft",
      name: "Draft",
    });
    await setDoc(doc(context.firestore(), "hotels", "published"), {
      orgId: "tlc-vacations",
      status: "published",
      name: "Published hotel",
    });
    await setDoc(doc(context.firestore(), "hotels", "draft"), {
      orgId: "tlc-vacations",
      status: "draft",
      name: "Draft hotel",
    });
    await setDoc(doc(context.firestore(), "inquiries", "one"), {
      orgId: "tlc-vacations",
      status: "new",
      assignedUid: "sales",
      customer: { fullName: "Test" },
    });
    await setDoc(doc(context.firestore(), "leads", "other-salesperson"), {
      orgId: "tlc-vacations",
      status: "new",
      assignedUid: "other",
    });
    await setDoc(doc(context.firestore(), "leads", "assigned-sales"), {
      orgId: "tlc-vacations",
      status: "new",
      assignedUid: "sales",
    });
    await setDoc(doc(context.firestore(), "leads", "other-org"), {
      orgId: "another-org",
      status: "new",
      assignedUid: "sales",
    });
    await setDoc(doc(context.firestore(), "auditLogs", "one"), {
      orgId: "tlc-vacations",
      actorId: "system",
      action: "seed",
    });
    await setDoc(doc(context.firestore(), "propensity", "one"), {
      orgId: "tlc-vacations",
      customerId: "customer-1",
      score: 80,
    });
    await setDoc(doc(context.firestore(), "offers", "offer-one"), {
      orgId: "tlc-vacations",
      title: "Offer",
      status: "active",
    });
    await setDoc(doc(context.firestore(), "campaigns", "campaign-one"), {
      orgId: "tlc-vacations",
      name: "Campaign",
      approvalStatus: "approved",
    });
    await setDoc(
      doc(context.firestore(), "campaignDeliveries", "delivery-one"),
      {
        orgId: "tlc-vacations",
        campaignId: "campaign-one",
        status: "sent",
      },
    );
    await setDoc(doc(context.firestore(), "models", "model-one"), {
      orgId: "tlc-vacations",
      status: "rejected",
    });
    await setDoc(doc(context.firestore(), "households", "household-one"), {
      orgId: "tlc-vacations",
      primaryCustomerId: "customer-one",
    });
    await setDoc(doc(context.firestore(), "customers", "customer-one"), {
      orgId: "tlc-vacations",
      ownerUid: "sales-profile",
    });
    await setDoc(doc(context.firestore(), "preferenceSignals", "signal-one"), {
      orgId: "tlc-vacations",
      customerId: "customer-one",
      modelTrainingAllowed: true,
    });
    await setDoc(doc(context.firestore(), "conversations", "assigned-thread"), {
      orgId: "tlc-vacations",
      assignedUid: "sales",
      status: "human",
    });
    await setDoc(doc(context.firestore(), "conversations", "other-thread"), {
      orgId: "tlc-vacations",
      assignedUid: "other",
      status: "human",
    });
    await setDoc(doc(context.firestore(), "personas", "tara"), {
      orgId: "tlc-vacations",
      active: true,
    });
    await setDoc(
      doc(context.firestore(), "personas", "tara", "versions", "1"),
      { orgId: "tlc-vacations", version: 1 },
    );
    await setDoc(doc(context.firestore(), "imports", "one"), {
      orgId: "tlc-vacations",
      status: "review",
    });
    await setDoc(doc(context.firestore(), "inventoryOffers", "one"), {
      orgId: "tlc-vacations",
      kind: "flight",
      offerId: "provider-offer",
    });
    await setDoc(doc(context.firestore(), "quotes", "assigned-quote"), {
      orgId: "tlc-vacations",
      leadId: "assigned-sales",
      status: "draft",
    });
    await setDoc(doc(context.firestore(), "quotes", "other-quote"), {
      orgId: "tlc-vacations",
      leadId: "other-salesperson",
      status: "draft",
    });
    await setDoc(doc(context.firestore(), "bookings", "booking-one"), {
      orgId: "tlc-vacations",
      leadId: "assigned-sales",
      status: "processing",
    });
    await setDoc(doc(context.firestore(), "payments", "payment-one"), {
      orgId: "tlc-vacations",
      bookingId: "booking-one",
      status: "captured",
    });
    await setDoc(doc(context.firestore(), "ledger", "ledger-one"), {
      orgId: "tlc-vacations",
      bookingId: "booking-one",
      type: "receivable",
    });
    await setDoc(doc(context.firestore(), "financeJournals", "journal-one"), {
      orgId: "tlc-vacations",
      sourceType: "booking",
      status: "posted",
    });
    await setDoc(
      doc(context.firestore(), "supplierSettlements", "settlement-one"),
      {
        orgId: "tlc-vacations",
        bookingId: "booking-one",
        status: "pendingApproval",
      },
    );
    for (const collection of [
      "cancellationRequests",
      "financeDocuments",
      "accountingSyncs",
      "financePeriods",
    ])
      await setDoc(doc(context.firestore(), collection, "finance-one"), {
        orgId: "tlc-vacations",
        status: "pendingApproval",
      });
  });
});

afterAll(async () => environment.cleanup());

describe("public and content rules", () => {
  it("publishes only approved destination records", async () => {
    const database = environment.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(database, "destinations", "published")));
    await assertFails(getDoc(doc(database, "destinations", "draft")));
  });

  it("allows editors to review content while keeping audited writes server-owned", async () => {
    const database = environment
      .authenticatedContext("editor", {
        role: "content_editor",
        orgId: "tlc-vacations",
      })
      .firestore();
    await assertFails(
      setDoc(doc(database, "destinations", "new"), {
        orgId: "tlc-vacations",
        status: "draft",
        name: "New",
      }),
    );
    await assertSucceeds(getDoc(doc(database, "destinations", "draft")));
    await assertFails(getDoc(doc(database, "inquiries", "one")));
  });

  it("publishes hotels while protecting drafts", async () => {
    const database = environment.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(database, "hotels", "published")));
    await assertFails(getDoc(doc(database, "hotels", "draft")));
  });
});

describe("CRM and audit rules", () => {
  it("rejects browser-created public inquiries", async () => {
    const database = environment.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(database, "inquiries", "public"), { status: "new" }),
    );
  });

  it("allows assigned reads but rejects browser lead creation", async () => {
    const database = environment
      .authenticatedContext("sales", { role: "sales", orgId: "tlc-vacations" })
      .firestore();
    await assertSucceeds(getDoc(doc(database, "inquiries", "one")));
    await assertFails(
      setDoc(doc(database, "leads", "new"), {
        orgId: "tlc-vacations",
        status: "new",
        assignedUid: "sales",
      }),
    );
    await assertFails(getDoc(doc(database, "leads", "other-salesperson")));
    await assertFails(getDoc(doc(database, "leads", "other-org")));
  });

  it("keeps lead activity commands server-owned", async () => {
    const database = environment
      .authenticatedContext("sales", { role: "sales", orgId: "tlc-vacations" })
      .firestore();
    const activity = doc(
      database,
      "leads",
      "assigned-sales",
      "activities",
      "call-one",
    );
    await assertFails(
      setDoc(activity, {
        orgId: "tlc-vacations",
        leadId: "assigned-sales",
        type: "call",
        body: "Called customer",
      }),
    );
    await assertFails(updateDoc(activity, { body: "Rewritten history" }));
  });

  it("keeps audit logs immutable to browser clients", async () => {
    const database = environment
      .authenticatedContext("admin", { role: "owner", orgId: "tlc-vacations" })
      .firestore();
    await assertSucceeds(getDoc(doc(database, "auditLogs", "one")));
    await assertFails(
      setDoc(doc(database, "auditLogs", "browser"), { action: "forged" }),
    );
  });

  it("keeps AI scores server-owned", async () => {
    const database = environment
      .authenticatedContext("admin", { role: "owner", orgId: "tlc-vacations" })
      .firestore();
    await assertSucceeds(getDoc(doc(database, "propensity", "one")));
    await assertFails(
      setDoc(doc(database, "propensity", "forged"), {
        orgId: "tlc-vacations",
        score: 100,
      }),
    );
  });

  it("protects family profiles and preference evidence from public and marketing access", async () => {
    const publicDatabase = environment.unauthenticatedContext().firestore();
    const marketingDatabase = environment
      .authenticatedContext("marketer-profile", {
        role: "marketing",
        orgId: "tlc-vacations",
      })
      .firestore();
    const salesDatabase = environment
      .authenticatedContext("sales-profile", {
        role: "sales",
        orgId: "tlc-vacations",
      })
      .firestore();
    await assertFails(
      getDoc(doc(publicDatabase, "households", "household-one")),
    );
    await assertFails(
      getDoc(doc(marketingDatabase, "households", "household-one")),
    );
    await assertSucceeds(
      getDoc(doc(salesDatabase, "households", "household-one")),
    );
    await assertSucceeds(
      getDoc(doc(salesDatabase, "preferenceSignals", "signal-one")),
    );
    await assertFails(
      setDoc(doc(salesDatabase, "preferenceSignals", "forged"), {
        orgId: "tlc-vacations",
      }),
    );
  });

  it("scopes conversation reads and keeps messages and persona versions server-owned", async () => {
    const sales = environment
      .authenticatedContext("sales", { role: "sales", orgId: "tlc-vacations" })
      .firestore();
    const owner = environment
      .authenticatedContext("owner-conversation", {
        role: "owner",
        orgId: "tlc-vacations",
      })
      .firestore();
    await assertSucceeds(
      getDoc(doc(sales, "conversations", "assigned-thread")),
    );
    await assertFails(getDoc(doc(sales, "conversations", "other-thread")));
    await assertFails(
      updateDoc(doc(sales, "conversations", "assigned-thread"), {
        status: "closed",
      }),
    );
    await assertSucceeds(getDoc(doc(sales, "personas", "tara")));
    await assertFails(getDoc(doc(sales, "personas", "tara", "versions", "1")));
    await assertSucceeds(
      getDoc(doc(owner, "personas", "tara", "versions", "1")),
    );
    await assertFails(
      updateDoc(doc(owner, "personas", "tara"), { active: false }),
    );
  });

  it("lets marketing inspect its own intelligence but never forge workflow state", async () => {
    const database = environment
      .authenticatedContext("marketer", {
        role: "marketing",
        orgId: "tlc-vacations",
      })
      .firestore();
    for (const [collection, id] of [
      ["offers", "offer-one"],
      ["campaigns", "campaign-one"],
      ["campaignDeliveries", "delivery-one"],
      ["models", "model-one"],
    ]) {
      await assertSucceeds(getDoc(doc(database, collection, id)));
      await assertFails(
        updateDoc(doc(database, collection, id), { status: "forged" }),
      );
    }
  });

  it("keeps temporary supplier inventory server-only", async () => {
    const database = environment
      .authenticatedContext("admin", { role: "owner", orgId: "tlc-vacations" })
      .firestore();
    await assertFails(getDoc(doc(database, "inventoryOffers", "one")));
    await assertFails(getDoc(doc(database, "vacationSearches", "one")));
    for (const collection of ["journeyPlans", "journeyShares"]) {
      await assertFails(getDoc(doc(database, collection, "one")));
      await assertFails(
        setDoc(doc(database, collection, "forged"), { orgId: "tlc-vacations" }),
      );
      await assertFails(
        getDoc(
          doc(
            environment.unauthenticatedContext().firestore(),
            collection,
            "one",
          ),
        ),
      );
    }
    await assertFails(
      setDoc(doc(database, "vacationSearches", "forged"), {
        orgId: "tlc-vacations",
      }),
    );
    await assertFails(
      getDoc(
        doc(
          environment.unauthenticatedContext().firestore(),
          "vacationSearches",
          "one",
        ),
      ),
    );
    await assertFails(
      setDoc(doc(database, "inventoryOffers", "forged"), {
        orgId: "tlc-vacations",
        kind: "flight",
      }),
    );
  });

  it("scopes quote reads to assigned leads and keeps quote writes server-owned", async () => {
    const database = environment
      .authenticatedContext("sales", { role: "sales", orgId: "tlc-vacations" })
      .firestore();
    await assertSucceeds(getDoc(doc(database, "quotes", "assigned-quote")));
    await assertFails(getDoc(doc(database, "quotes", "other-quote")));
    await assertFails(
      setDoc(doc(database, "quotes", "forged"), {
        orgId: "tlc-vacations",
        leadId: "assigned-sales",
        status: "sent",
      }),
    );
    await assertFails(
      updateDoc(doc(database, "quotes", "assigned-quote"), {
        status: "accepted",
      }),
    );
  });

  it("does not expose quote documents directly to public itinerary visitors", async () => {
    const database = environment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(database, "quotes", "assigned-quote")));
  });

  it("keeps booking and finance mutations server-owned", async () => {
    const manager = environment
      .authenticatedContext("manager", {
        role: "manager",
        orgId: "tlc-vacations",
      })
      .firestore();
    const accounts = environment
      .authenticatedContext("accounts", {
        role: "accounts",
        orgId: "tlc-vacations",
      })
      .firestore();
    await assertSucceeds(getDoc(doc(manager, "bookings", "booking-one")));
    await assertSucceeds(getDoc(doc(accounts, "payments", "payment-one")));
    await assertSucceeds(getDoc(doc(accounts, "ledger", "ledger-one")));
    await assertSucceeds(
      getDoc(doc(accounts, "financeJournals", "journal-one")),
    );
    await assertSucceeds(
      getDoc(doc(manager, "supplierSettlements", "settlement-one")),
    );
    for (const collection of [
      "cancellationRequests",
      "financeDocuments",
      "accountingSyncs",
      "financePeriods",
    ]) {
      await assertSucceeds(getDoc(doc(accounts, collection, "finance-one")));
      await assertFails(
        updateDoc(doc(accounts, collection, "finance-one"), {
          status: "forged",
        }),
      );
    }
    await assertFails(
      updateDoc(doc(manager, "bookings", "booking-one"), {
        status: "confirmed",
      }),
    );
    await assertFails(
      updateDoc(doc(accounts, "payments", "payment-one"), {
        status: "refunded",
      }),
    );
    await assertFails(
      updateDoc(doc(accounts, "financeJournals", "journal-one"), {
        status: "reversed",
      }),
    );
    await assertFails(
      updateDoc(doc(manager, "supplierSettlements", "settlement-one"), {
        status: "approved",
      }),
    );
  });

  it("lets managers review imports but keeps import writes server-owned", async () => {
    const database = environment
      .authenticatedContext("admin", { role: "owner", orgId: "tlc-vacations" })
      .firestore();
    await assertSucceeds(getDoc(doc(database, "imports", "one")));
    await assertFails(
      setDoc(doc(database, "imports", "forged"), {
        orgId: "tlc-vacations",
        status: "completed",
      }),
    );
  });
});

describe("hardened role boundaries", () => {
  it("rejects CRM mutations even for owners and readonly inquiry updates", async () => {
    for (const role of ["owner", "sales", "readonly"]) {
      const db = environment
        .authenticatedContext("sales", { role, orgId: "tlc-vacations" })
        .firestore();
      await assertFails(
        updateDoc(doc(db, "inquiries", "one"), {
          orgId: "another-org",
          status: "closed",
        }),
      );
      await assertFails(
        updateDoc(doc(db, "leads", "assigned-sales"), {
          assignedUid: "other",
          status: "won",
        }),
      );
      await assertFails(
        updateDoc(doc(db, "customers", "customer-one"), {
          clv: { score: 100 },
        }),
      );
    }
  });
  it("prevents another organization's editor from opening drafts", async () => {
    const db = environment
      .authenticatedContext("foreign-editor", {
        role: "content_editor",
        orgId: "other-org",
      })
      .firestore();
    await assertFails(getDoc(doc(db, "destinations", "draft")));
    await assertFails(getDoc(doc(db, "hotels", "draft")));
  });
  it("keeps client access on the verified server projection", async () => {
    const db = environment
      .authenticatedContext("client", {
        role: "customer",
        orgId: "tlc-vacations",
        email_verified: true,
      })
      .firestore();
    for (const collection of [
      "customers",
      "quotes",
      "bookings",
      "payments",
      "financeJournals",
      "supportRequests",
      "publicRateLimits",
      "financeLocks",
      "conversationBotJobs",
      "communicationOutbox",
      "communicationReceipts",
      "communicationStatusEvents",
      "marketingUnsubscribes",
      "integrationHealth",
    ])
      await assertFails(getDoc(doc(db, collection, "one")));
  });
});

describe("private personal travel records", () => {
  it("denies direct browser reads and writes to personal plans, rates and advisor sessions", async () => {
    const db = environment
      .authenticatedContext("client", {
        role: "customer",
        orgId: "tlc-vacations",
        email_verified: true,
      })
      .firestore();
    for (const collection of [
      "planningPlaceReferences",
      "planningExposures",
      "journeyPlans",
      "journeyShares",
      "planningRates",
      "personalTripPlans",
      "clientAdvisorSessions",
      "personalChannelLinks",
      "whatsappSearchLimits",
      "whatsappAccountLinks",
    ]) {
      await assertFails(getDoc(doc(db, collection, "private")));
      await assertFails(
        setDoc(doc(db, collection, "private"), {
          orgId: "tlc-vacations",
          clientUid: "client",
        }),
      );
    }
  });
});

describe("dashboard domain permission boundaries", () => {
  it("does not turn assigned customer access into lead, quote or booking access", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "leads", "domain-owned"), {
        orgId: "tlc-vacations",
        assignedUid: "domain-user",
      });
      await setDoc(doc(context.firestore(), "inquiries", "domain-owned"), {
        orgId: "tlc-vacations",
        assignedUid: "domain-user",
      });
      for (const collection of ["quotes", "bookings"])
        await setDoc(doc(context.firestore(), collection, "domain-owned"), {
          orgId: "tlc-vacations",
          leadId: "domain-owned",
        });
    });
    const marketing = environment
      .authenticatedContext("domain-user", {
        role: "marketing",
        orgId: "tlc-vacations",
      })
      .firestore();
    for (const collection of ["inquiries", "leads", "quotes", "bookings"])
      await assertFails(getDoc(doc(marketing, collection, "domain-owned")));
    const accounts = environment
      .authenticatedContext("domain-user", {
        role: "accounts",
        orgId: "tlc-vacations",
      })
      .firestore();
    await assertFails(getDoc(doc(accounts, "leads", "domain-owned")));
    await assertSucceeds(getDoc(doc(accounts, "bookings", "domain-owned")));
    const reader = environment
      .authenticatedContext("domain-user", {
        role: "readonly",
        orgId: "tlc-vacations",
      })
      .firestore();
    await assertSucceeds(getDoc(doc(reader, "leads", "domain-owned")));
    await assertSucceeds(getDoc(doc(reader, "quotes", "domain-owned")));
  });
});

it("keeps the experience catalogue and private products behind the server for all tenants", async () => {
  const paths = ["orgs/tlc-vacations/travelExperiences/test", "orgs/tlc-vacations/travelExperiences/test/experienceProducts/manual"];
  await environment.withSecurityRulesDisabled(async ctx => {
    for (const path of paths) await setDoc(doc(ctx.firestore(),path), {orgId:"tlc-vacations",status:"published"});
  });
  for (const ctx of [environment.unauthenticatedContext(), environment.authenticatedContext("editor",{role:"content_editor",orgId:"tlc-vacations"}), environment.authenticatedContext("other",{role:"owner",orgId:"other-org"})]) {
    for (const path of paths) {
      const ref=doc(ctx.firestore(),path);
      await assertFails(getDoc(ref));
      await assertFails(setDoc(ref,{status:"published"}));
    }
  }
});

it("keeps research jobs, rate evidence, external hotel offers and private intake server-only",async()=>{
  const paths=["experienceResearchJobs/job","experienceResearchJobs/job/input/export","experienceSourcePolicies/policy","orgs/tlc-vacations/experienceReviewQueue/review","orgs/tlc-vacations/experienceSessions/rate","orgs/tlc-vacations/customerHotelOffers/offer","conversations/session/privateDiscovery/current","journeyPlans/trip/privateTripCompanions/current","planningExposures/experience/events/add"];
  await environment.withSecurityRulesDisabled(async ctx=>{for(const path of paths)await setDoc(doc(ctx.firestore(),path),{orgId:"tlc-vacations",state:"private"});});
  for(const ctx of [environment.unauthenticatedContext(),environment.authenticatedContext("owner",{role:"owner",orgId:"tlc-vacations"}),environment.authenticatedContext("other",{role:"owner",orgId:"another-org"})]){
    for(const path of paths){const ref=doc(ctx.firestore(),path);await assertFails(getDoc(ref));await assertFails(setDoc(ref,{state:"changed"}));}
  }
});

it("protects private booking preparation against direct customer and staff access", async () => {
 const path="bookings/demo/privatePreparation/current";
 await environment.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),path),{policy:{insurer:"Fixture"}}));
 for(const context of [environment.unauthenticatedContext(),...["customer","owner"].map(role=>environment.authenticatedContext(role,{orgId:"tlc-vacations",role}))]){
 const ref=doc(context.firestore(),path);await assertFails(getDoc(ref));await assertFails(setDoc(ref,{revision:10}));
 }
});
