export function selectBarLevels(frequencyData, barCount) {
  const count = Math.max(1, Math.floor(barCount) || 1);
  if (!frequencyData || frequencyData.length === 0) {
    return new Array(count).fill(0);
  }

  const usableBins = Math.max(1, Math.floor(frequencyData.length * 0.72));
  const levels = [];
  for (let index = 0; index < count; index += 1) {
    const t = count === 1 ? 0 : index / (count - 1);
    const bin = Math.min(
      frequencyData.length - 1,
      Math.floor(Math.pow(t, 1.5) * usableBins),
    );
    levels.push(Math.min(1, Math.max(0, frequencyData[bin] / 255)));
  }
  return levels;
}

export function smoothLevels(previous, targets, attack = 0.55, release = 0.16) {
  return targets.map((target, index) => {
    const current = previous?.[index] || 0;
    return current + (target - current) * (target > current ? attack : release);
  });
}
