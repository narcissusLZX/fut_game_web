import { randomInt } from 'node:crypto';

/** Randomised circle-method draw: each pair plays once per leg, with reversed venues. */
export function generateSchedule(entryIds, random = randomInt) {
  if (!Array.isArray(entryIds) || entryIds.length < 2 || new Set(entryIds).size !== entryIds.length) {
    throw new TypeError('At least two distinct entries are required');
  }
  const shuffled = [...entryIds];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  if (shuffled.length % 2) shuffled.push(null);
  const count = shuffled.length;
  const firstLeg = [];
  for (let round = 0; round < count - 1; round++) {
    for (let index = 0; index < count / 2; index++) {
      const a = shuffled[index];
      const b = shuffled[count - 1 - index];
      if (a === null || b === null) continue;
      const swap = (round + index) % 2 === 1;
      firstLeg.push({ round: round + 1, leg: 1, homeEntryId: swap ? b : a, awayEntryId: swap ? a : b });
    }
    shuffled.splice(1, 0, shuffled.pop());
  }
  return [
    ...firstLeg,
    ...firstLeg.map(({ round, homeEntryId, awayEntryId }) => ({
      round: round + count - 1, leg: 2, homeEntryId: awayEntryId, awayEntryId: homeEntryId,
    })),
  ];
}
