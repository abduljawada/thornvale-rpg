import { useEffect, useState } from 'react';
import { useGame } from '../store.ts';
import { BattleUi } from './Battle.tsx';
import { Dialogue } from './Dialogue.tsx';
import { GameCanvas } from './GameCanvas.tsx';
import { Hud, Toasts } from './Hud.tsx';
import { Panels } from './Panels.tsx';

function Title() {
  const { newGame, load, saves, ai } = useGame();
  const [name, setName] = useState('');
  const list = saves().filter((s) => s.label);
  return (
    <div className="title">
      <div className="title-card">
        <h1>Thornvale</h1>
        <p className="tag">A 2D RPG where every villager is alive.</p>
        <form onSubmit={(e) => { e.preventDefault(); newGame(name); }}>
          <input autoFocus placeholder="Your hero's name" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          <button className="primary" type="submit">New Game</button>
        </form>
        {list.length > 0 && (
          <div className="saves">
            {list.map((s) => <button key={s.slot} onClick={() => load(s.slot)}>{s.slot === 'auto' ? 'Continue' : `Slot ${s.slot}`} <small>{s.label}</small></button>)}
          </div>
        )}
        <p className={`ai-badge ${ai.mode}`}>{ai.mode === 'openai' ? `AI: OpenAI ${ai.model}` : ai.mode === 'mock' ? 'AI: offline mock (set OPENAI_API_KEY for real AI)' : 'Server offline'}</p>
      </div>
    </div>
  );
}

function Victory() {
  const { game, dismissVictory } = useGame();
  return (
    <div className="modal-bg">
      <div className="panel victory">
        <h2>Thornvale is saved!</h2>
        <p>The Hollow King is gone and the cold wind has stopped. The villagers will tell stories of {game?.player.name} for generations.</p>
        <p>Level {game?.player.level} · {game?.player.gold} gold · {Object.values(game?.quests ?? {}).filter((q) => q.status === 'done').length} quests completed</p>
        <button className="primary" onClick={dismissVictory}>Keep exploring</button>
      </div>
    </div>
  );
}

export function App() {
  const s = useGame();
  useEffect(() => { s.init(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useGame.getState();
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (st.mode === 'title' || st.mode === 'battle') return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (st.panel === 'shop') st.setPanel(null);
        else if (st.mode === 'dialogue') st.closeDialogue();
        else st.setPanel(st.panel ? null : 'menu');
      } else if (st.mode === 'explore') {
        const map: Record<string, any> = { i: 'inventory', q: 'quests', c: 'character', h: 'help' };
        if (map[k]) st.setPanel(st.panel === map[k] ? null : map[k]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (s.mode === 'title' || !s.game) return <Title />;
  return (
    <div className="app">
      <GameCanvas key={s.game.createdAt} />
      {s.mode !== 'battle' && <Hud />}
      {s.mode === 'dialogue' && <Dialogue />}
      {s.mode === 'battle' && <BattleUi />}
      <Panels />
      <Toasts />
      {s.victory && <Victory />}
    </div>
  );
}
