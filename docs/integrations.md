# Optional integrations

Rounds works offline in demo mode. These integrations are opt-in and were built for a synthetic test environment. Use the sample workflows in the README without credentials first. Keep secrets in the ignored `.env` file, never in Git or the recording.

To create the local configuration, copy `.env.example` to `.env` if it does not already exist. Edit the values privately, then restart the backend. Leave unused variables blank.

## Email capture and Gmail

In **Settings → Email intake**, paste a plain-text message and its original date or select **Try sample email**. Pending items stay outside CRM history until reviewed. Exact email matching can identify a known contact; otherwise choose a practice/contact explicitly. Review or ignore the original message and choose an outcome before saving.

For Gmail, use a dedicated synthetic test mailbox. In Google Cloud, enable the Gmail API, configure an OAuth consent screen with the test user, and create a Web application OAuth client with this exact redirect URI:

```text
http://localhost:3001/api/gmail/callback
```

Configure `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET` in `.env`. Restart, open Settings, confirm the synthetic mailbox, connect, select a label and start sync. The server's callback remains on port 3001 even when the development UI uses port 5173.

Google's `gmail.readonly` scope grants mailbox-wide read permission; the selected label filters what Rounds imports. OAuth credentials are held in memory, so reconnect after restart. Initial sync imports up to 25 recent labeled messages; subsequent sync uses the durable history cursor. The five-minute poll can be paused, and **Sync now**, **Load 25 older** and **Disconnect** are available. Older imports remain review-only. If explicitly enabled, auto-log is limited to eligible exact-contact new messages as context, with no new follow-up. Rounds does not send mail.

## Optional live AI

Set `OPENAI_API_KEY` and `OPENAI_MODEL` (the example is `gpt-4.1-mini`, or choose an accessible Chat Completions model supporting strict structured output). Restart. **Refresh with AI**, **Regenerate with AI** and capture suggestions ask for explicit consent and may incur API charges.

The server sends selected synthetic notes, practice status, pseudonymized contact names and outcomes. Redaction substitutes known names and filters phone-like strings and email addresses; it may miss identifiers in free text. Model outputs are validated against schema and evidence, and only valid results replace prior insights. Suggestions require review and draft copying never sends a message. Business photos are excluded. API keys remain on the server.

To run the optional evaluation against the configured model, using the supplied synthetic dataset:

```sh
npm run eval -- --live --synthetic-data
```

The default `npm run eval` uses fixture insights and calls no model provider. A passing offline evaluation does not establish live-model quality.

## Voice notes and call recording

Enable **Voice notes** in Settings, then open **Log interaction → Start dictation**. Browser recognition is used only with the relevant permission; on-device recognition is preferred where supported. Browser-service recognition is opt-in and may transmit audio. If recognition is unavailable, type a recap or use **Try sample transcript**; review before saving.

For longer calls, **Record call** in a practice opens a capture panel with microphone and browser-tab audio meters. It also offers a synthetic transcript import path without a microphone. Real recording requires a supported browser, consent from all relevant participants, and an installed local `whisper-cli` plus compatible model. Set absolute paths in `.env`, e.g. on Windows:

```dotenv
ROUNDS_WHISPER_EXE=C:/tools/whisper/whisper-cli.exe
ROUNDS_WHISPER_MODEL=C:/tools/whisper/models/ggml-base.bin
```

The local transcriber is responsible for speech recognition, while the browser worklet and authenticated socket stream PCM to the local server. Temporary audio is purged after successful transcription, discard or expiry. The owner reviews the transcript separately before creating a CRM interaction. See [recording setup and recovery](day-night-implementation.md#real-browser-tab-call-recording) for details. Rounds does not directly capture phone lines or meeting bots.

## Local agent connections

Open **Settings → Agent connections → Enable local MCP**. The server exposes `http://localhost:3001/mcp` and issues a revocable per-client token. Pair a local client with its private environment variable using the templates in Settings or the [agent configuration guide](day-night-implementation.md#connect-a-local-agent). Hosted agents generally cannot connect to localhost directly.

An agent may request capture or sync, inspect a specifically granted filtered excerpt, and propose an interaction grounded in quoted evidence. Only the owner can approve capture, share the excerpt and save the final interaction. The agent gets no raw audio, Google credentials or direct CRM write API. The bridge was verified with a direct JSON-RPC test client; installed Codex and Claude Code clients have not yet been verified.

## Scope

Actual browser dictation, microphone and tab-audio recording, Whisper transcription, Gmail OAuth, live-model responses and official agent clients still require real-device/provider checks. The core workflow and synthetic capture paths do not depend on them. See [verification](verification.md) for the measured results.
