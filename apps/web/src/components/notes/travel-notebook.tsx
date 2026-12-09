"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BookOpen,
  Check,
  ChevronRight,
  Cloud,
  NotebookPen,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  travelNoteSchema,
  type NoteContext,
  type TravelNote,
} from "@/lib/notes/schema";
import { needsTaraSync, type SyncNote } from "@/lib/notes/sync-policy";
type Entry = SyncNote;
type Notebook = {
  notes: Entry[];
  uid: string | null;
  ready: boolean;
  status: string;
  error: string;
  open: (context?: NoteContext) => void;
  edit: (note: Entry) => void;
  remove: (id: string) => void;
  sync: () => Promise<void>;
  importDrafts: () => void;
  guestCount: number;
  conflict: { id: string; note: TravelNote | null } | null;
  resolveConflict: (keepDevice: boolean) => void;
};
const Context = createContext<Notebook | null>(null);
const key = (uid: string | null) => `tlc-notebook-v1:${uid || "guest"}`;
function read(uid: string | null): Entry[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key(uid)) || "[]");
    return Array.isArray(data)
      ? data.slice(0, 100).flatMap((item) => {
          const parsed = travelNoteSchema.safeParse(
            item && typeof item === "object"
              ? Object.fromEntries(
                  Object.entries(item).filter(
                    ([name]) =>
                      !["pending", "deleted", "serverShared"].includes(name),
                  ),
                )
              : item,
          );
          return parsed.success
            ? [
                {
                  ...parsed.data,
                  pending: !!item.pending,
                  deleted: !!item.deleted,
                  serverShared:
                    typeof item.serverShared === "boolean"
                      ? item.serverShared
                      : parsed.data.revision > 0 && parsed.data.shareWithTara,
                },
              ]
            : [];
        })
      : [];
  } catch {
    return [];
  }
}
let flush: (() => Promise<void>) | undefined;
export async function flushTravelNotes() {
  await flush?.();
}
export function TravelNotebookProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [conflict, setConflict] = useState<{
    id: string;
    note: TravelNote | null;
  } | null>(null);
  const conflictRef = useRef<{ id: string; note: TravelNote | null } | null>(
    null,
  );
  const [notes, setNotes] = useState<Entry[]>([]),
    [uid, setUid] = useState<string | null>(null),
    [ready, setReady] = useState(false);
  const [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [active, setActive] = useState<NoteContext | null>(null),
    [guestCount, setGuestCount] = useState(0);
  const state = useRef({
    notes: [] as Entry[],
    uid: null as string | null,
    ready: false,
  });
  const refreshSequence = useRef(0);
  const serial = useRef<Promise<void> | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLElement | null>(null);
  function commit(next: Entry[], identity = state.current.uid) {
    state.current = { ...state.current, notes: next, uid: identity };
    setNotes(next);
    setUid(identity);
    try {
      localStorage.setItem(key(identity), JSON.stringify(next));
    } catch {
      setError(
        "Device storage is full or unavailable. Keep this page open and copy your note before leaving.",
      );
    }
    setGuestCount(read(null).filter((n) => !n.deleted).length);
  }
  function switchToDeviceNotebook() {
    const hadAccount = Boolean(state.current.uid);
    if (hadAccount || !state.current.ready) commit(read(null), null);
    if (hadAccount) {
      setActive(null);
      conflictRef.current = null;
      setConflict(null);
    }
    setStatus(hadAccount ? "Sign back in to sync your account notes." : "Notes stay on this device");
    setError("");
  }
  async function refresh() {
    if (serial.current) return;
    const sequence = ++refreshSequence.current;
    try {
      const response = await fetch("/api/client/notes?mode=device", { cache: "no-store" });
      if (sequence !== refreshSequence.current) return;
      if (response.status === 204 || response.status === 401) {
        switchToDeviceNotebook();
        return;
      }
      if (!response.ok) throw new Error("Account sync unavailable");
      const data = (await response.json()) as {
        uid: string;
        notes: TravelNote[];
      };
      const remote = data.notes.flatMap((note) => {
        const p = travelNoteSchema.safeParse(note);
        return p.success
          ? [{ ...p.data, serverShared: p.data.shareWithTara }]
          : [];
      });
      if (sequence !== refreshSequence.current) return;
      const drafts = read(data.uid)
        .filter((n) => n.pending)
        .map((n) => ({
          ...n,
          serverShared:
            remote.find((saved) => saved.id === n.id)?.shareWithTara ??
            n.serverShared,
        }));
      commit(
        [
          ...drafts,
          ...remote.filter((n) => !drafts.some((d) => d.id === n.id)),
        ],
        data.uid,
      );
      setStatus(
        drafts.length
          ? "Device copy saved · sync pending"
          : "Saved to your account",
      );
      if (drafts.length && !conflictRef.current)
        timer.current = setTimeout(() => void sync(), 750);
    } catch {
      if (sequence !== refreshSequence.current) return;
      if (!state.current.ready) commit(read(null), null);
      setError(
        "Account sync is unavailable. Your device notes are still available.",
      );
    } finally {
      state.current.ready = true;
      setReady(true);
    }
  }
  async function sync() {
    if (serial.current) return serial.current;
    if (!state.current.uid) {
      setStatus("Saved on this device");
      return;
    }
    if (conflictRef.current) return;
    const identity = state.current.uid;
    let failed = false;
    const work = (async () => {
      for (const queued of [...state.current.notes].filter(
        (n) => n.pending && (n.body.trim() || n.deleted || n.revision > 0),
      )) {
        if (state.current.uid !== identity) return;
        const entry = state.current.notes.find((note) => note.id === queued.id);
        if (!entry?.pending) continue;
        // Track a sharing request before it leaves the device. Withdrawal must
        // also wait if the first shared save is still in flight or its reply is lost.
        if (entry.shareWithTara && !entry.serverShared)
          commit(
            state.current.notes.map((note) =>
              note.id === entry.id ? { ...note, serverShared: true } : note,
            ),
          );
        setStatus("Syncing…");
        try {
          const { pending: _pending, deleted, ...note } = entry;
          void _pending;
          const response = await fetch("/api/client/notes", {
            method: deleted ? "DELETE" : "PUT",
            signal: AbortSignal.timeout(8000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              deleted
                ? { id: note.id, revision: note.revision }
                : {
                    id: note.id,
                    context: note.context,
                    body: note.body,
                    shareWithTara: note.shareWithTara,
                    revision: note.revision,
                  },
            ),
          });
          if (state.current.uid !== identity) return;
          if (response.status === 401) {
            ++refreshSequence.current;
            switchToDeviceNotebook();
            return;
          }
          const data = await response.json();
          if (state.current.uid !== identity) return;
          if (data.conflict) {
            const c = { id: entry.id, note: data.note as TravelNote | null };
            conflictRef.current = c;
            setConflict(c);
          }
          if (!response.ok) throw new Error(data.error || "Sync unavailable.");
          if (state.current.uid !== identity) return;
          const current = state.current.notes.find((n) => n.id === entry.id);
          if (deleted)
            commit(state.current.notes.filter((n) => n.id !== entry.id));
          else if (current) {
            const changed =
              current.body !== entry.body ||
              current.shareWithTara !== entry.shareWithTara ||
              current.deleted;
            commit(
              state.current.notes.map((n) =>
                n.id === entry.id
                  ? {
                      ...(changed ? current : data.note),
                      revision: data.note.revision,
                      serverShared: data.note.shareWithTara,
                      pending: !!changed,
                    }
                  : n,
              ),
            );
          }
          setStatus("Saved to your account");
          setError("");
        } catch (err) {
          failed = true;
          setStatus("Device copy saved · sync pending");
          setError(err instanceof Error ? err.message : "Sync unavailable.");
          break;
        }
      }
    })();
    serial.current = work;
    try {
      await work;
    } finally {
      serial.current = null;
      if (
        !failed &&
        state.current.uid === identity &&
        state.current.notes.some(
          (n) => n.pending && (n.body.trim() || n.deleted || n.revision > 0),
        )
      )
        timer.current = setTimeout(() => void sync(), 750);
    }
  }
  function edit(note: Entry) {
    if (!state.current.ready) return;
    if (
      !state.current.notes.some((n) => n.id === note.id) &&
      state.current.notes.filter((n) => !n.deleted).length >= 100
    ) {
      setError(
        "Your notebook holds 100 notes. Remove an old note before adding another.",
      );
      return;
    }
    commit(
      state.current.notes.some((n) => n.id === note.id)
        ? state.current.notes.map((n) =>
            n.id === note.id
              ? { ...note, pending: true, updatedAt: new Date().toISOString() }
              : n,
          )
        : [
            { ...note, pending: true, updatedAt: new Date().toISOString() },
            ...state.current.notes,
          ],
    );
    setStatus(
      state.current.uid
        ? "Device copy saved · syncing shortly"
        : "Saved on this device",
    );
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void sync(), 750);
  }
  function remove(id: string) {
    const entry = state.current.notes.find((n) => n.id === id);
    if (!entry) return;
    if (!entry.revision && !serial.current)
      commit(state.current.notes.filter((n) => n.id !== id));
    else {
      commit(
        state.current.notes.map((n) =>
          n.id === id ? { ...n, deleted: true, pending: true } : n,
        ),
      );
      void sync();
    }
  }
  useEffect(() => {
    flush = async () => {
      const required = () =>
        Boolean(state.current.uid && state.current.notes.some(needsTaraSync));
      if (!required()) return;
      if (timer.current) clearTimeout(timer.current);
      await sync();
      if (required()) await sync();
      if (required())
        throw new Error(
          "Your shared-note changes have not synced. Open your notebook and retry sync before sending to Tara.",
        );
    };
    const update = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const online = () => void sync();
    const logout = () => {
      refreshSequence.current++;
      state.current.uid = null;
      commit(read(null), null);
      setStatus("Saved on this device");
      setActive(null);
      conflictRef.current = null;
      setConflict(null);
    };
    const storage = (event: StorageEvent) => {
      if (
        event.key === key(state.current.uid) &&
        !state.current.notes.some((n) => n.pending)
      )
        commit(read(state.current.uid));
    };
    window.addEventListener("focus", update);
    window.addEventListener("online", online);
    window.addEventListener("tlc-session-ended", logout);
    window.addEventListener("storage", storage);
    const interval = setInterval(update, 15000);
    return () => {
      flush = undefined;
      if (timer.current) clearTimeout(timer.current);
      clearInterval(interval);
      window.removeEventListener("focus", update);
      window.removeEventListener("online", online);
      window.removeEventListener("tlc-session-ended", logout);
      window.removeEventListener("storage", storage);
    };
    // The notebook uses its ref as the source of truth for queued edits and identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void refresh();
    // Ref-backed refresh intentionally reads the latest identity and edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  useEffect(() => {
    if (active) {
      dialog.current?.showModal();
      const before = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = before;
        opener.current?.focus();
      };
    }
    dialog.current?.close();
  }, [active]);
  const value: Notebook = {
    notes: notes.filter((n) => !n.deleted),
    uid,
    ready,
    status,
    error,
    guestCount,
    conflict,
    resolveConflict: (keepDevice) => {
      const c = conflictRef.current;
      if (!c) return;
      const local = state.current.notes.find((n) => n.id === c.id);
      commit(
        state.current.notes.flatMap((n) =>
          n.id !== c.id
            ? [n]
            : keepDevice && local
              ? [
                  {
                    ...local,
                    revision: c.note?.revision || 0,
                    serverShared: c.note?.shareWithTara || false,
                    pending: true,
                  },
                ]
              : c.note
                ? [{ ...c.note, serverShared: c.note.shareWithTara }]
                : [],
        ),
      );
      conflictRef.current = null;
      setConflict(null);
      setError("");
      if (keepDevice) void sync();
    },
    edit,
    remove,
    sync,
    open: (
      context = {
        key: `idea:${crypto.randomUUID()}`,
        title: "My travel ideas",
        href: "/saved",
      },
    ) => {
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      setActive({ ...context, title: context.title.trim().slice(0, 180) });
    },
    importDrafts: () => {
      if (!state.current.uid) return;
      const drafts = read(null).filter((n) => !n.deleted);
      const available = Math.max(0, 100 - state.current.notes.length);
      const selected = drafts
        .filter(
          (n) => !state.current.notes.some((existing) => existing.id === n.id),
        )
        .slice(0, available);
      if (!selected.length) {
        setError(
          "Your account notebook is full. Remove an old note before importing device notes.",
        );
        return;
      }
      const remaining = drafts.filter(
        (n) => !selected.some((selectedNote) => selectedNote.id === n.id),
      );
      commit([
        ...selected.map((n) => ({
          ...n,
          revision: 0,
          serverShared: false,
          pending: true,
        })),
        ...state.current.notes,
      ]);
      try {
        localStorage.setItem(key(null), JSON.stringify(remaining));
      } catch {
        setError(
          "Device storage is unavailable. Your imported drafts remain in this account’s device copy.",
        );
      }
      setGuestCount(remaining.length);
      void sync();
    },
  };
  return (
    <Context.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        className="travel-note-sheet"
        aria-labelledby="notebook-title"
        onCancel={() => setActive(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setActive(null);
        }}
      >
        {active && (
          <>
            <header>
              <span className="notebook-symbol">
                <NotebookPen size={22} />
              </span>
              <div>
                <small>YOUR TRAVEL NOTEBOOK</small>
                <h2 id="notebook-title">{active.title}</h2>
              </div>
              <button
                className="glass-icon-button"
                aria-label="Close notebook"
                onClick={() => setActive(null)}
              >
                <X />
              </button>
            </header>
            <div className="travel-note-sheet-body">
              <NoteEditor context={active} />
              <NotebookStatus />
              <Link
                className="notebook-account-link"
                href={uid ? "/client/notes" : "/saved"}
                onClick={() => setActive(null)}
              >
                Open my notebook <ChevronRight size={16} />
              </Link>
            </div>
          </>
        )}
      </dialog>
    </Context.Provider>
  );
}
function useNotebook() {
  const value = useContext(Context);
  if (!value) throw new Error("Travel notebook provider required");
  return value;
}
export function NoteButton({
  context,
  compact = false,
}: {
  context: NoteContext;
  compact?: boolean;
}) {
  const notebook = useNotebook();
  const exists = notebook.notes.some((n) => n.context.key === context.key);
  return (
    <button
      type="button"
      className={`travel-note-button ${compact ? "is-compact" : ""} ${exists ? "has-note" : ""}`}
      aria-label={`${exists ? "Edit" : "Add"} notes for ${context.title}`}
      onClick={() => notebook.open(context)}
    >
      <NotebookPen size={17} />
      {!compact && <span>{exists ? "My notes" : "Add a note"}</span>}
      {exists && compact && <i />}
    </button>
  );
}
function NoteEditor({
  context,
  existing,
}: {
  context: NoteContext;
  existing?: TravelNote;
}) {
  const notebook = useNotebook(),
    note =
      existing || notebook.notes.find((n) => n.context.key === context.key);
  const draftId = useRef<string | null>(null);
  function update(change: Partial<TravelNote>) {
    if (!draftId.current) draftId.current = crypto.randomUUID();
    notebook.edit({
      ...note,
      id: note?.id || draftId.current,
      context,
      body: note?.body || "",
      shareWithTara: note?.shareWithTara || false,
      revision: note?.revision || 0,
      updatedAt: note?.updatedAt || new Date().toISOString(),
      ...change,
    });
  }
  return (
    <div className="notebook-editor">
      <label>
        <span>What would make this holiday yours?</span>
        <textarea
          aria-label={`Notes for ${context.title}`}
          placeholder="A quieter hotel? A birthday dinner? Places the children would love? Keep your ideas here…"
          value={note?.body || ""}
          onChange={(e) => update({ body: e.target.value })}
          maxLength={4000}
          disabled={!notebook.ready}
        />
      </label>
      <div className="notebook-editor-meta">
        <span>{(note?.body || "").length.toLocaleString()} / 4,000</span>
        {note && (
          <button
            type="button"
            onClick={() => notebook.remove(note.id)}
            aria-label={`Delete note for ${context.title}`}
          >
            <Trash2 size={15} /> Delete
          </button>
        )}
      </div>
      <label className="notebook-tara-switch">
        <input
          type="checkbox"
          checked={note?.shareWithTara || false}
          disabled={!notebook.ready}
          onChange={(e) => update({ shareWithTara: e.target.checked })}
        />
        <span>
          <b>Share this note with Tara</b>
          <small>
            Used as inspiration on your next message. You confirm any changes to
            your trip.
          </small>
        </span>
      </label>
    </div>
  );
}
function NotebookStatus() {
  const n = useNotebook();
  return (
    <div className="notebook-status" role="status">
      <span>
        {n.uid ? <Cloud size={15} /> : <Check size={15} />}{" "}
        {n.status ||
          (n.uid
            ? "Synced with your dashboard"
            : "Your notes stay on this device")}
      </span>
      {!n.uid && (
        <p>
          <Link href="/login?mode=client&next=%2Fclient%2Fnotes">Sign in</Link>{" "}
          to sync with your dashboard and let Tara use shared notes.
        </p>
      )}
      {n.uid && n.guestCount > 0 && (
        <button onClick={n.importDrafts}>
          Sync {n.guestCount} device {n.guestCount === 1 ? "note" : "notes"} to
          this account
        </button>
      )}
      {n.error && (
        <p className="notebook-error">
          {n.error}{" "}
          {n.conflict ? (
            <>
              <button onClick={() => n.resolveConflict(false)}>
                Use account copy
              </button>
              <button onClick={() => n.resolveConflict(true)}>
                Keep device copy
              </button>
            </>
          ) : (
            <button onClick={() => void n.sync()}>Retry sync</button>
          )}
        </p>
      )}
    </div>
  );
}
export function TravelNotebook() {
  const n = useNotebook();
  return (
    <section className="travel-notebook-panel">
      <header>
        <div>
          <p className="eyebrow">YOUR HOLIDAY, IN THE MAKING</p>
          <h2>
            Small notes. <em>Better journeys.</em>
          </h2>
          <p>Keep ideas as you explore. Choose which notes Tara can use.</p>
        </div>
        <button
          className="notebook-new"
          onClick={() => n.open()}
          disabled={!n.ready}
        >
          <Plus size={18} /> New note
        </button>
      </header>
      <NotebookStatus />
      {!n.notes.length ? (
        <div className="notebook-empty">
          <BookOpen size={32} />
          <h3>Your next holiday starts with an idea</h3>
          <p>
            Use “Add a note” on a destination, holiday, or itinerary day. Your
            ideas come together here.
          </p>
        </div>
      ) : (
        <div className="notebook-grid">
          {n.notes.map((note) => (
            <article key={note.id} className="notebook-card">
              <header>
                <Link href={note.context.href}>
                  {note.context.title} <ChevronRight size={15} />
                </Link>
                <span>
                  {new Date(note.updatedAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </header>
              <NoteEditor context={note.context} existing={note} />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function NotebookPreview() {
  const n = useNotebook();
  return (
    <section className="notebook-dashboard-preview">
      <div>
        <NotebookPen size={23} />
        <span>
          <small>YOUR TRAVEL NOTEBOOK</small>
          <h2>Ideas for what comes next</h2>
          <p>
            {!n.ready
              ? "Opening your notebook…"
              : n.notes.length
                ? `${n.notes.length} ${n.notes.length === 1 ? "idea" : "ideas"} saved · ${n.notes.filter((note) => note.shareWithTara && note.body.trim()).length} shared with Tara`
                : "Save the places, details, and little ideas that make a holiday yours."}
          </p>
        </span>
      </div>
      <Link href="/client/notes">
        Open notebook <ChevronRight size={17} />
      </Link>
    </section>
  );
}
