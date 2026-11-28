export type ArrivalFilter = "all" | "awaiting" | "in-hand" | "given";
export function matchesArrival(
  purchased: number,
  inHand: number | undefined,
  filter: ArrivalFilter,
  given = 0,
) {
  return (
    filter === "all" ||
    (filter === "given"
      ? given > 0
      : filter === "awaiting"
        ? inHand !== undefined && inHand + given < purchased
        : inHand === purchased - given && inHand > 0)
  );
}
export function arrivalLabel(purchased: number, inHand: number | undefined) {
  return inHand === undefined
    ? "Arrival not recorded"
    : inHand === purchased
      ? "In hand"
      : inHand === 0
        ? "Awaiting arrival"
        : `${inHand} of ${purchased} in hand`;
}
