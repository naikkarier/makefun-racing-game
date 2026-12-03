// Seeded random numbers. A fixed seed makes rival mistakes, smoke puffs and the
// staged screenshot scenes repeat exactly, run after run.

export function makeSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  function nextRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  }
  function randomBetween(low, high) {
    return low + nextRandom() * (high - low);
  }
  function randomChance(probability) {
    return nextRandom() < probability;
  }
  function randomPick(list) {
    return list[Math.floor(nextRandom() * list.length) % list.length];
  }
  return { nextRandom, randomBetween, randomChance, randomPick };
}

export function seedFromText(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
