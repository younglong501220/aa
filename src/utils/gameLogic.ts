import { LevelConfig, RotatingPin } from '../types';

export function getLevelConfig(level: number): LevelConfig {
  const baseSpeed = 0.018 + Math.min(level * 0.0018, 0.038);
  // Alternate rotation direction in interesting patterns
  const direction = (level % 3 === 0 || level % 7 === 0) ? -1 : 1;
  const initialCount = Math.min(2 + Math.floor(level / 2), 8);
  const queueCount = 6 + Math.floor(level * 1.15);

  return {
    level,
    speed: baseSpeed * direction,
    initialPins: initialCount,
    queuePins: queueCount,
  };
}

export function createInitialRotatingPins(count: number): RotatingPin[] {
  const pins: RotatingPin[] = [];
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i++) {
    pins.push({
      angle: i * step,
      label: '',
    });
  }
  return pins;
}

export function createQueuePins(count: number): { label: string }[] {
  const queue: { label: string }[] = [];
  // Number countdown from count down to 1
  for (let i = count; i >= 1; i--) {
    queue.push({
      label: i.toString(),
    });
  }
  return queue;
}

export function getAngleDiff(a1: number, a2: number): number {
  const diff = Math.abs(a1 - a2) % (Math.PI * 2);
  return diff > Math.PI ? Math.PI * 2 - diff : diff;
}
