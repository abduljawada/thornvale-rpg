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
- **English and Arabic** (العربية): pick the language on the title screen or in Settings

## Run
```bash
npm install
cp .env.example .env   # optional: set OPENAI_API_KEY for real AI NPCs
npm run dev            # server :8787, client http://localhost:5173
```
Production: `npm run build && npm start`, then open http://localhost:8787.

## Reliability
An AI call can never hang or error in front of the player. If the API errors, is slow to start (`AI_FIRST_TOKEN_MS`), stalls mid-reply (`AI_IDLE_MS`) or runs long (`AI_TOTAL_MS`, `AI_REQUEST_MS` for non-streamed calls), the server answers with the offline AI instead, without the "[mock AI]" label. A reply that dies mid-sentence keeps its text and drops any unfinished actions. After `AI_BREAKER_FAILURES` failures in a row the server skips the API for `AI_BREAKER_COOLDOWN_MS`, so on bad wifi visitors get instant offline replies rather than a timeout each. `/api/health` shows the breaker state; the server log tags each reply `source=ai|partial|fallback|mock`.

`OPENAI_MODEL_FAST` picks the model for NPC dialogue, `NPC_MAX_TOKENS` caps each reply and `SESSION_TOKEN_CAP` caps a browser session. See `.env.example`.

## Booth demo mode
Open the game with `?demo` (e.g. http://localhost:8787/?demo), or build with `VITE_DEMO=1 npm run build` to make it the default.
- **F9** resets to a fresh game for the next visitor: deletes all saves, starts a new AI session (fresh `SESSION_TOKEN_CAP` budget) and sets the language back to English. Sound, tone and rating are kept. Works even with focus in a text box.
- After 150 s with no input (`?idle=<seconds>` or `VITE_DEMO_IDLE_SECONDS`) it resets in English and drops the next visitor straight into a fresh English game with Layla, skipping the title screen entirely. If they tell Layla their name ("My name is Sam" / "اسمي أحمد"), that becomes the hero's name for the rest of the session.
- `VITE_DEMO_QR_URL=https://…` (build time) shows a "Scan to play at home" QR code on the title screen. Empty by default. The QR is generated in the browser, so it works offline.

Everything runs client-side, so demo mode works with the server on the offline AI.

## Languages
The game is fully playable in English or Arabic. Arabic switches the layout to right-to-left and uses the bundled Noto Kufi Arabic font, so it works offline. The AI characters, narrator and Game Master answer in Arabic, and the offline mock AI understands Arabic keywords.

- Messages live in `shared/src/i18n/en.ts` and `ar.ts` (same keys; a test checks they match). Names and descriptions of items, enemies, characters, places and objects are in `shared/src/i18n/names.ts`.
- Use `t('key', { param })` for any player-facing text, and `itemName(id)`, `npcName(id)` and the other name helpers instead of reading `.name` from `data.ts`, which stays English for the AI prompts and tests.
- AI prompts stay in English. When the player picks Arabic, `langRule()` in `server/src/prompts.ts` adds an instruction to answer in Arabic, plus an English-to-Arabic name glossary.
- Saves store ids, so they load in either language. Log lines and AI-generated quests keep the language they were written in.

## Checks
```bash
npm test && npm run typecheck && npm run lint
npm run e2e   # Playwright smoke test: new game, move, talk, save/load, against the mock AI
```
CI (`.github/workflows/ci.yml`) runs all of these plus `npm run build` on every PR and push to `main`. First local e2e run needs `npx playwright install chromium`.

## Layout
- `shared/`: game data, maps, Zod action schemas, the rules engine and combat (pure and tested), and translations (`i18n/`)
- `server/`: Express API, OpenAI calls (the key stays server-side), prompts, stream parsing, mock AI
- `client/`: Vite + React HUD/dialogue/menus, Phaser world and battle scenes, procedurally drawn pixel art
- `tools/genmaps.py`: generates `shared/src/maps.generated.ts`
- `tools/genlogo.py`: draws the pixel-art logo and crest into `client/src/assets/`; print-ready 2400×2400 300 dpi PNGs of the logo and the crest alone are in `branding/`
