/**
 * Idle agents who have hung around long enough get a lounge seat (task 8).
 */

export function assignLoungeSeats(input: {
  idleIds: string[];
  seatCount: number;
  now: number;
  idleSince: Record<string, number>;
  dwellMs: number;
  closingIds: Set<string>;
}): { seated: Array<{ id: string; seatIndex: number }>; overflow: string[] } {
  const eligible = input.idleIds
    .filter((id) => !input.closingIds.has(id))
    .filter((id) => {
      const since = input.idleSince[id];
      return since !== undefined && input.now - since >= input.dwellMs;
    })
    .sort((a, b) => (input.idleSince[a] ?? 0) - (input.idleSince[b] ?? 0));

  const seated = eligible.slice(0, input.seatCount).map((id, seatIndex) => ({ id, seatIndex }));
  const seatedSet = new Set(seated.map((s) => s.id));
  const overflow = eligible.filter((id) => !seatedSet.has(id));
  return { seated, overflow };
}