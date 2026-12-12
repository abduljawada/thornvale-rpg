import Phaser from 'phaser';

export type Fx =
  | { type: 'enemy-hit'; amount: number }
  | { type: 'player-hit'; amount: number }
  | { type: 'heal'; amount: number }
  | { type: 'enemy-defeated' }
  | { type: 'enemy-fled' };

/** A reply from combat Talk, shown as a speech bubble above the enemy in the world. */
export interface TalkBubble { id: string; text: string }

/** How an NPC feels after a conversation, so the scene can act it out. */
export interface NpcMood { id: string; mood: 'warm' | 'cold' | 'neutral' }

/** Event bus between React/store and Phaser scenes. */
export const bus = new Phaser.Events.EventEmitter();
