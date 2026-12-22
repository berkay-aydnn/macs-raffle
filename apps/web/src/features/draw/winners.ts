export interface ListedWinner {
  sequenceNumber: number;
  name: string;
  detail?: string | null;
  prizeName: string;
}

/** In the order the prizes were drawn. */
export function byPrize(winners: ListedWinner[]): { prize: string; winners: ListedWinner[] }[] {
  const groups = new Map<string, ListedWinner[]>();
  for (const winner of [...winners].sort((a, b) => a.sequenceNumber - b.sequenceNumber)) {
    const group = groups.get(winner.prizeName);
    if (group) group.push(winner);
    else groups.set(winner.prizeName, [winner]);
  }
  return [...groups].map(([prize, list]) => ({ prize, winners: list }));
}
