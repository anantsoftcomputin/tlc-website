import { z } from "zod";
export const noteContextSchema = z
  .object({
    key: z.string().min(1).max(240),
    title: z.string().trim().min(1).max(180),
    href: z
      .string()
      .max(500)
      .refine(
        (value) =>
          value.startsWith("/") &&
          !value.startsWith("//") &&
          !/[\\\r\n]/.test(value),
      ),
  })
  .strict();
export const travelNoteSchema = z
  .object({
    id: z.string().uuid(),
    context: noteContextSchema,
    body: z.string().max(4000),
    shareWithTara: z.boolean(),
    revision: z.number().int().min(0),
    updatedAt: z.string().datetime(),
  })
  .strict();
export type NoteContext = z.infer<typeof noteContextSchema>;
export type TravelNote = z.infer<typeof travelNoteSchema>;
export type NoteHint = Pick<TravelNote, "context" | "body">;
export function sharedNoteHints(notes: TravelNote[]): NoteHint[] {
  return notes
    .filter((note) => note.shareWithTara && note.body.trim())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8)
    .map(({ context, body }) => ({
      context,
      body: body.trim().slice(0, 1200),
    }));
}
