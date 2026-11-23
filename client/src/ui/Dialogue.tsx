import { useEffect, useRef, useState } from 'react';
import { NPCS } from '@rpg/shared';
import { portraitUrl } from '../game/textures.ts';
import { useGame } from '../store.ts';

export function Dialogue() {
  const { dialogue, game, say, closeDialogue, setPanel, rest, ai } = useGame();
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { logRef.current?.scrollTo({ top: 1e9 }); }, [dialogue?.lines]);
  useEffect(() => { if (!dialogue?.streaming) inputRef.current?.focus(); }, [dialogue?.streaming]);
  if (!dialogue || !game) return null;
  const npc = NPCS[dialogue.npcId];
  const rel = game.npcs[npc.id].relationship;
  const send = (t: string) => { if (!t.trim() || dialogue.streaming) return; say(t); setText(''); };
  return (
    <div className="dialogue panel">
      <div className="dlg-head">
        <img className="portrait" src={portraitUrl(npc.id)} alt="" />
        <div>
          <div className="dlg-name">{npc.name}</div>
          <div className="dlg-title">{npc.title}</div>
          <div className="rel" title={`Relationship ${rel}`}>
            {Array.from({ length: 10 }, (_, i) => <span key={i} className={i < Math.round((rel + 10) / 2) ? 'on' : ''}>♥</span>)}
          </div>
        </div>
        <div className="dlg-actions">
          {npc.shop && <button onClick={() => setPanel('shop')}>Trade</button>}
          {npc.restCost !== undefined && <button onClick={rest}>Rest ({npc.restCost}g)</button>}
          <button onClick={closeDialogue}>Leave [Esc]</button>
        </div>
      </div>
      <div className="dlg-log" ref={logRef}>
        {dialogue.lines.map((l, i) => (
          <div key={i} className={`line ${l.from} ${l.kind ?? ''}`}>
            {l.from === 'npc' && <b>{npc.name}: </b>}
            {l.from === 'player' && <b>{game.player.name}: </b>}
            {l.text || <span className="thinking">…</span>}
          </div>
        ))}
      </div>
      <div className="suggestions">
        {dialogue.suggestions.map((s) => <button key={s} disabled={dialogue.streaming} onClick={() => send(s)}>{s}</button>)}
      </div>
      <form className="dlg-input" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input ref={inputRef} value={text} maxLength={300} disabled={dialogue.streaming} placeholder={dialogue.streaming ? `${npc.name} is thinking…` : 'Say or do anything… (e.g. "Can I get a discount?")'} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') closeDialogue(); }} />
        <button className="primary" disabled={dialogue.streaming || !text.trim()}>Say</button>
      </form>
      {ai.mode === 'mock' && <div className="mock-note">Mock AI: replies are rule-based. Add OPENAI_API_KEY for real conversations.</div>}
    </div>
  );
}
