# LLM text-based dungeon crawler

## TODOS (June 2025)
- use BAML
- use Zep or Mem0 for memory storage that updates itself :)

## Model

Default: `anthropic/claude-haiku-5.5` via OpenRouter (`game-server/src/lib/gemini.ts`, key in `OPENROUTER_API_KEY`). To try Meta's muse-ember, set `OPENROUTER_MODEL=meta/muse-ember-1.1:free`. For `meta/` models the code then prefers Meta's endpoint (`provider: {order: ["meta"], allow_fallbacks: true}`) and sends the action and room schemas as strict JSON Schema (closed objects, every key required, optional keys nullable; nulls are dropped before the game uses the result). The GameState schema used by apply-effects stays non-strict because room keys are dynamic. Haiku's request is unchanged. `max_tokens` is 16000 for both. No reasoning effort is sent.

Eval on 2026-12-09. Inputs were hand-built game states made from the repo's types, starting room and `floor_themes.json` (the repo has no saved states). Calls went through the repo's own `generateRoom`, `ACTION_PROMPT` + `generateStructuredContent` and `applyEffects`. Times are wall-clock medians per input. Tokens are median output tokens per input.

| Use case | Check | muse-ember-1.1:free, open schema (n) | muse-ember-1.1:free, strict schema | claude-haiku-5.5 (n) |
|---|---|---|---|---|
| Room generation | schema, unique name, <=4 items/enemies, valid door directions | 3/5; 31.1s; 9974 tok | 4/4 calls (3 cases); 27-37s; 7142-9982 tok | 5/5; 26.2s; 4548 tok |
| Action interpretation | schema, effects for valid actions, `using` items exist, missing items denied | 5/8; 5.8s; 2163 tok | 9/9 calls (6 cases); ~7s (6.6-13.5s); 2127-4347 tok | 8/8; 5.8s; 1043 tok |
| Apply effects (non-strict for both) | valid state, HP math, item moved, status added, session kept | 4/4; 7.5s; 3830 tok | same request as open | 4/4; 8.2s; 2144 tok |

Effort: none sent (provider default) in every column. The strict column combines the review run (action 6/6, room 3/3) and the post-change check through the shipped code (action cases 1, 2, 4 and one room case). Those failed before and all passed.

All of muse-ember's failures came from the open (non-strict) schema conversion: placeholder messages ("test", "dummy"), made-up keys and invented door directions such as `north_archway`. Raising the effort to high did not fix them (action 4/8, room 4/5). The strict schema did. The quality is then similar to Haiku. Muse is a little slower on actions, and room times are in the same range. Haiku stays the default because the free tier ends Dec 15 2026 and is limited to 20 req/min and 1000 req/day. Haiku 5.5 costs $0.10/$0.50 per M tokens in/out, about $0.035 for the 17 Haiku eval inputs. On Haiku, apply-effects always gets a 400 first ("too many optional parameters (34)") and then retries in `json_object` mode with the schema in the prompt. This costs about 1s per call. Known pre-existing bug, affecting both models: `actionGen.ts:89` puts the literal text "undefined" where the good/bad message examples should be, because `goodAndBadResponses` is declared after `ACTION_PROMPT`.

## Description

Generally room by room, you can do any action to any object.

- player goes into rooms
- rooms have doors
- doors have keys
- keys are in rooms
- player can pick up keys
- player can unlock doors
- player can go through doors

- players can descend deeper into dungeon, each floor has a different theme
- players can find items, weapons, armor, etc.
- players can find enemies or NPCs
- players can find chests or treasures or random loot
- players can find traps
- players can find puzzles which can be solved for rewards or loot or keys

- each floor has many rooms
- each floor is harder than the last
- each floor has one or more bosses and minibosses

- you can beat the boss for rewards

item types:

- weapons
- armor
- potions
- scrolls
- rings
- amulets
- etc.

UI:

- player can see the map
- player can see the current room's description and contents and enemies
- chatbox with chat history and player input box
- a tab for the player's inventory
- a tab for player's current stats (health, xp, skills, etc.)

### Player Stats

**_Ability scores:_**

- Strength (STR)
- Dexterity (DEX)
- Constitution (CON)
- Intelligence (INT)
- Wisdom (WIS)
- Charisma (CHA)

**_Derived stats:_**

- Max Health (based on CON)
- Armor Class (based on DEX)
- Initiative (based on DEX)
- Carry Capacity (based on STR)

**_D&D-style mechanics:_**

- Ability modifiers (calculated as floor((score - 10) / 2))
- Base AC of 10 + DEX modifier
- HP calculation using CON modifier
- Carry capacity using STR × 15

**_The LLM can now use these stats for:_**

- Combat calculations (using STR/DEX for attacks)
- Skill checks (using appropriate abilities)
- Social interactions (using CHA)
- Puzzle solving (using INT/WIS)
- Physical challenges (using STR/DEX)
- Survival situations (using CON/WIS)
