# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## DEBUGGING

ALWAYS read backend-error.log for debugging server errors.

## Commands

### Development
- Frontend: `cd game-client && npm run dev` - Start frontend dev server at localhost:3000
- Backend: `cd game-server && npm run dev` - Start backend dev server at localhost:3001
- Build frontend: `cd game-client && npm run build`
- Build backend: `cd game-server && npm run build`
- Lint frontend: `cd game-client && npm run lint`

### Environment Setup
- Backend requires `.env` file with:
  - `OPENROUTER_API_KEY` - OpenRouter API key (used for all AI generation; optional `OPENROUTER_MODEL` override)
  - `OPENAI_API_KEY` - OpenAI API key (deprecated, unused)

## Architecture Overview

This is an AI-powered text-based dungeon crawler game with:
- **Frontend**: React + TypeScript + Vite with Tailwind CSS
- **Backend**: Express.js + TypeScript 
- **AI Integration**: LLM via OpenRouter (see README "Model") for all content generation

### Key Design Patterns

1. **Stateless Server Architecture**
   - Server maintains no session state
   - Full game state passed with each request
   - Enables horizontal scaling

2. **LLM-Driven Gameplay**
   - Natural language action processing
   - Dynamic content generation for rooms, items, and enemies
   - Hidden state fields for AI memory consistency

3. **Entity System with Hidden Fields**
   - All entities (items, enemies, rooms) have:
     - Visible fields: name, description
     - Hidden fields: detailedStats, detailedStatuses, detailedAttributes
   - Hidden fields preserve context for consistent AI responses

### Core Data Flow

1. Player submits natural language action
2. `processAction()` in actions.ts sends to the LLM with ACTION_PROMPT
3. LLM returns structured response with effects and messages
4. `applyEffectsToGameState()` in state.ts processes state changes
5. Updated state returned to client

### Important Files

- `game-server/src/game/state.ts` - Game state management and effect application
- `game-server/src/game/actions.ts` - Action processing pipeline
- `game-server/src/game/generation/` - Content generation prompts
- `game-server/src/lib/gemini.ts` - LLM integration (OpenRouter chat completions; file name kept for imports)
- `game-client/src/components/` - React UI components

### AI Integration Notes

- All LLM calls go through OpenRouter via `generateContent()` / `generateStructuredContent()` in lib/gemini.ts
- Prompts must explicitly request JSON-only responses
- Room generation happens lazily when players enter new areas
- Enemy loot generates only upon death for efficiency