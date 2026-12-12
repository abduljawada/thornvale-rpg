import * as E from '@rpg/shared';
import type { GameState, MsgKey } from '@rpg/shared';

const pick = <T,>(arr: T[], seed: number): T => arr[Math.abs(seed) % arr.length];

/** A villager's first line to a stranger, by what they do all day. */
const ROLE_BARK: Partial<Record<string, MsgKey>> = {
  elder: 'bark.role.elder',
  shop: 'bark.role.shop',
  guard: 'bark.role.guard',
  herbalist: 'bark.role.herbalist',
  bandit: 'bark.role.bandit',
};

const IDLE: MsgKey[] = ['bark.idle.0', 'bark.idle.1', 'bark.idle.2'];

/**
 * What an NPC mutters when the hero walks past. World state wins over personality:
 * a wounded hero or a fallen King is noticed before any small talk.
 */
export function barkLine(npcId: string, g: GameState, seed = Date.now()): string {
  const ns = g.npcs[npcId];
  const rel = ns?.relationship ?? 0;
  if (g.player.hp <= g.player.maxHp * 0.35) return E.t('bark.hurt');
  if (g.flags['game:won']) return E.t('bark.won');
  if (rel <= -3) return E.t('bark.hostile');
  if (rel >= 3) return E.t('bark.friend');
  if (!ns?.history.length) {
    const key = ROLE_BARK[E.NPCS[npcId]?.role];
    if (key) return E.t(key);
  }
  return E.t(pick(IDLE, seed));
}

/** A short exchange between two villagers: [first speaker's line, reply]. */
export function chatterLines(a: string, b: string, seed = Date.now()): [string, string] {
  const pair = Math.abs(seed) % 3;
  return [
    E.t(`chat.${pair}.a` as MsgKey, { b: E.npcName(b) }),
    E.t(`chat.${pair}.b` as MsgKey, { a: E.npcName(a) }),
  ];
}
