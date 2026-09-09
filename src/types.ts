export type GameState = 'PLAYING' | 'FAIL' | 'SUCCESS';

export interface Pin {
  id?: string;
  label: string;
}

export interface RotatingPin {
  angle: number; // in radians
  label: string;
  isNew?: boolean;
}

export interface FlyingPin {
  y: number;
  label: string;
}

export interface LevelConfig {
  level: number;
  speed: number;
  initialPins: number;
  queuePins: number;
  speedPattern?: 'CONSTANT' | 'VARIABLE' | 'ALTERNATING';
}
