import { ClassificationListItem } from "./types";

export const DEFAULT_SUBTYPES: ClassificationListItem[] = [
  ["purchase", "Purchase", "#64748b"],
  ["bill_payment", "Bill Payment", "#3b82f6"],
  ["refund", "Refund", "#10b981"],
  ["interest", "Interest", "#84cc16"],
  ["fee", "Fee", "#f43f5e"],
  ["deposit", "Deposit", "#22c55e"],
  ["transfer_in", "Transfer In", "#6366f1"],
  ["transfer_out", "Transfer Out", "#6366f1"],
  ["cashback", "Cashback", "#22c55e"],
  ["rewards", "Rewards", "#14b8a6"],
  ["withdrawal", "Withdrawal", "#64748b"],
  ["charge", "Charge", "#f59e0b"],
  ["adjustment", "Adjustment", "#8b5cf6"],
  ["reversal", "Reversal", "#0ea5e9"],
  ["tax", "Tax", "#d946ef"],
  ["payment", "Payment", "#3b82f6"],
].map(([id, name, color], order) => ({
  id,
  name,
  color,
  order,
  archived: false,
}));

export const DEFAULT_TRANSACTION_TYPES: ClassificationListItem[] = [
  { id: "credit", name: "Credit", color: "#10b981", order: 0, archived: false },
  { id: "debit", name: "Debit", color: "#64748b", order: 1, archived: false },
];
