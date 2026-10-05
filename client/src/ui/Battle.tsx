import { useEffect, useRef, useState } from 'react';
import { ENEMIES, ITEMS, SKILLS } from '@rpg/shared';
import { useGame } from '../store.ts';
import { Bar } from './Hud.tsx';

export function BattleUi() {
  const { battle, game, battleMove, battleTalk, endBattle } = useGame();
  const [menu, setMenu] = useState<'main' | 'skill' | 'item' | 'talk'>('main');
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => { logRef.current?.scrollTo({ top: 1e9 }); }, [battle?.log]);
  if (!battle || !game) return null;
  const b = battle.battle;
  const p = game.player;
  const boss = ENEMIES[b.enemyId].boss;
  const consumables = Object.entries(p.inventory).filter(([id]) => ITEMS[id]?.kind === 'consumable');
  const busy = battle.busy;
  return (
    <div className="battle">
      <div className="battle-top">
        <div className="panel enemy-card">
          <b>{b.name}</b>{boss && <span className="boss">BOSS</span>}
          <Bar value={b.hp} max={b.maxHp} color="#e0445a" label="HP" />
        </div>
        {battle.intro && <div className="panel narration">{battle.intro}</div>}
      </div>
      <div className="battle-bottom">
        <div className="panel hero-card">
          <b>{p.name}</b> <small>Lv {p.level}</small>
          <Bar value={p.hp} max={p.maxHp} color="#e0445a" label="HP" />
          <Bar value={p.mp} max={p.maxMp} color="#4a8de0" label="MP" />
        </div>
        <div className="panel battle-log" ref={logRef}>
          {battle.log.map((l, i) => <div key={i} className={`line ${l.from} ${l.kind ?? ''}`}>{l.text}</div>)}
        </div>
        <div className="panel battle-menu">
          {b.over ? (
            <div className="result">
              <h3>{b.over === 'win' ? 'Victory!' : b.over === 'lose' ? 'Defeated…' : b.over === 'spared' ? 'Enemy surrendered' : 'Escaped'}</h3>
              {battle.rewards.map((r, i) => <div key={i} className={`line system ${r.kind}`}>{r.text}</div>)}
              <button className="primary" autoFocus onClick={endBattle}>Continue</button>
            </div>
          ) : menu === 'main' ? (
            <div className="grid2">
              <button disabled={busy} onClick={() => battleMove({ type: 'attack' })}>Attack</button>
              <button disabled={busy} onClick={() => setMenu('skill')}>Skills</button>
              <button disabled={busy} onClick={() => setMenu('item')}>Items</button>
              <button disabled={busy} onClick={() => setMenu('talk')}>Talk</button>
              <button disabled={busy} onClick={() => battleMove({ type: 'defend' })}>Defend</button>
              <button disabled={busy || boss} onClick={() => battleMove({ type: 'flee' })}>Flee</button>
            </div>
          ) : menu === 'skill' ? (
            <div className="grid2">
              {(Object.keys(SKILLS) as (keyof typeof SKILLS)[]).map((k) => (
                <button key={k} disabled={busy || p.mp < SKILLS[k].mp} onClick={() => { battleMove({ type: 'skill', skill: k }); setMenu('main'); }}>
                  {SKILLS[k].name} <small>{SKILLS[k].mp} MP · {SKILLS[k].desc}</small>
                </button>
              ))}
              <button onClick={() => setMenu('main')}>Back</button>
            </div>
          ) : menu === 'item' ? (
            <div className="grid2">
              {consumables.length === 0 && <div className="muted">No usable items.</div>}
              {consumables.map(([id, n]) => (
                <button key={id} disabled={busy} onClick={() => { battleMove({ type: 'item', item: id }); setMenu('main'); }}>{ITEMS[id].name} ×{n} <small>{ITEMS[id].desc}</small></button>
              ))}
              <button onClick={() => setMenu('main')}>Back</button>
            </div>
          ) : (
            <form className="talk" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { battleTalk(text); setText(''); setMenu('main'); } }}>
              <div className="muted">Bargain, threaten, taunt… Uses your turn. The AI decides the effect, the dice decide success.</div>
              <input autoFocus value={text} maxLength={200} placeholder={`Say something to ${b.name}…`} onChange={(e) => setText(e.target.value)} />
              <div className="grid2">
                <button className="primary" disabled={busy || !text.trim()}>Say</button>
                <button type="button" onClick={() => setMenu('main')}>Back</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
