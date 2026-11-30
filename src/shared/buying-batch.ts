export const batchOperations = [
  "purchase",
  "in-hand",
  "given",
  "awaiting",
  "given-to-in-hand",
  "given-to-awaiting",
] as const;
export type BatchOperation = (typeof batchOperations)[number];
export const batchLabels: Record<BatchOperation, string> = {
  purchase: "Mark as purchased",
  "in-hand": "Mark as in hand",
  given: "Mark as given",
  awaiting: "Move in-hand units to awaiting arrival",
  "given-to-in-hand": "Move given units back to in hand",
  "given-to-awaiting": "Move given units back to awaiting arrival",
};
export interface BatchEntry {
  id: string;
  source: "reservation" | "purchase";
  revision: number;
  quantity?: number;
  inHandQuantity?: number;
}
export interface BatchRequest {
  operation: BatchOperation;
  entries: BatchEntry[];
}
export interface BatchRow {
  entry: BatchEntry;
  title: string;
  recipients: string[];
  maximum: number;
  quantity: number;
  before: { purchased: number; inHand: number; given: number };
  after: { purchased: number; inHand: number; given: number };
  blocker?: string;
  sharing?: {
    automatic: boolean;
    willReveal: boolean;
    shared: boolean;
    title: string;
    recipientNames: string[];
    giverNames: string[];
    guardianNames: string[];
  };
}
export interface BatchReview {
  token: string;
  rows: BatchRow[];
  changed: number;
  units: number;
}
export function batchMaximum(
  operation: BatchOperation,
  row: {
    purchased: number;
    quantity: number;
    inHandQuantity?: number;
    givenQuantity?: number;
    standalonePurchase?: unknown;
  },
) {
  const given = row.givenQuantity ?? 0,
    hand = row.inHandQuantity ?? 0;
  return Math.max(
    0,
    operation === "purchase"
      ? row.standalonePurchase
        ? 0
        : row.quantity - row.purchased
      : operation === "in-hand"
        ? row.purchased - given - hand
        : operation === "given"
          ? row.purchased - given
          : operation === "awaiting"
            ? hand
            : given,
  );
}
