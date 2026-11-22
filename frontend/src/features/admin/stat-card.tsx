"use client";

// Summary cards: an (i) button in the corner explains the card's status, and
// what to fix when it needs attention.
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { AdminPerson } from "@/lib/types";

export type Tip = {
  level: "ok" | "warn" | "bad";
  title: string;
  lines: ReactNode[];
};

export function StatCard({ card, tip }: { card: ReactNode; tip: Tip }) {
  const id = `stat-tip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  // Placed under the (i) button, right-aligned to it and kept on screen.
  useEffect(() => {
    const tipEl = popover.current;
    if (!tipEl) return;
    const place = (e: Event) => {
      if ((e as ToggleEvent).newState !== "open" || !button.current) return;
      const r = button.current.getBoundingClientRect(),
        width = Math.min(300, innerWidth - 16);
      tipEl.style.width = `${width}px`;
      tipEl.style.left = `${Math.max(8, Math.min(r.right - width, innerWidth - width - 8))}px`;
      tipEl.style.top = `${r.bottom + 8}px`;
    };
    tipEl.addEventListener("beforetoggle", place);
    return () => tipEl.removeEventListener("beforetoggle", place);
  }, []);
  return (
    <div className="stat-wrap">
      {card}
      <button
        ref={button}
        type="button"
        className={`stat-info stat-info-${tip.level}`}
        popoverTarget={id}
        aria-label={`${tip.title} — details`}
      >
        i
      </button>
      <div className="stat-tip" id={id} popover="auto" ref={popover}>
        <strong className={`tip-head tip-${tip.level}`}>
          <span aria-hidden="true">{tip.level === "ok" ? "✓" : "!"}</span>
          {tip.title}
        </strong>
        {tip.lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
    </div>
  );
}

const SLACK_REASONS: Record<string, [string, string]> = {
  recipient_not_allowed: [
    "Not on the allowed list",
    "Only addresses in SLACK_ALLOWED_RECIPIENTS are messaged. Nothing was sent to this person.",
  ],
  missing_email: [
    "No email on their profile",
    "Add their work email with Edit on Team members, then press Retry.",
  ],
  users_not_found: [
    "Email isn’t on Slack",
    "Their email doesn’t match anyone in the Slack workspace. Check the spelling.",
  ],
  invalid_auth: [
    "Slack token is invalid",
    "Replace SLACK_BOT_TOKEN on the server and restart it.",
  ],
  not_authed: [
    "No Slack token sent",
    "Set SLACK_BOT_TOKEN on the server and restart it.",
  ],
  token_revoked: [
    "Slack token was revoked",
    "Create a new bot token, set SLACK_BOT_TOKEN and restart.",
  ],
  account_inactive: [
    "Slack app was deactivated",
    "Reinstall the Slack app in the workspace.",
  ],
  missing_scope: [
    "Slack app is missing permissions",
    "Grant users:read.email, im:write and chat:write, then reinstall the app.",
  ],
  cannot_dm_bot: [
    "Recipient is a bot account",
    "Use the person’s own email address.",
  ],
  ratelimited: [
    "Slack is rate limiting",
    "Nothing to do — sending resumes automatically.",
  ],
  network_error: [
    "Couldn’t reach Slack",
    "Check the server’s internet connection.",
  ],
  slack_http_error: [
    "Slack returned an error",
    "Usually temporary — try Retry later.",
  ],
  failed: [
    "Gave up after several tries",
    "Fix the cause, then press Retry on the change.",
  ],
};

export const slackReason = (
  code: string | null | undefined,
): [string, string] =>
  SLACK_REASONS[String(code)] || [
    String(code || "Unknown error").replace(/_/g, " "),
    "Press Retry on the change once it is fixed.",
  ];

export const activityTime = (created: string) =>
  new Date(String(created).replace(" ", "T") + "Z");

export function activityTips({
  configured,
  slackError,
  delivered,
  waiting,
  undelivered,
  failures = [],
  missingEmails = 0,
  oldestWaiting,
}: {
  configured: boolean;
  slackError?: string | null;
  delivered: number;
  waiting: number;
  undelivered: number;
  failures?: { reason: string; count: number }[];
  missingEmails?: number;
  oldestWaiting?: string | null;
}): Tip[] {
  const since = oldestWaiting
    ? activityTime(oldestWaiting).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  const stale =
    oldestWaiting &&
    Date.now() - activityTime(oldestWaiting).getTime() > 15 * 60e3;
  const plural = (n: number, one: string, many: string) =>
    `${n} message${n === 1 ? one : many}`;
  const slack: Tip = !configured
    ? {
        level: "warn",
        title: "Slack isn’t connected",
        lines: [
          "No messages are sent because the server has no Slack bot token.",
          <>
            Add <b>SLACK_BOT_TOKEN</b> to the server settings and restart.
            Queued changes go out once it’s connected.
          </>,
        ],
      }
    : slackError
      ? {
          level: "bad",
          title: slackReason(slackError)[0],
          lines: [
            "The last attempt to send failed, so messages are on hold.",
            slackReason(slackError)[1],
          ],
        }
      : {
          level: "ok",
          title: "All good",
          lines: [
            "Connected to Slack. Each task change is sent to the person as a private message.",
          ],
        };
  const sent: Tip = delivered
    ? {
        level: "ok",
        title: "All good",
        lines: [`${plural(delivered, " was", "s were")} delivered on Slack.`],
      }
    : !configured
      ? {
          level: "warn",
          title: "Nothing sent yet",
          lines: ["Slack isn’t connected, so no one has been messaged."],
        }
      : {
          level: "ok",
          title: "All good",
          lines: ["No task changes have needed a message yet."],
        };
  const wait: Tip = !waiting
    ? {
        level: "ok",
        title: "All good",
        lines: ["Nothing is waiting — every change has been handled."],
      }
    : !configured
      ? {
          level: "warn",
          title: `${waiting} queued`,
          lines: [
            `These changes are waiting because Slack isn’t connected${since ? ` (oldest from ${since})` : ""}.`,
            "They’ll be sent automatically once Slack is connected.",
          ],
        }
      : slackError
        ? {
            level: "bad",
            title: "Stuck",
            lines: [
              `${plural(waiting, " is", "s are")} on hold until the Slack error is fixed: ${slackReason(slackError)[0].toLowerCase()}.`,
            ],
          }
        : stale
          ? {
              level: "warn",
              title: "Sending slowly",
              lines: [
                `The oldest has been waiting since ${since}. Make sure the server is running.`,
              ],
            }
          : {
              level: "ok",
              title: "Sending",
              lines: [
                `${plural(waiting, " is", "s are")} on the way. They normally go out within a minute.`,
              ],
            };
  const missing = missingEmails
    ? `${missingEmails} ${missingEmails === 1 ? "person has" : "people have"} no email on file, so their changes can’t be sent.`
    : "";
  const lost: Tip = undelivered
    ? {
        level: "bad",
        title: `${undelivered} not delivered`,
        lines: [
          ...failures.map((f) => {
            const [why, fix] = slackReason(f.reason);
            return (
              <>
                <b>{Number(f.count)}</b> · {why} — {fix}
              </>
            );
          }),
          <>
            After fixing, use <b>Retry</b> on each change below.
          </>,
        ],
      }
    : missing
      ? {
          level: "warn",
          title: "Heads-up",
          lines: ["Every message so far reached the person.", missing],
        }
      : {
          level: "ok",
          title: "All good",
          lines: ["Every message that was sent reached the person."],
        };
  return [slack, sent, wait, lost];
}

export function peopleTips(
  [label, n, key, value]: [string, number, string, string],
  people: AdminPerson[],
): Tip {
  const noEmail = people.filter((p) => !String(p.email || "").trim()).length,
    sections = new Set(people.flatMap((p) => p.sections)).size;
  const across = `${people.length} people across ${sections} section${sections === 1 ? "" : "s"}`;
  if (!key)
    return noEmail
      ? {
          level: "warn",
          title: "Some details missing",
          lines: [
            `${across}.`,
            <>
              {noEmail} {noEmail === 1 ? "has" : "have"} no email, so they won’t
              get Slack messages. Use <b>Edit</b> to add one.
            </>,
          ],
        }
      : {
          level: "ok",
          title: "All good",
          lines: [`${across}, all with an email.`],
        };
  if (key === "access")
    return n === 0
      ? {
          level: "bad",
          title: "No admins",
          lines: ["Nobody can manage the workspace. Add an admin from Access."],
        }
      : n === 1
        ? {
            level: "warn",
            title: "Only one admin",
            lines: [
              "If that account loses access, no one can manage people or sections.",
              <>
                Consider adding a second admin from <b>Access</b>.
              </>,
            ],
          }
        : {
            level: "ok",
            title: "All good",
            lines: [`${n} admins can manage people, sections and access.`],
          };
  if (value === "none")
    return n
      ? {
          level: "warn",
          title: "Needs attention",
          lines: [
            `${n} ${n === 1 ? "person has" : "people have"} no employment type yet.`,
            <>
              Click this card to list them, then set <b>Type</b> in the table.
            </>,
          ],
        }
      : {
          level: "ok",
          title: "All good",
          lines: ["Everyone has an employment type."],
        };
  return n
    ? {
        level: "ok",
        title: "All good",
        lines: [
          `${n} ${n === 1 ? "person is" : "people are"} ${label}. Click the card to show only them.`,
        ],
      }
    : { level: "ok", title: "Not in use", lines: [`Nobody is ${label} yet.`] };
}
