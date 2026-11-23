import { ABILITIES, ABILITY_NAMES, ITEMS, mod, NPCS, questObjectiveText, questReady, sellPrice, shopPrice, totalAtk, totalDef, xpToNext } from '@rpg/shared';
import { itemIconUrl, portraitUrl } from '../game/textures.ts';
import { useGame } from '../store.ts';

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="panel modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h2>{title}</h2><button onClick={onClose}>✕</button></div>
        {children}
      </div>
    </div>
  );
}

function Inventory() {
  const { game, use, equip } = useGame();
  const p = game!.player;
  const entries = Object.entries(p.inventory);
  return (
    <div className="items">
      {entries.length === 0 && <div className="muted">Your bag is empty.</div>}
      {entries.map(([id, n]) => {
        const it = ITEMS[id];
        const equipped = p.equipped.weapon === id || p.equipped.armor === id;
        return (
          <div key={id} className="item">
            <img src={itemIconUrl(id)} alt="" />
            <div className="item-info"><b>{it.name}</b> ×{n} {equipped && <span className="tag-eq">equipped</span>}<div className="muted">{it.desc}</div></div>
            {it.kind === 'consumable' && <button onClick={() => use(id)}>Use</button>}
            {(it.kind === 'weapon' || it.kind === 'armor') && !equipped && <button onClick={() => equip(id)}>Equip</button>}
          </div>
        );
      })}
    </div>
  );
}

function Quests() {
  const { game } = useGame();
  const g = game!;
  const qs = Object.values(g.quests).sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1));
  return (
    <div className="quests">
      {qs.length === 0 && <div className="muted">No quests yet. Talk to the villagers — Elder Maren looks worried.</div>}
      {qs.map((s) => {
        const q = g.questDefs[s.id];
        return (
          <div key={s.id} className={`quest ${s.status}`}>
            <b>{q.title}</b> {q.generated && <span className="tag-gen">AI-generated</span>} {s.status === 'done' ? <span className="tag-done">done</span> : questReady(g, s.id) && <span className="tag-ready">ready</span>}
            <div>{q.desc}</div>
            <div className="muted">{questObjectiveText(q)}{q.objective.type === 'kill' ? ` (${s.progress}/${q.objective.count})` : ''} · Reward: {q.reward.gold}g, {q.reward.xp} XP{q.reward.item ? `, ${ITEMS[q.reward.item].name}` : ''} · From {NPCS[q.giver].name}</div>
          </div>
        );
      })}
    </div>
  );
}

function Character() {
  const { game } = useGame();
  const g = game!;
  const p = g.player;
  return (
    <div className="character">
      <div className="char-top">
        <img className="portrait big" src={portraitUrl('player')} alt="" />
        <div>
          <h3>{p.name}</h3>
          <div>Level {p.level} · XP {p.xp}/{xpToNext(p.level)}</div>
          <div>HP {p.hp}/{p.maxHp} · MP {p.mp}/{p.maxMp}</div>
          <div>ATK {totalAtk(p)} · DEF {totalDef(p)} · Gold {p.gold}{(g.inspiration ?? 0) > 0 ? ' · ★ Inspired' : ''}</div>
          <div className="abilities">{ABILITIES.map((a) => <span key={a} title={ABILITY_NAMES[a]}><b>{a.toUpperCase()}</b> {p.abilities[a]} ({mod(p, a) >= 0 ? '+' : ''}{mod(p, a)}) </span>)}</div>
          <div className="muted">Weapon: {p.equipped.weapon ? ITEMS[p.equipped.weapon].name : 'none'} · Armor: {p.equipped.armor ? ITEMS[p.equipped.armor].name : 'none'}</div>
        </div>
      </div>
      <h3>Relationships</h3>
      <div className="rels">
        {Object.values(NPCS).map((n) => {
          const ns = g.npcs[n.id];
          return (
            <div key={n.id} className="rel-row">
              <img className="portrait" src={portraitUrl(n.id)} alt="" />
              <div><b>{n.name}</b> <span className={ns.relationship > 0 ? 'pos' : ns.relationship < 0 ? 'neg' : ''}>{ns.relationship > 0 ? '+' : ''}{ns.relationship}</span>
                <div className="muted">{ns.memory.length ? `Remembers: ${ns.memory.slice(-2).join('; ')}` : ns.history.length ? 'Has met you.' : 'Not met yet.'}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Shop() {
  const { game, dialogue, buy, sell } = useGame();
  const g = game!;
  const npc = NPCS[dialogue!.npcId];
  const sellable = Object.entries(g.player.inventory).filter(([id]) => ITEMS[id].price > 0 && ITEMS[id].kind !== 'quest' && g.player.equipped.weapon !== id && g.player.equipped.armor !== id);
  return (
    <div className="shop">
      <div className="muted">Gold: {g.player.gold}. Tip: haggle in conversation to unlock better prices.</div>
      <div className="shop-cols">
        <div>
          <h3>Buy</h3>
          {npc.shop!.stock.map((id) => {
            const price = shopPrice(g, npc.id, id);
            return (
              <div key={id} className="item">
                <img src={itemIconUrl(id)} alt="" />
                <div className="item-info"><b>{ITEMS[id].name}</b><div className="muted">{ITEMS[id].desc}</div></div>
                <button disabled={g.player.gold < price} onClick={() => buy(id)}>{price !== ITEMS[id].price && <s>{ITEMS[id].price}</s>} {price}g</button>
              </div>
            );
          })}
        </div>
        <div>
          <h3>Sell</h3>
          {sellable.length === 0 && <div className="muted">Nothing to sell.</div>}
          {sellable.map(([id, n]) => (
            <div key={id} className="item">
              <img src={itemIconUrl(id)} alt="" />
              <div className="item-info"><b>{ITEMS[id].name}</b> ×{n}</div>
              <button onClick={() => sell(id)}>+{sellPrice(id)}g</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Menu() {
  const { save, load, saves, settings, setSettings, quitToTitle, setPanel, ai } = useGame();
  return (
    <div className="menu">
      <h3>Save / Load</h3>
      {saves().map((s) => (
        <div key={s.slot} className="save-row">
          <span>{s.slot === 'auto' ? 'Autosave' : `Slot ${s.slot}`} <small className="muted">{s.label || 'empty'}</small></span>
          {s.slot !== 'auto' && <button onClick={() => save(s.slot)}>Save</button>}
          <button disabled={!s.label} onClick={() => { load(s.slot); setPanel(null); }}>Load</button>
        </div>
      ))}
      <h3>Settings</h3>
      <label>Story tone <select value={settings.tone} onChange={(e) => setSettings({ tone: e.target.value as any })}><option value="classic">Classic fantasy</option><option value="grim">Grim</option><option value="whimsical">Whimsical</option></select></label>
      <label>Content rating <select value={settings.rating} onChange={(e) => setSettings({ rating: e.target.value as any })}><option value="family">Family</option><option value="teen">Teen</option></select></label>
      <label><input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} /> Sound effects</label>
      <div className="muted">AI: {ai.mode === 'openai' ? `OpenAI ${ai.model}` : ai.mode}</div>
      <button onClick={quitToTitle}>Save &amp; quit to title</button>
    </div>
  );
}

function Help() {
  return (
    <div className="help">
      <p>Welcome to <b>Thornvale</b>. A cold wind blows from the Hollow Crypt beyond Whisperwood (north exit).</p>
      <ul>
        <li><b>WASD / arrows</b> (or click) to move. <b>E / Space</b> to talk.</li>
        <li><b>Talk freely.</b> NPCs are AI-driven: haggle, flatter, lie, ask for work, or uncover their secrets. Risky words roll a d20 skill check.</li>
        <li>NPCs <b>remember</b> what you say and do. Relationships change prices, secrets and help.</li>
        <li>Monsters attack on touch. In battle you can also <b>Talk</b> to scare, bargain or taunt.</li>
        <li>Look for <span style={{ color: '#ffd23f' }}>!</span> (new quest) and <span style={{ color: '#7dff7a' }}>?</span> (quest ready) above heads.</li>
        <li><b>I</b> bag · <b>Q</b> quests · <b>C</b> hero · <b>Esc</b> menu/save.</li>
      </ul>
    </div>
  );
}

export function Panels() {
  const { panel, setPanel, mode } = useGame();
  if (!panel) return null;
  const close = () => setPanel(null);
  if (panel === 'shop') return mode === 'dialogue' ? <Modal title="Trade" onClose={close}><Shop /></Modal> : null;
  const titles = { inventory: 'Bag', quests: 'Quest Log', character: 'Hero', menu: 'Menu', help: 'How to play' } as const;
  return (
    <Modal title={titles[panel]} onClose={close}>
      {panel === 'inventory' && <Inventory />}
      {panel === 'quests' && <Quests />}
      {panel === 'character' && <Character />}
      {panel === 'menu' && <Menu />}
      {panel === 'help' && <Help />}
    </Modal>
  );
}
