"use client";

import { leadPriorities, leadStatuses, type Lead } from "@tlc/shared";
import {
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  ClipboardPen,
  LoaderCircle,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type {
  LeadAssignee,
  LeadCustomerSummary,
  LeadRecord,
} from "@/repositories/interfaces/lead-repository";
import type { LeadReminder, LeadThread } from "@/lib/crm/lead-actions";

export const leadStatusLabels: Record<Lead["status"], string> = {
  new: "New",
  contacted: "Contacted",
  quoted: "Quoted",
  negotiating: "Negotiating",
  won: "Won",
  lost: "Lost",
  dormant: "Dormant",
};
const dateLabel = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
export function LeadWorkspace({
  lead,
  customer,
  assignees,
  canReassign,
  canWrite,
  initialReminders,
  initialConversations,
}: {
  lead: LeadRecord;
  customer: LeadCustomerSummary | null;
  assignees: LeadAssignee[];
  canReassign: boolean;
  canWrite: boolean;
  initialReminders: LeadReminder[];
  initialConversations: LeadThread[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState("notes");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [reminders, setReminders] = useState(initialReminders);
  const [conversations, setConversations] = useState(initialConversations);
  const [status, setStatus] = useState(lead.status);
  const [priority, setPriority] = useState(lead.priority);
  const [owner, setOwner] = useState(lead.assignedUid);
  const [lostReason, setLostReason] = useState(lead.lostReason || "");
  const [noteType, setNoteType] = useState("note");
  const [note, setNote] = useState("");
  const [reminderTitle, setReminderTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [reminderDescription, setReminderDescription] = useState("");
  const [channel, setChannel] = useState("web");
  const [threadId, setThreadId] = useState("");
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(false);
  const requestIds = useRef<
    Record<string, { fingerprint: string; id: string }>
  >({});
  const refreshVersion = useRef(0);
  const endpoint = `/api/admin/leads/${encodeURIComponent(lead.id)}/workspace`;
  async function refresh() {
    const version = ++refreshVersion.current;
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json();
    if (version === refreshVersion.current) {
      setReminders(data.reminders);
      setConversations(data.conversations);
    }
  }
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible")
        void refresh().catch(() => {});
    }, 20000);
    return () =>
      clearInterval(timer); /* The endpoint is scoped to this lead. */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint]);
  const selectedThread = conversations.find((thread) => thread.id === threadId);
  const openReminders = reminders.filter(
    (reminder) => reminder.status === "open",
  );
  async function run(payload: Record<string, unknown>, key: string) {
    setBusy(key);
    setNotice("");
    setError("");
    const fingerprint = JSON.stringify(payload);
    const previous = requestIds.current[key];
    const requestId =
      previous?.fingerprint === fingerprint ? previous.id : crypto.randomUUID();
    requestIds.current[key] = { fingerprint, id: requestId };
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "Could not save. Your entries are still here.",
        );
      delete requestIds.current[key];
      await refresh().catch(() => {});
      router.refresh();
      return result;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save. Please retry.",
      );
      return null;
    } finally {
      setBusy("");
    }
  }
  async function addNote(event: FormEvent) {
    event.preventDefault();
    if (await run({ action: "activity", type: noteType, body: note }, "note")) {
      setNote("");
      setNotice(
        noteType === "note"
          ? "Private note saved to this lead’s timeline."
          : "Contact activity logged. This does not send a message to the client.",
      );
    }
  }
  async function addReminder(event: FormEvent) {
    event.preventDefault();
    if (!dueAt || !Number.isFinite(new Date(dueAt).getTime())) {
      setError("Choose the reminder’s date and time.");
      return;
    }
    if (
      await run(
        {
          action: "reminder",
          title: reminderTitle,
          description: reminderDescription,
          dueAt: new Date(dueAt).toISOString(),
        },
        "reminder",
      )
    ) {
      setReminderTitle("");
      setDueAt("");
      setReminderDescription("");
      setNotice(
        "Reminder saved. The earliest open reminder is now this lead’s dashboard follow-up.",
      );
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    const result = await run(
      {
        action: "message",
        channel,
        ...(threadId ? { conversationId: threadId } : {}),
        body: message,
        notify: channel === "web" && notify,
      },
      "message",
    );
    if (!result) return;
    setMessage("");
    setThreadId(result.conversationId);
    setNotice(
      channel !== "web"
        ? `Message queued for ${channel === "email" ? "email" : "WhatsApp"}. Delivery status appears in the conversation; queued does not mean delivered.`
        : result.pushStatus === "no_devices"
          ? "Message posted to the client’s TLC inbox. No opted-in devices are linked for a browser notification."
          : ["accepted", "partial"].includes(result.pushStatus)
            ? "Message posted. The browser notification service accepted the notification; device display is not guaranteed."
            : notify
              ? "Message posted to the TLC inbox. A device notification could not be confirmed; the client can still read the message in their inbox."
              : "Message posted to the client’s secure TLC inbox.",
    );
  }
  return (
    <section
      className="lead-action-workspace"
      id="lead-actions"
      aria-label="Lead workspace"
    >
      <header>
        <div>
          <span className="crm-eyebrow">YOUR NEXT MOVE</span>
          <h2>Keep the conversation moving.</h2>
          <p>Notes, reminders and client updates, together in this lead.</p>
        </div>
        <button
          className="crm-icon-button"
          aria-label="Refresh lead workspace"
          onClick={() => {
            void refresh();
            router.refresh();
          }}
        >
          <RefreshCw size={18} />
        </button>
      </header>
      <nav className="lead-workspace-tabs" aria-label="Lead actions">
        {[
          { id: "notes", label: "Notes & activity", icon: ClipboardPen },
          {
            id: "reminders",
            label: `Reminders${openReminders.length ? ` (${openReminders.length})` : ""}`,
            icon: CalendarClock,
          },
          { id: "messages", label: "Client messages", icon: MessageCircle },
          { id: "settings", label: "Lead settings", icon: Settings2 },
        ].map((item) => (
          <button
            key={item.id}
            aria-pressed={tab === item.id}
            onClick={() => {
              setTab(item.id);
              setNotice("");
              setError("");
            }}
          >
            <item.icon size={18} />
            {item.label}
          </button>
        ))}
      </nav>
      {error && (
        <p className="crm-feedback error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="crm-feedback success" role="status">
          <Check size={18} />
          {notice}
        </p>
      )}
      {!canWrite && (
        <p className="crm-readonly">
          You have read-only access to this lead. An assigned consultant can add
          notes, reminders and messages.
        </p>
      )}
      <div className="lead-workspace-panel">
        {tab === "notes" && (
          <form onSubmit={addNote}>
            <div className="crm-panel-intro">
              <span>
                <ClipboardPen size={24} />
              </span>
              <div>
                <h3>A little context goes a long way.</h3>
                <p>
                  Internal notes stay with your team. Log calls or conversations
                  here; use Client messages to send an update.
                </p>
              </div>
            </div>
            <fieldset disabled={!canWrite || Boolean(busy)}>
              <label>
                Record type
                <select
                  aria-label="Record type"
                  value={noteType}
                  onChange={(event) => setNoteType(event.target.value)}
                >
                  <option value="note">Private team note</option>
                  <option value="call">Call summary</option>
                  <option value="email">Email activity log</option>
                  <option value="whatsapp">WhatsApp activity log</option>
                </select>
              </label>
              <label>
                {noteType === "note"
                  ? "Your private note"
                  : "What did you discuss?"}
                <textarea
                  required
                  rows={4}
                  maxLength={10000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Preferences, decisions, questions or the next thing your team should know…"
                />
              </label>
              <footer>
                <span>Visible to authorised TLC staff only.</span>
                <button className="button primary" disabled={!note.trim()}>
                  {busy === "note" ? (
                    <LoaderCircle className="spin" size={18} />
                  ) : (
                    <Plus size={18} />
                  )}
                  Save to timeline
                </button>
              </footer>
            </fieldset>
          </form>
        )}
        {tab === "reminders" && (
          <div>
            <div className="crm-panel-intro">
              <span>
                <Bell size={24} />
              </span>
              <div>
                <h3>Make the next step easy to remember.</h3>
                <p>
                  Reminders follow the lead’s owner and feed the dashboard
                  follow-up list. Overdue follow-ups are picked up by the
                  existing alerts supervisor.
                </p>
              </div>
            </div>
            <div className="crm-reminder-list">
              {reminders.map((reminder) => (
                <article
                  key={reminder.id}
                  className={`${reminder.status}${reminder.status === "open" && Date.parse(reminder.dueAt) < Date.now() ? " overdue" : ""}`}
                >
                  <span>
                    <CalendarClock size={21} />
                  </span>
                  <div>
                    <h4>{reminder.title}</h4>
                    <p>
                      {dateLabel(reminder.dueAt)} IST · {reminder.status}
                    </p>
                    {reminder.description && <p>{reminder.description}</p>}
                  </div>
                  {reminder.status === "open" && canWrite && (
                    <div className="crm-reminder-actions">
                      <button
                        disabled={Boolean(busy)}
                        aria-label={`Complete reminder: ${reminder.title}`}
                        onClick={async () => {
                          if (
                            await run(
                              {
                                action: "reminder_status",
                                taskId: reminder.id,
                                status: "completed",
                              },
                              reminder.id,
                            )
                          )
                            setNotice(
                              "Reminder completed. The dashboard follow-up has been updated.",
                            );
                        }}
                      >
                        <CheckCheck size={18} />
                        Done
                      </button>
                      <button
                        disabled={Boolean(busy)}
                        aria-label={`Cancel reminder: ${reminder.title}`}
                        onClick={async () => {
                          if (
                            await run(
                              {
                                action: "reminder_status",
                                taskId: reminder.id,
                                status: "cancelled",
                              },
                              reminder.id,
                            )
                          )
                            setNotice("Reminder cancelled.");
                        }}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  )}
                </article>
              ))}
              {!reminders.length && (
                <p className="crm-inline-empty">
                  No reminders yet. Set the next step below.
                </p>
              )}
            </div>
            {canWrite && (
              <form onSubmit={addReminder}>
                <fieldset disabled={Boolean(busy)}>
                  <div className="crm-form-pair">
                    <label>
                      Reminder title
                      <input
                        required
                        maxLength={300}
                        value={reminderTitle}
                        onChange={(event) =>
                          setReminderTitle(event.target.value)
                        }
                        placeholder="Call to review the honeymoon proposal"
                      />
                    </label>
                    <label>
                      Date & time (your local time)
                      <input
                        type="datetime-local"
                        required
                        value={dueAt}
                        onChange={(event) => setDueAt(event.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    Context for the follow-up
                    <textarea
                      rows={2}
                      maxLength={3000}
                      value={reminderDescription}
                      onChange={(event) =>
                        setReminderDescription(event.target.value)
                      }
                      placeholder="What should you prepare or discuss?"
                    />
                  </label>
                  <footer>
                    <span>
                      Scheduled in your local time; displayed in IST for the TLC
                      team.
                    </span>
                    <button className="button primary">
                      {busy === "reminder" ? (
                        <LoaderCircle className="spin" size={18} />
                      ) : (
                        <Bell size={18} />
                      )}
                      Create reminder
                    </button>
                  </footer>
                </fieldset>
              </form>
            )}
          </div>
        )}
        {tab === "messages" && (
          <div>
            <div className="crm-panel-intro">
              <span>
                <MessageCircle size={24} />
              </span>
              <div>
                <h3>One conversation. Personally supported.</h3>
                <p>
                  Read the client’s replies and send updates from this lead.
                  Private team notes are never included.
                </p>
              </div>
            </div>
            {!customer ? (
              <p className="crm-inline-empty">
                A customer record must be linked before messages can be sent.
              </p>
            ) : (
              <>
                <label>
                  Conversation
                  <select
                    aria-label="Conversation"
                    value={threadId}
                    onChange={(event) => {
                      setThreadId(event.target.value);
                      setChannel(
                        conversations.find(
                          (thread) => thread.id === event.target.value,
                        )?.channel || "web",
                      );
                    }}
                  >
                    <option value="">Start a lead conversation</option>
                    {conversations.map((thread) => (
                      <option value={thread.id} key={thread.id}>
                        {thread.channel === "web"
                          ? "TLC inbox"
                          : thread.channel}{" "}
                        · {thread.summary.slice(0, 70)}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedThread && (
                  <div
                    className="crm-message-history"
                    aria-label="Client conversation history"
                  >
                    {selectedThread.messages.map((item) => (
                      <article className={item.direction} key={item.id}>
                        <b>
                          {item.direction === "inbound"
                            ? customer.name
                            : "TLC team"}
                        </b>
                        <p>{item.body}</p>
                        <small>
                          {dateLabel(item.sentAt)} IST ·{" "}
                          {item.deliveryStatus.replaceAll("_", " ")}
                          {item.pushStatus
                            ? ` · notification: ${item.pushStatus.replaceAll("_", " ")}`
                            : ""}
                        </small>
                      </article>
                    ))}
                  </div>
                )}
                {canWrite && (
                  <form onSubmit={send}>
                    <fieldset disabled={Boolean(busy)}>
                      <label>
                        Send through
                        <select
                          aria-label="Send through"
                          value={channel}
                          disabled={Boolean(threadId)}
                          onChange={(event) => setChannel(event.target.value)}
                        >
                          <option value="web">Secure TLC inbox</option>
                          <option
                            value="email"
                            disabled={!customer.emails.length}
                          >
                            Email
                          </option>
                          <option
                            value="whatsapp"
                            disabled={!customer.phones.length}
                          >
                            WhatsApp
                          </option>
                        </select>
                      </label>
                      <label>
                        Message to {customer.name}
                        <textarea
                          required
                          rows={4}
                          maxLength={4000}
                          value={message}
                          onChange={(event) => setMessage(event.target.value)}
                          placeholder="Hello, I’ve been working on your holiday and would love your thoughts…"
                        />
                      </label>
                      {channel === "web" && (
                        <label className="crm-check">
                          <input
                            type="checkbox"
                            checked={notify}
                            onChange={(event) =>
                              setNotify(event.target.checked)
                            }
                          />
                          <span>
                            Also notify the client’s opted-in devices
                            <small>
                              A discreet notification opens their secure inbox.
                              Browser permission is required.
                            </small>
                          </span>
                        </label>
                      )}
                      <footer>
                        <span>
                          {channel === "web"
                            ? "Available after the client signs in with the contact linked to this lead."
                            : "Uses TLC’s configured delivery service. WhatsApp delivery also depends on the active messaging window."}
                        </span>
                        <button
                          className="button primary"
                          disabled={!message.trim()}
                        >
                          {busy === "message" ? (
                            <LoaderCircle className="spin" size={18} />
                          ) : (
                            <Send size={18} />
                          )}
                          {channel === "web"
                            ? "Post client message"
                            : `Queue ${channel === "email" ? "email" : "WhatsApp message"}`}
                        </button>
                      </footer>
                    </fieldset>
                  </form>
                )}
              </>
            )}
          </div>
        )}
        {tab === "settings" && (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (
                await run(
                  {
                    action: "update",
                    status,
                    priority,
                    ...(canReassign ? { assignedUid: owner } : {}),
                    ...(status === "lost" ? { lostReason } : {}),
                  },
                  "settings",
                )
              )
                setNotice("Lead details saved.");
            }}
          >
            <div className="crm-panel-intro">
              <span>
                <Settings2 size={24} />
              </span>
              <div>
                <h3>A clear owner. A clear next move.</h3>
                <p>
                  Keep the pipeline accurate. Ownership changes also move this
                  lead’s open reminders to the new consultant.
                </p>
              </div>
            </div>
            <fieldset disabled={!canWrite || Boolean(busy)}>
              <div className="crm-form-pair">
                <label>
                  Status
                  <select
                    aria-label="Status"
                    value={status}
                    onChange={(event) =>
                      setStatus(event.target.value as Lead["status"])
                    }
                  >
                    {leadStatuses.map((item) => (
                      <option key={item} value={item}>
                        {leadStatusLabels[item]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Priority
                  <select
                    aria-label="Priority"
                    value={priority}
                    onChange={(event) =>
                      setPriority(event.target.value as Lead["priority"])
                    }
                  >
                    {leadPriorities.map((item) => (
                      <option value={item} key={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Lead owner
                  <select
                    aria-label="Lead owner"
                    disabled={!canReassign}
                    value={owner}
                    onChange={(event) => setOwner(event.target.value)}
                  >
                    {assignees.length ? (
                      assignees.map((item) => (
                        <option key={item.uid} value={item.uid}>
                          {item.displayName}
                        </option>
                      ))
                    ) : (
                      <option value={lead.assignedUid}>
                        Assigned consultant
                      </option>
                    )}
                  </select>
                </label>
              </div>
              {status === "lost" && (
                <label>
                  Why was this opportunity lost?
                  <textarea
                    required
                    maxLength={2000}
                    value={lostReason}
                    onChange={(event) => setLostReason(event.target.value)}
                  />
                </label>
              )}
              <footer>
                <span>Changes are recorded in the activity timeline.</span>
                <button className="button primary">
                  {busy === "settings" ? (
                    <LoaderCircle className="spin" size={18} />
                  ) : (
                    <Check size={18} />
                  )}
                  Save lead settings
                </button>
              </footer>
            </fieldset>
          </form>
        )}
      </div>
    </section>
  );
}
