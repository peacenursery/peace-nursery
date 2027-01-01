/**
 * Support conversations in plain words, shared by every side: the customer's
 * chat, the shop's and the delivery person's pages, and the staff desk.
 */

/** The stored statuses, as the three states anyone cares about. */
export const SUPPORT_VIEWS = {
  reply: ["OPEN", "ASSIGNED", "IN_PROGRESS"],
  waiting: ["WAITING_CUSTOMER"],
  sorted: ["RESOLVED", "CLOSED"],
} as const;
export type SupportView = keyof typeof SUPPORT_VIEWS;

export const supportView = (status: string): SupportView =>
  status === "WAITING_CUSTOMER" ? "waiting" : status === "RESOLVED" || status === "CLOSED" ? "sorted" : "reply";

/** How the person who asked reads each state, and how staff do. */
export const ASKER_STATES = {
  reply: { label: "With Peace Nursery", tone: "progress" },
  waiting: { label: "Replied", tone: "info" },
  sorted: { label: "Sorted", tone: "success" },
} as const;
export const STAFF_STATES = {
  reply: { label: "Needs a reply", tone: "warning" },
  waiting: { label: "Waiting on them", tone: "info" },
  sorted: { label: "Sorted", tone: "success" },
} as const;

export type SupportKind = "customer" | "shop" | "rider";
export const supportKind = (t: { outletId: string | null; fromRider: boolean }): SupportKind =>
  t.outletId ? "shop" : t.fromRider ? "rider" : "customer";

/** What each side usually asks about. The choice becomes the conversation's title. */
export const SUPPORT_TOPICS = {
  customer: ["My delivery", "A plant or pot I got", "Payment or refund", "Something else"],
  shop: ["Payout question", "Listing or product review", "An order needs help", "A delivery person", "Something else"],
  rider: ["Customer isn't answering", "Wrong address", "Package is damaged", "Cash or payment problem", "Something else"],
} as const;
