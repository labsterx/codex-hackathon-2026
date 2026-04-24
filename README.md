# Live Visual Display MVP

A local browser app for generating and updating presentation visuals on the fly. The operator types or speaks natural-language commands in a control console, and a separate audience display updates live with slide-like visuals.

## What It Does

- Provides two browser views:
  - `/control` for the operator console
  - `/display` for the full-screen audience canvas
- Renders visuals from validated scene JSON instead of static slide files.
- Supports templates for title slides, bullets, cards, timelines, process flows, comparisons, quotes, and bar charts.
- Syncs the operator and display views with `BroadcastChannel` and `localStorage`.
- Uses deterministic local parsing for known commands.
- Optionally uses the OpenAI API to interpret harder natural-language commands.
- Supports voice input in the control console. Voice is transcribed into the command box for review before sending.

## Quick Start

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open:

- Control console: `http://127.0.0.1:5173/control`
- Audience display: `http://127.0.0.1:5173/display`

For a real presentation, open `/display` in a second browser window or projector screen, and keep `/control` on the operator machine.

## OpenAI Setup

The app works without OpenAI, but command understanding is better when the API is configured.

Create a local `.env` file:

```bash
OPENAI_API_KEY=your_real_key_here
OPENAI_MODEL=gpt-5.4-mini
OPENAI_TRANSCRIBE_MODEL=gpt-4o-transcribe
```

Then restart the dev server.

The `.env` file is ignored by Git. Do not commit API keys.

## Example Commands

Create or replace a visual:

```text
I need a timeline about launch readiness
show a 4-card visual about customer trust
show a comparison of current workflow vs live visuals
show a bar chart for adoption
```

Update the current visual:

```text
please focus on the second step
add a step about training because the team needs practice
rename the second step to Pilot
remove the last step
set subtitle to The team is ready for launch
turn this into a bullet list
make it warmer and brighter
make it more detailed
make the second point sound more urgent
```

Control history:

```text
undo
redo
reset
```

## Voice Input

On `/control`, click the mic button beside the command box:

1. Click once to start recording.
2. Speak one command.
3. Click again to stop.
4. Review or edit the transcribed command.
5. Press Send.

The review step is intentional so a misheard command does not immediately change the live display.

## Architecture

- `src/domain/scene.ts` defines the scene schema and validation.
- `src/domain/commands.ts` parses and applies command intents.
- `src/domain/ai.ts` sends unknown commands to the local OpenAI-backed interpreter.
- `src/components/Stage.tsx` renders scene JSON into the audience canvas.
- `vite.config.ts` provides local API routes for command interpretation and voice transcription.

The OpenAI API returns structured command intents, not raw canvas state. The app validates those intents before applying them.

## Testing

```bash
npm test
npm run build
npm run test:browser
```

The browser test verifies that commands entered in `/control` update `/display` across two pages.

## Notes

- This is a local-first MVP with no authentication or deployment layer.
- Voice input requires microphone permission in the browser.
- The display is designed for a 16:9 screen or projector.
- Build artifacts, dependency folders, test output, and local env files are ignored by Git.
