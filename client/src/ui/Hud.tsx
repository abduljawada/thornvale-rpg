import { MAPS, NPCS, questObjectiveText, questReady, xpToNext } from '@rpg/shared';
import { useGame } from '../store.ts';

export function Bar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  return (
    <div className="bar">
      <div className="fill" style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: color }} />
      <span>{label} {value}/{max}</span>
    </div>
  );
}

export function Hud() {
  const { game, ai, setPanel } = useGame();
  if (!game) return null;
  const p = game.player;
  const active = Object.values(game.quests).filter((q) => q.status === 'active');
  return (
    <>
      <div className="hud panel">
        <div className="hud-name">{p.name} <small>Lv {p.level}</small></div>
        <Bar value={p.hp} max={p.maxHp} color="#e0445a" label="HP" />
        <Bar value={p.mp} max={p.maxMp} color="#4a8de0" label="MP" />
        <Bar value={p.xp} max={xpToNext(p.level)} color="#f2d46b" label="XP" />
        <div className="gold">● {p.gold} gold{(game.inspiration ?? 0) > 0 && <span className="insp" title="Spend to reroll a failed Improvise check"> · ★ Inspired</span>}</div>
      </div>
      <div className="hud-right">
        <div className="panel map-name">{MAPS[p.map].name}<span className={`ai-dot ${ai.mode}`} title={ai.model ?? ai.mode}>{ai.mode === 'openai' ? 'AI' : ai.mode === 'mock' ? 'MOCK' : 'OFF'}</span></div>
        {active.length > 0 && (
          <div className="panel tracker" onClick={() => setPanel('quests')}>
            {active.map((qs) => {
              const q = game.questDefs[qs.id];
              const ready = questReady(game, qs.id);
              return (
                <div key={qs.id} className={ready ? 'ready' : ''}>
                  <b>{q.title}</b>
                  <div>{ready ? `Return to ${NPCS[q.giver].name}` : questObjectiveText(q)}{q.objective.type === 'kill' && !ready ? ` (${qs.progress}/${q.objective.count})` : ''}{q.objective.type === 'collect' && !ready ? ` (${game.player.inventory[q.objective.item] ?? 0}/${q.objective.count})` : ''}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="hud-keys">
        <button className="primary" onClick={() => useGame.getState().openImprov()}>[F] Improvise</button>
        <button onClick={() => setPanel('inventory')}>[I] Bag</button>
        <button onClick={() => setPanel('quests')}>[Q] Quests</button>
        <button onClick={() => setPanel('character')}>[C] Hero</button>
        <button onClick={() => setPanel('help')}>[H] Help</button>
        <button onClick={() => setPanel('menu')}>[Esc] Menu</button>
      </div>
    </>
  );
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
    </div>
  );
}
