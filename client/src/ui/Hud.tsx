import { mapName, npcName, questObjectiveText, questReady, questTitle, t, xpToNext } from '@rpg/shared';
import { useGame } from '../store.ts';
import { LangSwitch } from './Lang.tsx';

export function Bar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  return (
    <div className="bar">
      <div className="fill" style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: color }} />
      <span>{label} <bdi>{value}/{max}</bdi></span>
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
        <div className="hud-name"><bdi>{p.name}</bdi> <small>{t('ui.lv', { level: p.level })}</small></div>
        <Bar value={p.hp} max={p.maxHp} color="#e0445a" label={t('ui.hp')} />
        <Bar value={p.mp} max={p.maxMp} color="#4a8de0" label={t('ui.mp')} />
        <Bar value={p.xp} max={xpToNext(p.level)} color="#f2d46b" label={t('ui.xp')} />
        <div className="gold">● {t('ui.gold', { n: p.gold })}{(game.inspiration ?? 0) > 0 && <span className="insp" title={t('ui.inspiredTip')}> · {t('ui.inspired')}</span>}</div>
      </div>
      <div className="hud-right">
        <LangSwitch />
        <div className="panel map-name">{mapName(p.map)}<span className={`ai-dot ${ai.mode}`} title={ai.model ?? ai.mode}>{t(ai.mode === 'openai' ? 'ui.aiDot.openai' : ai.mode === 'mock' ? 'ui.aiDot.mock' : 'ui.aiDot.offline')}</span></div>
        {active.length > 0 && (
          <div className="panel tracker" onClick={() => setPanel('quests')}>
            {active.map((qs) => {
              const q = game.questDefs[qs.id];
              const ready = questReady(game, qs.id);
              return (
                <div key={qs.id} className={ready ? 'ready' : ''}>
                  <b>{questTitle(q)}</b>
                  <div>{ready ? t('ui.returnTo', { npc: npcName(q.giver) }) : questObjectiveText(q)}{q.objective.type === 'kill' && !ready ? ` (${qs.progress}/${q.objective.count})` : ''}{q.objective.type === 'collect' && !ready ? ` (${game.player.inventory[q.objective.item] ?? 0}/${q.objective.count})` : ''}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="hud-keys">
        <button className="primary" onClick={() => useGame.getState().openImprov()}>{t('ui.key.improvise')}</button>
        <button onClick={() => setPanel('inventory')}>{t('ui.key.bag')}</button>
        <button onClick={() => setPanel('quests')}>{t('ui.key.quests')}</button>
        <button onClick={() => setPanel('character')}>{t('ui.key.hero')}</button>
        <button onClick={() => setPanel('help')}>{t('ui.key.help')}</button>
        <button onClick={() => setPanel('menu')}>{t('ui.key.menu')}</button>
      </div>
    </>
  );
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((x) => <div key={x.id} className={`toast ${x.kind}`}>{x.text}</div>)}
    </div>
  );
}
