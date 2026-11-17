// Student levels. Experience (XP) = every star ever earned; spending stars in
// the reward shop never lowers the level.
export const LEVELS = [0, 100, 250, 450, 700, 1000, 1400, 1900];

export function levelInfo(xp) {
  let index = 0;
  while (index + 1 < LEVELS.length && xp >= LEVELS[index + 1]) index += 1;
  const from = LEVELS[index];
  const to = LEVELS[index + 1] ?? from + 500;
  return {
    level: index + 1,
    nameKey: `level${Math.min(index + 1, LEVELS.length)}`,
    from,
    to,
    progress: Math.min(1, (xp - from) / (to - from)),
    toNext: Math.max(0, to - xp),
  };
}
