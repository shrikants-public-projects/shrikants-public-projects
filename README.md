# Rounds

A local micro-CRM for a solo business owner who sells call-answering and appointment tools to dental and medical practices. Rounds helps the owner decide **who needs attention, why, and what to do next** without rereading every conversation.

The supplied demo has 12 practices (5 customers and 7 prospects), 15 contacts and 56 interactions. No account, API key, separate database service or external AI request is required for the core workflow.

## Run locally

Prerequisite: [Node.js](https://nodejs.org/) **24.12.0** (also specified in `.nvmrc`) and npm. A network connection is needed for the first dependency installation. Use a modern desktop browser; the demo also has a responsive mobile layout.

From the root of the cloned repository:

```sh
npm ci
npm run build
npm start
```

Open [http://localhost:3001](http://localhost:3001). Keep the server running while using the app; press Ctrl+C to stop it. If the port is already occupied, stop the previous Rounds instance before restarting. For development with hot reload, use `npm run dev` instead and open [http://localhost:5173](http://localhost:5173). Node may display an experimental SQLite warning.

On first run, Rounds seeds a local SQLite database from `data/`. Later starts preserve edits. The demo clock starts on **1 September 2026**, the day after the last sample event. To restore the original sample, open **Demo date → Reset demo → Confirm reset**. This clears local CRM edits, imports and photos; do this only when you intend to discard them.

## Try it in two minutes

| Screen | Try this | What Rounds demonstrates |
| --- | --- | --- |
| Today | Open Central Avenue Dentistry. Inspect **View evidence**, then **Draft reply**. Edit and save the draft. | An actionable recommendation grounded in Julia's request; copying a draft never sends mail. |
| Today | Mark Central Avenue **Done**, then **Undo**. Mark it done again, select Parkview and snooze it until tomorrow. | Six active items become five, return to six on Undo, and then fall to four after the snooze. Parkview asks the owner to confirm capacity before promising a date. |
| Practices | Search for Oak & Pine Family Dental. Review the practice summary, contacts and interaction history. | Recover customer context quickly; a resolved issue does not generate an unnecessary follow-up. |
| Settings | Choose **Try sample email**, then open its entry under **Review imports**. Inspect the original, confirm the practice/contact and save as Context only or Follow-up needed. | Manual review before adding an interaction to relationship history; imported notes do not silently create work. |
| Appearance | Toggle the theme and try the scenery or sound preferences in Settings. | Color-coded urgency, translucent panels, coordinated transitions and optional audio feedback. |

To add photos, select **Add photo** from any practice header. JPEG, PNG and WebP files up to 20 MB are resized and re-encoded locally before storage; they can be replaced or removed. Photos appear in the practice header, directory and applicable priority card.

See [the complete reviewer walkthrough](docs/walkthrough.md) for a repeatable demo, including a new follow-up that survives reload, and the supplied baseline counts.

## Initial thoughts before implementation

- A micro-CRM should help a small business owner keep track of customers and prospects with minimal manual effort.
- For a single owner, I would start with an app that runs on their computer. Local storage avoids a separate hosting bill and gives the owner control over their records. I would keep the data model portable in case the business outgrows that setup.
- An LLM could interpret the tone of interactions, suggest urgency and recommend a next step. I would send it only the context it needs, filter sensitive fields and use evaluations to check whether its suggestions are grounded.
- Even when there is no open task, a timely post-service check-in or feedback call can help maintain the relationship.
- A useful profile jogs the owner's memory by surfacing recent conversations, preferences and commitments.
- The interface should feel responsive and forgiving, with room to edit a draft, snooze a reminder and recover from a mistaken click.

## Product and technical decisions

| Decision | Why |
| --- | --- |
| Today, Practices, Settings | Separate daily decisions, relationship history, and optional automation without making the owner manage a complex CRM. |
| Evidence-backed recommendations | Show the original note, relevant contact and timing; avoid unsupported commitments. |
| Deliberate follow-up prioritization | Explicit requests and deadlines surface first; deferred decisions and resolved issues stay quiet until review is warranted. |
| Demo insights + optional live AI | The default uses manually reviewed fixtures and deterministic queue logic. A configured model can propose updated insights or drafts. Results are validated, editable and cached. |
| Human review | New captures, model suggestions and external agent proposals are reviewed before the CRM is updated. Optional Gmail auto-log is limited to eligible exact matches as context only. |
| Local storage | One owner, minimal infrastructure, persistence without a hosted database. |

**Architecture:** React and Vite provide the UI; a Node HTTP server handles the local API and optional ingestion; built-in SQLite stores interactions, action state, drafts, captures, photos and the demo clock. The local database, including any migration backups, lives under `.rounds/` and is Git-ignored. The original sample CSVs are unchanged. The app binds to localhost and is intended for synthetic data and single-owner evaluation, not a production system for patient records.

```text
src/          React views, preferences, capture and review UI
server/       API, SQLite, prioritization, optional provider/agent integrations
shared/       Domain rules and validation schemas
data/         Supplied sample CSVs
fixtures/     Reviewed demo insights and draft fixtures
public/       Bundled landscape artwork and audio worklet
scripts/      Development server and evaluation harness
tests/        Unit and integration checks
```

## Optional capabilities

The default demo remains usable without configuring any of these. Use only synthetic data for external providers.

| Capability | Setup / verification status |
| --- | --- |
| Paste email / import transcript / voice recap sample | Built-in synthetic samples; manual review and persistence are tested. |
| Voice dictation | Browser support and microphone permission; actual device recognition not verified. |
| Live AI | OpenAI key and compatible model; structured-result tests exist, live provider run not verified. |
| Gmail sync | Read-only OAuth, label filter, history cursor and review queue; mocked provider tests pass, live OAuth not verified. |
| Call recording | Browser microphone + shared browser-tab audio, local Whisper executable and model; PCM streaming and retry tested with synthetic signals, live recording/transcription not verified. |
| Claude Code / Codex | Opt-in, scoped local MCP server; authenticated JSON-RPC flows tested directly, official client compatibility not verified. |

See [optional integration setup](docs/integrations.md) for exact configuration and limits. The `.env.example` file contains placeholders only.

## Verification

```sh
npm test
npm run eval
```

The local suite covers CRM behaviors, persistence, migration, capture deduplication, Gmail paging, PCM streaming, scope/approval checks and business-photo handling. The offline evaluation tests all 12 practices and queue ordering against the supplied data. It does not measure live model quality. For the optional live model evaluation, see the integration guide.

See [verification notes](docs/verification.md) for results, clean-source setup checks and outstanding browser/provider checks. [Audio credits](docs/audio-credits.md) and [landscape notes](public/scenes/README.md) explain the bundled assets. Earlier design briefs and the motion study in `docs/` are historical development material; this README and the walkthrough describe the submitted app.

Implemented with Codex assistance. For a multi-owner deployment, the main next steps would be authentication and authorization, backup/restore, retention controls, stronger handling of sensitive content, and real-provider and browser verification.

## Public browser demo

[Open the GitHub Pages demo](https://shrikants-public-projects.github.io/shrikants-public-projects/).

The static preview uses the same UI and synthetic seed records, reviewed fixture insights, and prioritization rules. It supports browsing, interaction logging, drafting, snoozing, photo previews, and sample email/transcript import and review. Changes are held in memory in the current tab and are cleared by reload or demo reset. Appearance preferences remain local. Real Gmail, AI, agent connections, microphone recording, and speech recognition require the full local application. Do not enter real customer or patient information in the public demo.

```sh
npm ci
npm run build:demo
npm run preview:demo
```

To deploy: in the GitHub repository, select Settings → Pages → Source → GitHub Actions, then run the **Deploy Rounds demo** workflow. The normal `npm run build` and `npm start` are unaffected.
