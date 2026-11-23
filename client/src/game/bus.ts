import Phaser from 'phaser';

export type Fx =
  | { type: 'enemy-hit'; amount: number }
  | { type: 'player-hit'; amount: number }
  | { type: 'heal'; amount: number }
  | { type: 'enemy-defeated' }
  | { type: 'enemy-fled' };

/** Event bus between React/store and Phaser scenes. */
export const bus = new Phaser.Events.EventEmitter();
