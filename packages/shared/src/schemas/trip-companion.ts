import { z } from "zod";
import { experienceKey } from "./experience.js";

export const tripExpense = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(100),
  category: z.enum([
    "flight",
    "hotel",
    "transfer",
    "activity",
    "food",
    "transport",
    "insurance",
    "visa",
    "shopping",
    "reserve",
    "tax",
    "currency",
    "other",
  ]),
  status: z.enum([
    "paid",
    "outstanding",
    "quoted",
    "estimated",
    "optional",
    "reserved",
    "refunded",
    "cancelled",
  ]),
  amount: z.number().nonnegative().max(100000000).multipleOf(0.01),
});
export const fixedWindow = z
  .object({
    id: z.uuid(),
    title: z.string().trim().min(1).max(100),
    date: z.iso.date(),
    kind: z
      .enum(["flight", "hotel", "transfer", "activity", "rest", "other"])
      .optional(),
    start: z.iso.time({ precision: -1 }),
    end: z.iso.time({ precision: -1 }),
    locality: z.string().trim().max(120),
  })
  .refine((x) => x.end > x.start, "End must follow start on the local date.");
export const companionSettings = z.object({
  value: z.enum(["best", "balanced", "premium"]).default("balanced"),
  focusDate: z.iso.date().optional(),
  dailyLimit: z.number().int().min(1).max(6).default(3),
  locality: z.string().trim().max(120).default(""),
  exclusions: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  stepFree: z.boolean().default(false),
});
export type CompanionSettings = z.infer<typeof companionSettings>;
export const checklist = {
  passport: "Check passport validity for each traveller",
  visa: "Check entry and transit requirements",
  flight: "Check flights and airport transfer times",
  stay: "Confirm accommodation and arrival details",
  insurance: "Review insurance, exclusions and emergency contacts",
  activity: "Check activity times and admission requirements",
  currency: "Prepare local currency and payment arrangements",
  advisories: "Review destination advisories and emergency contacts",
} as const;
export const checklistKey = z.enum(
  Object.keys(checklist) as [
    keyof typeof checklist,
    ...(keyof typeof checklist)[],
  ],
);
export const companionCommand = z.discriminatedUnion("op", [
  z.object({ op: z.literal("view") }),
  z.object({
    op: z.literal("check"),
    key: checklistKey,
    complete: z.boolean(),
  }),
  z.object({
    op: z.literal("add"),
    id: experienceKey,
    revision: z.number().int().positive(),
    amount: z.number().nonnegative(),
    replace: experienceKey.optional(),
  }),
  z.object({
    op: z.literal("addPlan"),
    signature: z.string().min(1).max(1000),
  }),
  z.object({ op: z.literal("remove"), id: experienceKey }),
  z.object({ op: z.literal("dismiss"), id: experienceKey }),
  z.object({ op: z.literal("resetDismissed") }),
  z.object({ op: z.literal("expense"), expense: tripExpense }),
  z.object({ op: z.literal("window"), window: fixedWindow }),
  z.object({ op: z.literal("removeWindow"), id: z.uuid() }),
  z.object({ op: z.literal("settings"), settings: companionSettings }),
]);
export type CompanionCommand = z.infer<typeof companionCommand>;
export type TripExpense = z.infer<typeof tripExpense>;
export type FixedWindow = z.infer<typeof fixedWindow>;
export type ActivityChoice = {
  id: string;
  sourceId: string;
  revision: number;
  title: string;
  description: string;
  destination: string;
  locality: string;
  date: string;
  time: string;
  zone: string;
  duration: number;
  pickup: number;
  environment?: "indoor" | "outdoor" | "mixed";
  amount: number;
  expiresAt: string;
  reasons: string[];
  score: number;
  modelRanked?: boolean;
};
export type CompanionState = {
  checks?: Partial<Record<keyof typeof checklist, boolean>>;
  revision: number;
  selected: ActivityChoice[];
  expenses: TripExpense[];
  windows: FixedWindow[];
  settings: CompanionSettings;
  dismissed: string[];
};
export type CompanionView = {
  state: CompanionState;
  choices: ActivityChoice[];
  remaining: number | null;
  available: number | null;
  selectedTotal: number;
  additional: number;
  needsReview: string[];
  notice: string;
  method: "rules" | "hybrid";
  suggestedPlans: {
    label: string;
    signature: string;
    amount: number;
    activities: ActivityChoice[];
  }[];
  replacements: { remove: string; choice: ActivityChoice }[];
};
