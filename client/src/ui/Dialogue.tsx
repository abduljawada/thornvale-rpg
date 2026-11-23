import { useEffect, useRef, useState } from 'react';
import { NPCS, npcName, npcTitle, t } from '@rpg/shared';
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
  const name = npcName(npc.id);
  const rel = game.npcs[npc.id].relationship;
  const send = (s: string) => { if (!s.trim() || dialogue.streaming) return; say(s); setText(''); };
  return (
    <div className="dialogue panel">
      <div className="dlg-head">
        <img className="portrait" src={portraitUrl(npc.id)} alt="" />
        <div>
          <div className="dlg-name">{name}</div>
          <div className="dlg-title">{npcTitle(npc.id)}</div>
          <div className="rel" title={t('ui.relationship', { n: rel })}>
            {Array.from({ length: 10 }, (_, i) => <span key={i} className={i < Math.round((rel + 10) / 2) ? 'on' : ''}>♥</span>)}
          </div>
        </div>
        <div className="dlg-actions">
          {npc.shop && <button onClick={() => setPanel('shop')}>{t('ui.trade')}</button>}
          {npc.restCost !== undefined && <button onClick={rest}>{t('ui.rest', { cost: npc.restCost })}</button>}
          <button onClick={closeDialogue}>{t('ui.leave')}</button>
        </div>
      </div>
      <div className="dlg-log" ref={logRef}>
        {dialogue.lines.map((l, i) => (
          <div key={i} className={`line ${l.from} ${l.kind ?? ''}`} dir="auto">
            {l.from === 'npc' && <b>{name}: </b>}
            {l.from === 'player' && <b><bdi>{game.player.name}</bdi>: </b>}
            {l.text || <span className="thinking">…</span>}
          </div>
        ))}
      </div>
      <div className="suggestions">
        {dialogue.suggestions.map((s) => <button key={s} disabled={dialogue.streaming} onClick={() => send(s)} dir="auto">{s}</button>)}
      </div>
      <form className="dlg-input" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input ref={inputRef} value={text} maxLength={300} dir="auto" disabled={dialogue.streaming} placeholder={dialogue.streaming ? t('ui.thinking', { npc: name }) : t('ui.sayPlaceholder')} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') closeDialogue(); }} />
        <button className="primary" disabled={dialogue.streaming || !text.trim()}>{t('ui.say')}</button>
      </form>
      {ai.mode === 'mock' && <div className="mock-note">{t('ui.mockNote')}</div>}
    </div>
  );
}
