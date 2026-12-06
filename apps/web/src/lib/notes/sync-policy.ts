import type { TravelNote } from "./schema";
export type SyncNote = TravelNote & {
  pending?: boolean;
  deleted?: boolean;
  serverShared?: boolean;
};
/** Only unsynced context changes should hold up an assistant request. */
export function needsTaraSync(note: SyncNote) {
  return Boolean(
    note.pending &&
    (note.shareWithTara || note.serverShared) &&
    (note.body.trim() || note.deleted || note.revision > 0),
  );
}
