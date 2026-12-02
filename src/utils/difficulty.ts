export const DIFFICULTY_PRESETS = [
  { value: 1100, label: 'Kolay' },
  { value: 1500, label: 'Orta' },
  { value: 1900, label: 'Zor' },
  { value: 2200, label: 'Usta' },
] as const;

export function getDifficultyLabel(difficulty: number): string {
  if (difficulty <= 1250) return 'Kolay';
  if (difficulty <= 1650) return 'Orta';
  if (difficulty <= 2050) return 'Zor';
  return 'Usta';
}

export function snapDifficultyPreset(difficulty: number): number {
  let closest: number = DIFFICULTY_PRESETS[1].value;
  let minDiff = Infinity;
  for (const preset of DIFFICULTY_PRESETS) {
    const diff = Math.abs(preset.value - difficulty);
    if (diff < minDiff) {
      minDiff = diff;
      closest = preset.value;
    }
  }
  return closest;
}
