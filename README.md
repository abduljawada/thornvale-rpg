# Thornvale: an AI-powered 2D RPG

A top-down pixel-art browser RPG. NPCs are driven by an LLM: you can talk to them freely, haggle, persuade, lie, or ask for work. They remember you, and they can propose actions such as giving items, starting quests, changing prices, or turning hostile. A **deterministic rules engine validates every action** before it changes game state. The LLM proposes, and the engine decides.

## Features
- Village, forest and crypt maps (Phaser 3), WASD/arrow/click movement
- 7 NPCs with personalities, secrets, memories, and relationship scores
- Streaming AI dialogue with suggested replies and server-side d20 skill checks
- Main quest (The Hollow King), plus AI-generated side quests that are schema-validated and limited to known items and enemies
- Turn-based combat with skills, items, flee, and **Talk**: scare, bargain with, or taunt enemies (bosses can't be talked out of a fight)
- Inventory, equipment, shops with AI haggling (prices are clamped to server-side minimums), leveling, an inn
- Save/load (3 slots plus autosave), story-tone, content-rating and sound settings
- **Mock AI mode** when no API key is set, so the game is fully playable offline

## Run
```bash
npm install
cp .env.example .env   # optional: set OPENAI_API_KEY for real AI NPCs
npm run dev            # server :8787, client http://localhost:5173
```
Production: `npm run build && npm start`, then open http://localhost:8787.

## Checks
```bash
npm test && npm run typecheck && npm run lint
```

## Layout
- `shared/`: game data, maps, Zod action schemas, and the rules engine and combat (pure and tested)
- `server/`: Express API, OpenAI calls (the key stays server-side), prompts, stream parsing, mock AI
- `client/`: Vite + React HUD/dialogue/menus, Phaser world and battle scenes, procedurally drawn pixel art
- `tools/genmaps.py`: generates `shared/src/maps.generated.ts`
