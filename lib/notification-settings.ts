import type { Order } from "./data.ts";

export const defaultNotificationPreferences = { orders: true, payments: true, refunds: true, badge: true };
export type NotificationPreferences = typeof defaultNotificationPreferences;
export const notificationOptions = [
  { key: "orders", label: "New orders", description: "Show orders awaiting prepaid payment." },
  { key: "payments", label: "Paid orders", description: "Show orders with confirmed payments." },
  { key: "refunds", label: "Refunds", description: "Show refunded orders." },
  { key: "badge", label: "Unread badge", description: "Show the red indicator on the notification bell." },
] as const;

export function restoreNotificationPreferences(value: unknown): NotificationPreferences {
  const preferences = { ...defaultNotificationPreferences };
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of Object.keys(preferences) as (keyof NotificationPreferences)[]) {
      const setting = (value as Record<string,unknown>)[key];
      if (typeof setting === "boolean") preferences[key] = setting;
    }
  }
  return preferences;
}
export function orderNotificationEnabled(status: Order["status"], preferences: NotificationPreferences) {
  const key = { Pending: "orders", Paid: "payments", Refunded: "refunds" } as const;
  return Boolean(preferences[key[status]]);
}
