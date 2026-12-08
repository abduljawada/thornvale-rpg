import Phaser from 'phaser';

export type Fx =
  | { type: 'enemy-hit'; amount: number }
  | { type: 'player-hit'; amount: number }
  | { type: 'heal'; amount: number }
  | { type: 'enemy-defeated' }
  | { type: 'enemy-fled' };

/** A reply from combat Talk, shown as a speech bubble above the enemy in the world. */
export interface TalkBubble { id: string; text: string }

/** Event bus between React/store and Phaser scenes. */
export const bus = new Phaser.Events.EventEmitter();
