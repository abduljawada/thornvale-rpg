import { useEffect, useRef, useState } from 'react';
import * as E from '@rpg/shared';
import { t } from '@rpg/shared';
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
  const state = (used: boolean) => t(used ? 'ui.enc.used' : 'ui.enc.readyState');
  const hint = !mine ? (enc.over ? '' : busy ? '…' : t('ui.enc.acting', { name: cur?.name ?? t('ui.enc.enemy') }))
    : tool?.kind === 'throw' ? t('ui.enc.hintThrow', { range: E.THROW_RANGE, item: E.itemDef(tool.item) })
    : tool?.kind === 'target' ? t('ui.enc.hintTarget', { verb: E.verbName(tool.verb) })
    : t('ui.enc.hint');
  return (
    <>
      <div className="enc-top">
        <div className="panel init">
          <small>{t('ui.enc.round', { n: enc.round })}</small>
          {enc.order.map((id) => enc.units.find((u) => u.id === id)!).filter((u) => u && E.alive(u)).map((u) => (
            <span key={u.id} className={`${u.id === cur?.id ? 'cur' : ''} ${u.side}`}>{u.id === E.PLAYER ? t('ui.enc.you') : u.name}{u.side === 'enemy' ? <> <bdi>{u.hp}/{u.maxHp}</bdi></> : ''}</span>
          ))}
        </div>
        {intro && <div className="panel narration" dir="auto">{intro}</div>}
      </div>
      <div className="enc-bar">
        <div className="enc-row">
          <div className="panel enc-hero">
            <b><bdi>{p.name}</bdi></b> <small>{t('ui.lv', { level: p.level })}</small> {(s.game.inspiration ?? 0) > 0 && <span className="insp" title={t('ui.inspiredTip')}>{t('ui.inspired')}</span>}
            <Bar value={p.hp} max={p.maxHp} color="#e0445a" label={t('ui.hp')} />
            <Bar value={p.mp} max={p.maxMp} color="#4a8de0" label={t('ui.mp')} />
            <div className="enc-hint">{t('ui.enc.status', { move: enc.moveLeft, action: state(enc.acted), free: state(enc.interacted) })}</div>
            {Object.keys(me.statuses).length > 0 && <div className="enc-hint">{Object.entries(me.statuses).map(([k, v]) => `${E.statusName(k)} (${v})`).join(E.getLang() === 'ar' ? '، ' : ', ')}</div>}
          </div>
          <div className="panel enc-log" ref={logRef}>
            {log.map((l, i) => <div key={i} className={`line ${l.from} ${l.kind ?? ''}`} dir="auto">{l.text}</div>)}
          </div>
        </div>
        <div className="panel">
          {enc.over ? (
            <div className="result">
              <h3>{t(enc.over === 'win' ? 'ui.enc.victory' : enc.over === 'lose' ? 'ui.enc.defeated' : 'ui.enc.escaped')}</h3>
              {rewards.map((r, i) => <div key={i} className={`line system ${r.kind}`}>{r.text}</div>)}
              <button className="primary" autoFocus onClick={s.endEncounter}>{t('ui.continueBtn')}</button>
            </div>
          ) : menu === 'main' ? (
            <>
              <div className="enc-hint">{hint}</div>
              <div className="enc-actions">
                <button disabled={!mine || enc.acted || !adj.length} onClick={() => s.encAct({ type: 'attack', target: adj[0].id })}>{t('ui.enc.attack')}{adj.length ? '' : t('ui.enc.notAdjacent')}</button>
                <button disabled={!mine || enc.acted} onClick={() => setMenu('skill')}>{t('ui.enc.skills')}</button>
                <button disabled={!mine || enc.acted} onClick={() => setMenu('item')}>{t('ui.enc.items')}</button>
                <button disabled={!mine || enc.acted || !throwables.length} className={tool?.kind === 'throw' ? 'on' : ''} onClick={() => setMenu('throw')}>{t('ui.enc.throw')}</button>
                <button disabled={!mine || enc.acted} className="primary" onClick={() => s.openImprov()}>{t('ui.key.improvise')}</button>
                <button disabled={!mine || enc.acted || !nearest} onClick={() => setMenu('talk')}>{t('ui.enc.talk')}</button>
                <button disabled={!mine || enc.acted || enc.boss} onClick={() => s.encAct({ type: 'flee' })}>{t(enc.boss ? 'ui.enc.fleeSealed' : 'ui.enc.flee')}</button>
                <button disabled={!mine} onClick={() => s.encAct({ type: 'end' })}>{t('ui.enc.endTurn')}</button>
              </div>
            </>
          ) : menu === 'skill' ? (
            <div className="enc-actions">
              {(Object.keys(E.SKILLS_DEF) as (keyof typeof E.SKILLS_DEF)[]).map((k) => (
                <button key={k} disabled={!mine || p.mp < E.SKILLS_DEF[k].mp || (k === 'power' && !adj.length)} onClick={() => { s.encAct({ type: 'skill', skill: k, target: adj[0]?.id }); back(); }}>
                  {E.skillName(k)} <small>{t('ui.mp.cost', { n: E.SKILLS_DEF[k].mp })} · {E.skillDesc(k)}</small>
                </button>
              ))}
              <button onClick={back}>{t('ui.back')}</button>
            </div>
          ) : menu === 'item' ? (
            <div className="enc-actions">
              {consumables.length === 0 && <span className="muted">{t('ui.enc.noItems')}</span>}
              {consumables.map(([id, n]) => <button key={id} disabled={!mine} onClick={() => { s.encAct({ type: 'item', item: id }); back(); }}>{E.itemName(id)} ×{n}</button>)}
              <button onClick={back}>{t('ui.back')}</button>
            </div>
          ) : menu === 'throw' ? (
            <div className="enc-actions">
              {throwables.map(([id, n]) => <button key={id} disabled={!mine} onClick={() => { s.setTool({ kind: 'throw', item: id }); back(); }}>{E.itemName(id)} ×{n} <small>{E.ITEMS[id].tags?.map((x) => E.tagName(x)).join(E.getLang() === 'ar' ? '، ' : ', ')}</small></button>)}
              <button onClick={back}>{t('ui.back')}</button>
            </div>
          ) : (
            <form className="talk" onSubmit={(e) => { e.preventDefault(); if (text.trim() && nearest) { s.encTalk(nearest.id, text); setText(''); back(); } }}>
              <div className="muted">{t('ui.enc.talkHint', { name: nearest?.name })}</div>
              <input autoFocus value={text} maxLength={200} dir="auto" placeholder={t('ui.enc.talkPlaceholder', { name: nearest?.name })} onChange={(e) => setText(e.target.value)} />
              <div className="enc-actions">
                <button className="primary" disabled={!mine || !text.trim()}>{t('ui.say')}</button>
                <button type="button" onClick={back}>{t('ui.back')}</button>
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
  const sep = E.getLang() === 'ar' ? '، ' : ', ';
  return (
    <div className="improv">
      <div className="panel">
        <b>{E.propName(pr.kind)}</b> <small className="muted">({E.propStateName(pr.state)})</small>
        <div className="muted">{E.propDesc(pr.kind)} {st.tags.length > 0 && <small>[{st.tags.map((x) => E.tagName(x)).join(sep)}]</small>}</div>
        {!inReach && <div className="enc-hint">{t('ui.prop.outOfReach', { n: reach })}</div>}
        <div className="enc-actions">
          {st.verbs.map((v) => (
            <button key={v} disabled={!inReach || busy || (mode === 'encounter' && (E.FREE_VERBS.has(v) ? enc!.enc.interacted : enc!.enc.acted))}
              onClick={() => (E.VERB_TARGET[v] ? setTool({ kind: 'target', prop: propMenu, verb: v }) : interact(propMenu, v))}>
              {E.verbName(v)}{mode === 'encounter' && E.FREE_VERBS.has(v) ? t('ui.prop.free') : ''}
            </button>
          ))}
          <button onClick={() => openImprov(t('ui.prop.improvisePrefix', { prop: E.propName(pr.kind).toLowerCase() }))}>{t('ui.prop.improvise')}</button>
          <button onClick={() => openPropMenu(null)}>{t('ui.close')}</button>
        </div>
      </div>
    </div>
  );
}

function unitName(game: GameState, id: string) {
  const enc = useGame.getState().enc?.enc;
  if (id === E.PLAYER) return t('gm.you');
  return enc?.units.find((u) => u.id === id)?.name ?? id;
}

export function describeOp(game: GameState, op: GmOp): string {
  const w = E.viewWorld(game, game.player.map);
  switch (op.op) {
    case 'move': return t('gm.op.move', { x: op.x, y: op.y });
    case 'interact': {
      const kind = w.props[op.prop]?.kind;
      return t('gm.op.interact', { verb: E.verbName(op.verb), prop: (kind ? E.propName(kind) : op.prop).toLowerCase() });
    }
    case 'throw': return t('gm.op.throw', { item: E.itemDef(op.item), x: op.x, y: op.y });
    case 'push': return t('gm.op.push', { target: unitName(game, op.target), n: op.dist });
    case 'attack': return op.bonus ? t('gm.op.attackBonus', { target: unitName(game, op.target), bonus: op.bonus }) : t('gm.op.attack', { target: unitName(game, op.target) });
    case 'status': return t('gm.op.status', { target: unitName(game, op.target), status: E.statusName(op.status), n: op.turns });
    case 'morale': return t('gm.op.morale', { target: unitName(game, op.target) });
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
  const checkLine = ck && t('ui.imp.checkLine', {
    ability: E.abilityName(ck.ability), dice: ck.dice.join(t('ui.imp.diceJoin')), mod: E.signed(ck.mod), total: ck.total, dc: ck.dc,
    result: t(ck.nat === 20 ? 'ui.imp.critSuccess' : ck.nat === 1 ? 'ui.imp.critFail' : ck.success ? 'check.success' : 'check.failure'),
  });
  return (
    <div className="improv">
      <div className="panel plan-card">
        <b>{t('ui.imp.title')}</b> <small className="muted">{t('ui.imp.sub')}</small>
        {(improv.phase === 'input' || improv.phase === 'thinking') && (
          <form onSubmit={(e) => { e.preventDefault(); improvAsk(text); }}>
            <textarea autoFocus value={text} maxLength={300} dir="auto" placeholder={t('ui.imp.placeholder')} disabled={improv.phase === 'thinking'}
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); improvAsk(text); } }} />
            <div className="chips">{improv.suggestions.map((x) => <button type="button" key={x} onClick={() => setText(x)}>{x}</button>)}</div>
            {improv.error && <div className="dropped">{improv.error}</div>}
            <div className="enc-actions">
              <button className="primary" disabled={improv.phase === 'thinking' || !text.trim()}>{t(improv.phase === 'thinking' ? 'ui.imp.considers' : 'ui.imp.ask')}</button>
              <button type="button" onClick={closeImprov}>{t('ui.cancel')}</button>
            </div>
          </form>
        )}
        {improv.phase === 'plan' && plan && (
          <>
            <div className="interp" dir="auto">“{improv.text}”</div>
            {!plan.feasible ? (
              <>
                <div dir="auto">{plan.interpretation}</div>
                <div className="narr" dir="auto">{plan.reason ?? t('ui.imp.impossible')}</div>
                <div className="enc-actions"><button className="primary" onClick={() => openImprov(improv.text)}>{t('ui.imp.trySomething')}</button><button onClick={closeImprov}>{t('ui.close')}</button></div>
              </>
            ) : (
              <>
                <div dir="auto">{plan.interpretation}</div>
                {plan.check ? (
                  <div className="odds">
                    {E.abilityName(plan.check.ability)} {t('ui.imp.dc', { dc: plan.dc })}{plan.check.advantage ? t('ui.imp.advantage') : ''} — <bdi>{Math.round(odds(E.checkMod(game, plan.check.ability), plan.dc, !!plan.check.advantage) * 100)}%</bdi>
                    {plan.check.why && <small className="muted" dir="auto"> ({plan.check.why})</small>}
                  </div>
                ) : <div className="odds">{t('ui.imp.noRoll')}</div>}
                {plan.repeats > 0 && <div className="enc-hint">{t('ui.imp.seenTrick', { n: 3 * plan.repeats })}</div>}
                <div>{t('ui.imp.onSuccess')}</div>
                <ul>{plan.on_success.map((o, i) => <li key={i}>{describeOp(game, o)}</li>)}</ul>
                {plan.check && <><div>{t('ui.imp.onFailure')}</div><ul>{plan.on_failure.length ? plan.on_failure.map((o, i) => <li key={i}>{describeOp(game, o)}</li>) : <li>{t('ui.imp.nothingHappens')}</li>}</ul></>}
                {plan.dropped.length > 0 && <div className="dropped">{t('ui.imp.notAllowed', { list: plan.dropped.join('; ') })}</div>}
                {improv.error && <div className="dropped">{improv.error}</div>}
                <div className="enc-actions">
                  <button className="primary" autoFocus onClick={improvConfirm}>{t(plan.check ? 'ui.imp.roll' : 'ui.imp.doIt')}</button>
                  <button onClick={() => openImprov(improv.text)}>{t('ui.imp.rephrase')}</button>
                  <button onClick={closeImprov}>{t('ui.cancel')}</button>
                </div>
                <label className="enc-hint"><input type="checkbox" checked={settings.confirmImprov} onChange={(e) => setSettings({ confirmImprov: e.target.checked })} /> {t('ui.imp.showPlan')}</label>
              </>
            )}
          </>
        )}
        {improv.phase === 'rolling' && <div className="odds">{t('ui.imp.rolling')}</div>}
        {improv.phase === 'rolled' && (
          <>
            <div className="odds">{checkLine}</div>
            <div className="enc-actions">
              <button className="primary" onClick={improvReroll}>{t('ui.imp.spendInsp')}</button>
              <button onClick={improvApply}>{t('ui.imp.accept')}</button>
            </div>
          </>
        )}
        {improv.phase === 'done' && (
          <>
            <div className="interp" dir="auto">“{improv.text}”</div>
            {checkLine && <div className="odds">{checkLine}</div>}
            {improv.narration && <div className="narr" dir="auto">{improv.narration}</div>}
            <div className="enc-actions"><button className="primary" autoFocus onClick={closeImprov}>{t('ui.ok')}</button></div>
          </>
        )}
      </div>
    </div>
  );
}
