import { useEffect, useRef, useState } from 'react';
import * as E from '@rpg/shared';
import type { GameState, GmOp } from '@rpg/shared';
import { odds, useGame } from '../store.ts';
import { Bar } from './Hud.tsx';

/** HUD for in-world encounters: initiative, hero, log and actions. Targeting happens by clicking the map. */
export function EncounterUi() {
  const s = useGame();
  const [menu, setMenu] = useState<'main' | 'skill' | 'item' | 'throw' | 'talk'>('main');
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => { logRef.current?.scrollTo({ top: 1e9 }); }, [s.enc?.log]);
  if (!s.enc || !s.game) return null;
  const { enc, log, busy, rewards, intro } = s.enc;
  const p = s.game.player;
  const me = E.player(enc);
  const cur = E.current(enc);
  const mine = cur?.id === E.PLAYER && !enc.over && !busy;
  const foes = E.foes(enc);
  const dist = (u: E.Unit) => E.cheb(u.x, u.y, me.x, me.y);
  const adj = foes.filter((f) => dist(f) <= 1);
  const nearest = [...foes].sort((a, b) => dist(a) - dist(b))[0];
  const consumables = Object.entries(p.inventory).filter(([id, n]) => n > 0 && E.ITEMS[id]?.kind === 'consumable');
  const throwables = Object.entries(p.inventory).filter(([id, n]) => n > 0 && E.ITEMS[id]?.thrown);
  const back = () => setMenu('main');
  const tool = s.tool;
  const hint = !mine ? (enc.over ? '' : busy ? '…' : `${cur?.name ?? 'Enemy'} is acting…`)
    : tool?.kind === 'throw' ? `Click a tile within ${E.THROW_RANGE} to throw the ${E.ITEMS[tool.item].name.toLowerCase()}. [Esc] cancel`
    : tool?.kind === 'target' ? `Click where it should go (${E.VERB_NAMES[tool.verb] ?? tool.verb}). [Esc] cancel`
    : 'Click a blue tile to move, an adjacent enemy to attack, or an object to use it.';
  return (
    <>
      <div className="enc-top">
        <div className="panel init">
          <small>Round {enc.round}</small>
          {enc.order.map((id) => enc.units.find((u) => u.id === id)!).filter((u) => u && E.alive(u)).map((u) => (
            <span key={u.id} className={`${u.id === cur?.id ? 'cur' : ''} ${u.side}`}>{u.id === E.PLAYER ? 'You' : u.name}{u.side === 'enemy' ? ` ${u.hp}/${u.maxHp}` : ''}</span>
          ))}
        </div>
        {intro && <div className="panel narration">{intro}</div>}
      </div>
      <div className="enc-bar">
        <div className="enc-row">
          <div className="panel enc-hero">
            <b>{p.name}</b> <small>Lv {p.level}</small> {(s.game.inspiration ?? 0) > 0 && <span className="insp" title="Spend to reroll a failed Improvise check">★ Inspired</span>}
            <Bar value={p.hp} max={p.maxHp} color="#e0445a" label="HP" />
            <Bar value={p.mp} max={p.maxMp} color="#4a8de0" label="MP" />
            <div className="enc-hint">Move {enc.moveLeft} · Action {enc.acted ? 'used' : 'ready'} · Free {enc.interacted ? 'used' : 'ready'}</div>
            {Object.keys(me.statuses).length > 0 && <div className="enc-hint">{Object.entries(me.statuses).map(([k, v]) => `${k} (${v})`).join(', ')}</div>}
          </div>
          <div className="panel enc-log" ref={logRef}>
            {log.map((l, i) => <div key={i} className={`line ${l.from} ${l.kind ?? ''}`}>{l.text}</div>)}
          </div>
        </div>
        <div className="panel">
          {enc.over ? (
            <div className="result">
              <h3>{enc.over === 'win' ? 'Victory!' : enc.over === 'lose' ? 'Defeated…' : 'Escaped'}</h3>
              {rewards.map((r, i) => <div key={i} className={`line system ${r.kind}`}>{r.text}</div>)}
              <button className="primary" autoFocus onClick={s.endEncounter}>Continue</button>
            </div>
          ) : menu === 'main' ? (
            <>
              <div className="enc-hint">{hint}</div>
              <div className="enc-actions">
                <button disabled={!mine || enc.acted || !adj.length} onClick={() => s.encAct({ type: 'attack', target: adj[0].id })}>Attack{adj.length ? '' : ' (not adjacent)'}</button>
                <button disabled={!mine || enc.acted} onClick={() => setMenu('skill')}>Skills</button>
                <button disabled={!mine || enc.acted} onClick={() => setMenu('item')}>Items</button>
                <button disabled={!mine || enc.acted || !throwables.length} className={tool?.kind === 'throw' ? 'on' : ''} onClick={() => setMenu('throw')}>Throw</button>
                <button disabled={!mine || enc.acted} className="primary" onClick={() => s.openImprov()}>[F] Improvise</button>
                <button disabled={!mine || enc.acted || !nearest} onClick={() => setMenu('talk')}>Talk</button>
                <button disabled={!mine || enc.acted || enc.boss} onClick={() => s.encAct({ type: 'flee' })}>{enc.boss ? 'Flee (sealed)' : 'Flee'}</button>
                <button disabled={!mine} onClick={() => s.encAct({ type: 'end' })}>End turn</button>
              </div>
            </>
          ) : menu === 'skill' ? (
            <div className="enc-actions">
              {(Object.keys(E.SKILLS_DEF) as (keyof typeof E.SKILLS_DEF)[]).map((k) => (
                <button key={k} disabled={!mine || p.mp < E.SKILLS_DEF[k].mp || (k === 'power' && !adj.length)} onClick={() => { s.encAct({ type: 'skill', skill: k, target: adj[0]?.id }); back(); }}>
                  {E.SKILLS_DEF[k].name} <small>{E.SKILLS_DEF[k].mp} MP · {E.SKILLS_DEF[k].desc}</small>
                </button>
              ))}
              <button onClick={back}>Back</button>
            </div>
          ) : menu === 'item' ? (
            <div className="enc-actions">
              {consumables.length === 0 && <span className="muted">No usable items.</span>}
              {consumables.map(([id, n]) => <button key={id} disabled={!mine} onClick={() => { s.encAct({ type: 'item', item: id }); back(); }}>{E.ITEMS[id].name} ×{n}</button>)}
              <button onClick={back}>Back</button>
            </div>
          ) : menu === 'throw' ? (
            <div className="enc-actions">
              {throwables.map(([id, n]) => <button key={id} disabled={!mine} onClick={() => { s.setTool({ kind: 'throw', item: id }); back(); }}>{E.ITEMS[id].name} ×{n} <small>{E.ITEMS[id].tags?.join(', ')}</small></button>)}
              <button onClick={back}>Back</button>
            </div>
          ) : (
            <form className="talk" onSubmit={(e) => { e.preventDefault(); if (text.trim() && nearest) { s.encTalk(nearest.id, text); setText(''); back(); } }}>
              <div className="muted">Bargain, threaten, taunt {nearest?.name}… Uses your action.</div>
              <input autoFocus value={text} maxLength={200} placeholder={`Say something to ${nearest?.name}…`} onChange={(e) => setText(e.target.value)} />
              <div className="enc-actions">
                <button className="primary" disabled={!mine || !text.trim()}>Say</button>
                <button type="button" onClick={back}>Back</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}

/** Verbs for a clicked object, in and out of combat. */
export function PropMenu() {
  const { propMenu, game, mode, enc, interact, setTool, openPropMenu, openImprov } = useGame();
  if (!propMenu || !game) return null;
  const w = E.viewWorld(game, game.player.map);
  const pr = w.props[propMenu];
  if (!pr) return null;
  const def = E.PROP_KINDS[pr.kind];
  const st = E.propState(pr);
  const pos = mode === 'encounter' && enc ? E.player(enc.enc) : game.player;
  const reach = def.reach ?? 1;
  const inReach = E.cheb(pr.x, pr.y, pos.x, pos.y) <= reach;
  const busy = mode === 'encounter' && (!enc || enc.busy || E.current(enc.enc)?.id !== E.PLAYER);
  return (
    <div className="improv">
      <div className="panel">
        <b>{def.name}</b> <small className="muted">({pr.state})</small>
        <div className="muted">{def.desc} {st.tags.length > 0 && <small>[{st.tags.join(', ')}]</small>}</div>
        {!inReach && <div className="enc-hint">Out of reach — get within {reach} tile{reach > 1 ? 's' : ''}.</div>}
        <div className="enc-actions">
          {st.verbs.map((v) => (
            <button key={v} disabled={!inReach || busy || (mode === 'encounter' && (E.FREE_VERBS.has(v) ? enc!.enc.interacted : enc!.enc.acted))}
              onClick={() => (E.VERB_TARGET[v] ? setTool({ kind: 'target', prop: propMenu, verb: v }) : interact(propMenu, v))}>
              {E.VERB_NAMES[v] ?? v}{mode === 'encounter' && E.FREE_VERBS.has(v) ? ' (free)' : ''}
            </button>
          ))}
          <button onClick={() => openImprov(`Using the ${def.name.toLowerCase()}, I `)}>Improvise…</button>
          <button onClick={() => openPropMenu(null)}>Close</button>
        </div>
      </div>
    </div>
  );
}

function unitName(game: GameState, id: string) {
  const enc = useGame.getState().enc?.enc;
  if (id === E.PLAYER) return 'you';
  return enc?.units.find((u) => u.id === id)?.name ?? id;
}

export function describeOp(game: GameState, op: GmOp): string {
  const w = E.viewWorld(game, game.player.map);
  switch (op.op) {
    case 'move': return `Move to (${op.x}, ${op.y})`;
    case 'interact': return `${E.VERB_NAMES[op.verb] ?? op.verb} the ${(E.PROP_KINDS[w.props[op.prop]?.kind]?.name ?? op.prop).toLowerCase()}`;
    case 'throw': return `Throw the ${(E.ITEMS[op.item]?.name ?? op.item).toLowerCase()} at (${op.x}, ${op.y})`;
    case 'push': return `Shove ${unitName(game, op.target)} ${op.dist} tile${op.dist > 1 ? 's' : ''}`;
    case 'attack': return `Improvised strike on ${unitName(game, op.target)}${op.bonus ? ` (+${op.bonus} dmg)` : ''}`;
    case 'status': return `${unitName(game, op.target)}: ${op.status} for ${op.turns} turn${op.turns > 1 ? 's' : ''}`;
    case 'morale': return `Shake ${unitName(game, op.target)}'s nerve`;
  }
}

/** The Improvise flow: describe → GM plan + odds → roll → result. */
export function ImprovCard() {
  const { improv, game, improvAsk, improvConfirm, improvReroll, improvApply, closeImprov, openImprov, settings, setSettings } = useGame();
  const [text, setText] = useState(improv?.text ?? '');
  useEffect(() => { if (improv?.phase === 'input' && improv.text) setText(improv.text); }, [improv?.phase, improv?.text]);
  if (!improv || !game) return null;
  const plan = improv.plan;
  const ck = improv.check;
  const checkLine = ck && `${E.ABILITY_NAMES[ck.ability]}: rolled ${ck.dice.join(' & ')} ${ck.mod >= 0 ? '+' : ''}${ck.mod} = ${ck.total} vs DC ${ck.dc} — ${ck.nat === 20 ? 'critical success!' : ck.nat === 1 ? 'critical failure!' : ck.success ? 'success' : 'failure'}`;
  return (
    <div className="improv">
      <div className="panel plan-card">
        <b>Improvise</b> <small className="muted">Describe anything your hero tries. The GM reads the scene; the dice and the rules decide.</small>
        {(improv.phase === 'input' || improv.phase === 'thinking') && (
          <form onSubmit={(e) => { e.preventDefault(); improvAsk(text); }}>
            <textarea autoFocus value={text} maxLength={300} placeholder="e.g. I knock the torch into the oil under the skeleton" disabled={improv.phase === 'thinking'}
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); improvAsk(text); } }} />
            <div className="chips">{improv.suggestions.map((t) => <button type="button" key={t} onClick={() => setText(t)}>{t}</button>)}</div>
            {improv.error && <div className="dropped">{improv.error}</div>}
            <div className="enc-actions">
              <button className="primary" disabled={improv.phase === 'thinking' || !text.trim()}>{improv.phase === 'thinking' ? 'The GM considers…' : 'Ask the GM'}</button>
              <button type="button" onClick={closeImprov}>Cancel</button>
            </div>
          </form>
        )}
        {improv.phase === 'plan' && plan && (
          <>
            <div className="interp">“{improv.text}”</div>
            {!plan.feasible ? (
              <>
                <div>{plan.interpretation}</div>
                <div className="narr">{plan.reason ?? "That isn't possible here."}</div>
                <div className="enc-actions"><button className="primary" onClick={() => openImprov(improv.text)}>Try something else</button><button onClick={closeImprov}>Close</button></div>
              </>
            ) : (
              <>
                <div>{plan.interpretation}</div>
                {plan.check ? (
                  <div className="odds">
                    {E.ABILITY_NAMES[plan.check.ability]} DC {plan.dc}{plan.check.advantage ? ' · advantage' : ''} — {Math.round(odds(E.checkMod(game, plan.check.ability), plan.dc, !!plan.check.advantage) * 100)}%
                    {plan.check.why && <small className="muted"> ({plan.check.why})</small>}
                  </div>
                ) : <div className="odds">No roll needed</div>}
                {plan.repeats > 0 && <div className="enc-hint">They've seen this trick before (+{3 * plan.repeats} DC).</div>}
                <div>On success:</div>
                <ul>{plan.on_success.map((o, i) => <li key={i}>{describeOp(game, o)}</li>)}</ul>
                {plan.check && <><div>On failure:</div><ul>{plan.on_failure.length ? plan.on_failure.map((o, i) => <li key={i}>{describeOp(game, o)}</li>) : <li>nothing happens (your action is spent)</li>}</ul></>}
                {plan.dropped.length > 0 && <div className="dropped">Not allowed: {plan.dropped.join('; ')}</div>}
                {improv.error && <div className="dropped">{improv.error}</div>}
                <div className="enc-actions">
                  <button className="primary" autoFocus onClick={improvConfirm}>{plan.check ? 'Roll!' : 'Do it'}</button>
                  <button onClick={() => openImprov(improv.text)}>Rephrase</button>
                  <button onClick={closeImprov}>Cancel</button>
                </div>
                <label className="enc-hint"><input type="checkbox" checked={settings.confirmImprov} onChange={(e) => setSettings({ confirmImprov: e.target.checked })} /> Always show the plan before rolling</label>
              </>
            )}
          </>
        )}
        {improv.phase === 'rolling' && <div className="odds">Rolling…</div>}
        {improv.phase === 'rolled' && (
          <>
            <div className="odds">{checkLine}</div>
            <div className="enc-actions">
              <button className="primary" onClick={improvReroll}>★ Spend Inspiration to reroll</button>
              <button onClick={improvApply}>Accept failure</button>
            </div>
          </>
        )}
        {improv.phase === 'done' && (
          <>
            <div className="interp">“{improv.text}”</div>
            {checkLine && <div className="odds">{checkLine}</div>}
            {improv.narration && <div className="narr">{improv.narration}</div>}
            <div className="enc-actions"><button className="primary" autoFocus onClick={closeImprov}>OK</button></div>
          </>
        )}
      </div>
    </div>
  );
}
