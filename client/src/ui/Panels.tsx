import {
  ABILITIES, abilityName, abilityShort, getLang, ITEMS, itemDesc, itemName, mod, NPCS, npcName, questDesc, questObjectiveText, questReady, questTitle,
  sellPrice, shopPrice, t, totalAtk, totalDef, xpToNext, type MsgKey,
} from '@rpg/shared';
import { itemIconUrl, portraitUrl } from '../game/textures.ts';
import { useGame } from '../store.ts';

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="panel modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h2>{title}</h2><button onClick={onClose} aria-label={t('ui.close')}>✕</button></div>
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
      {entries.length === 0 && <div className="muted">{t('ui.bagEmpty')}</div>}
      {entries.map(([id, n]) => {
        const it = ITEMS[id];
        const equipped = p.equipped.weapon === id || p.equipped.armor === id;
        return (
          <div key={id} className="item">
            <img src={itemIconUrl(id)} alt="" />
            <div className="item-info"><b>{itemName(id)}</b> ×{n} {equipped && <span className="tag-eq">{t('ui.equippedTag')}</span>}<div className="muted">{itemDesc(id)}</div></div>
            {it.kind === 'consumable' && <button onClick={() => use(id)}>{t('ui.use')}</button>}
            {(it.kind === 'weapon' || it.kind === 'armor') && !equipped && <button onClick={() => equip(id)}>{t('ui.equip')}</button>}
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
      {qs.length === 0 && <div className="muted">{t('ui.noQuests')}</div>}
      {qs.map((s) => {
        const q = g.questDefs[s.id];
        return (
          <div key={s.id} className={`quest ${s.status}`}>
            <b dir="auto">{questTitle(q)}</b> {q.generated && <span className="tag-gen">{t('ui.aiGenerated')}</span>} {s.status === 'done' ? <span className="tag-done">{t('ui.done')}</span> : questReady(g, s.id) && <span className="tag-ready">{t('ui.ready')}</span>}
            <div dir="auto">{questDesc(q)}</div>
            <div className="muted">{questObjectiveText(q)}{q.objective.type === 'kill' ? ` (${s.progress}/${q.objective.count})` : ''} · {t('ui.reward', { gold: q.reward.gold, xp: q.reward.xp })}{q.reward.item ? `${getLang() === 'ar' ? '، ' : ', '}${itemName(q.reward.item)}` : ''} · {t('ui.from', { npc: npcName(q.giver) })}</div>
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
          <h3><bdi>{p.name}</bdi></h3>
          <div>{t('ui.level', { level: p.level })} · {t('ui.xp')} <bdi>{p.xp}/{xpToNext(p.level)}</bdi></div>
          <div>{t('ui.hp')} <bdi>{p.hp}/{p.maxHp}</bdi> · {t('ui.mp')} <bdi>{p.mp}/{p.maxMp}</bdi></div>
          <div>{t('ui.atk')} {totalAtk(p)} · {t('ui.def')} {totalDef(p)} · {t('ui.goldLabel')} {p.gold}{(g.inspiration ?? 0) > 0 ? ` · ${t('ui.inspired')}` : ''}</div>
          <div className="abilities">{ABILITIES.map((a) => <span key={a} title={abilityName(a)}><b>{abilityShort(a)}</b> {p.abilities[a]} (<bdi>{mod(p, a) >= 0 ? '+' : ''}{mod(p, a)}</bdi>) </span>)}</div>
          <div className="muted">{t('ui.weapon', { item: p.equipped.weapon ? itemName(p.equipped.weapon) : t('ui.none') })} · {t('ui.armor', { item: p.equipped.armor ? itemName(p.equipped.armor) : t('ui.none') })}</div>
        </div>
      </div>
      <h3>{t('ui.relationships')}</h3>
      <div className="rels">
        {Object.values(NPCS).map((n) => {
          const ns = g.npcs[n.id];
          return (
            <div key={n.id} className="rel-row">
              <img className="portrait" src={portraitUrl(n.id)} alt="" />
              <div><b>{npcName(n.id)}</b> <span className={ns.relationship > 0 ? 'pos' : ns.relationship < 0 ? 'neg' : ''}><bdi>{ns.relationship > 0 ? '+' : ''}{ns.relationship}</bdi></span>
                <div className="muted" dir="auto">{ns.memory.length ? t('ui.remembers', { facts: ns.memory.slice(-2).join('; ') }) : ns.history.length ? t('ui.hasMet') : t('ui.notMet')}</div>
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
      <div className="muted">{t('ui.shopTip', { gold: g.player.gold })}</div>
      <div className="shop-cols">
        <div>
          <h3>{t('ui.buy')}</h3>
          {npc.shop!.stock.map((id) => {
            const price = shopPrice(g, npc.id, id);
            return (
              <div key={id} className="item">
                <img src={itemIconUrl(id)} alt="" />
                <div className="item-info"><b>{itemName(id)}</b><div className="muted">{itemDesc(id)}</div></div>
                <button disabled={g.player.gold < price} onClick={() => buy(id)}>{price !== ITEMS[id].price && <s>{ITEMS[id].price}</s>} {t('ui.gold', { n: price })}</button>
              </div>
            );
          })}
        </div>
        <div>
          <h3>{t('ui.sell')}</h3>
          {sellable.length === 0 && <div className="muted">{t('ui.nothingToSell')}</div>}
          {sellable.map(([id, n]) => (
            <div key={id} className="item">
              <img src={itemIconUrl(id)} alt="" />
              <div className="item-info"><b>{itemName(id)}</b> ×{n}</div>
              <button onClick={() => sell(id)}>+{t('ui.gold', { n: sellPrice(id) })}</button>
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
      <h3>{t('ui.saveLoad')}</h3>
      {saves().map((s) => (
        <div key={s.slot} className="save-row">
          <span>{s.slot === 'auto' ? t('ui.autosave') : t('ui.slot', { slot: s.slot })} <small className="muted" dir="auto">{s.label || t('ui.empty')}</small></span>
          {s.slot !== 'auto' && <button onClick={() => save(s.slot)}>{t('ui.save')}</button>}
          <button disabled={!s.label} onClick={() => { load(s.slot); setPanel(null); }}>{t('ui.load')}</button>
        </div>
      ))}
      <h3>{t('ui.settings')}</h3>
      <label>{t('ui.language')} <select value={settings.lang} onChange={(e) => setSettings({ lang: e.target.value as 'en' | 'ar' })}><option value="en" lang="en">English</option><option value="ar" lang="ar">العربية</option></select></label>
      <label>{t('ui.tone')} <select value={settings.tone} onChange={(e) => setSettings({ tone: e.target.value as any })}><option value="classic">{t('ui.tone.classic')}</option><option value="grim">{t('ui.tone.grim')}</option><option value="whimsical">{t('ui.tone.whimsical')}</option></select></label>
      <label>{t('ui.rating')} <select value={settings.rating} onChange={(e) => setSettings({ rating: e.target.value as any })}><option value="family">{t('ui.rating.family')}</option><option value="teen">{t('ui.rating.teen')}</option></select></label>
      <label><input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} /> {t('ui.sound')}</label>
      <div className={`volumes${settings.sound ? '' : ' off'}`}>
        {(['master', 'ambience', 'sfx', 'voice'] as const).map((k) => (
          <label key={k}>
            <span>{t(`ui.volume.${k}` as MsgKey)}</span>
            <input type="range" min={0} max={100} value={Math.round(settings.volumes[k] * 100)} disabled={!settings.sound}
              onChange={(e) => setSettings({ volumes: { ...settings.volumes, [k]: Number(e.target.value) / 100 } })} />
          </label>
        ))}
      </div>
      <div className="muted">{t('ui.aiLabel', { mode: ai.mode === 'openai' ? `OpenAI ${ai.model}` : ai.mode })}</div>
      <button onClick={quitToTitle}>{t('ui.quit')}</button>
    </div>
  );
}

const HELP: MsgKey[] = ['ui.help.move', 'ui.help.talk', 'ui.help.remember', 'ui.help.battle', 'ui.help.markers', 'ui.help.keys'];

/** The help text is our own fixed markup from the translation tables (bold keys, colored quest markers). */
function Help() {
  return (
    <div className="help">
      <p dangerouslySetInnerHTML={{ __html: t('ui.help.intro') }} />
      <ul>{HELP.map((k) => <li key={k} dangerouslySetInnerHTML={{ __html: t(k) }} />)}</ul>
    </div>
  );
}

export function Panels() {
  const { panel, setPanel, mode } = useGame();
  if (!panel) return null;
  const close = () => setPanel(null);
  if (panel === 'shop') return mode === 'dialogue' ? <Modal title={t('ui.panel.trade')} onClose={close}><Shop /></Modal> : null;
  const titles = { inventory: 'ui.panel.inventory', quests: 'ui.panel.quests', character: 'ui.panel.character', menu: 'ui.panel.menu', help: 'ui.panel.help' } as const;
  return (
    <Modal title={t(titles[panel])} onClose={close}>
      {panel === 'inventory' && <Inventory />}
      {panel === 'quests' && <Quests />}
      {panel === 'character' && <Character />}
      {panel === 'menu' && <Menu />}
      {panel === 'help' && <Help />}
    </Modal>
  );
}
