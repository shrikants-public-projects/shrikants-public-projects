# Rounds — day/night implementation handoff

Implemented against `Rounds-Day-Night-Implementation-Plan.md`. This is a local, synthetic-data release candidate, not a certified clinical-data system. The existing CRM remains intact; the migration makes a consistent `.before-v2.sqlite` backup of an existing pre-v2 database before changing its schema. Never delete that backup until the upgrade has been checked.

## Run

Stop the existing Rounds server in its original terminal (Ctrl+C). From the repository root:

```powershell
npm run build
npm start
```

Open `http://localhost:3001` in a desktop browser. The demo does not require credentials. For a dev session use `npm run dev` instead and open `http://localhost:5173`. Do not run both backends at once.

### Bundled scenery

The supplied landscape PNGs were encoded as optimized WebPs at the paths below. No data URI, screenshot of the UI, remote URL, or substitute generated picture is used.

| Original | Destination |
| --- | --- |
| Sunny valley | `public/scenes/valley-day.webp` |
| Moonlit valley | `public/scenes/valley-night.webp` |

Both theme images are bundled and addressed locally; fallback gradients remain available during image failures. The reference image with a rendered UI is not an app background.

## Try the complete workflow without credentials

1. Open Today. Try opening a different urgent item, Done, Undo, Snooze, and changing the theme. Settings can disable scenery and enable quiet sound cues independently.
2. Open Oak & Pine Family Dental, select **Record call**, select Megan, expand **Import transcript** and try the synthetic sample. Explicitly check the consent box. Add to review. No microphone is requested by an import.
3. Open Settings → Review imports → Calls. If the original source date is later than the demo date, explicitly advance the demo date. This invalidates existing agent grants and active captures. Original dates are never silently changed.
4. Open the transcript disclosure, review the original text, provide a short note, and select a valid outcome. Save only when ready. Pending sources and agent proposals are not CRM history. Accepted call evidence remains available from the practice timeline.
5. Import the synthetic email. Review or ignore it. Only explicitly eligible exact-contact new Gmail messages may be automatically logged as context; historical paging is review-only.

## Real browser-tab call recording

Install a Windows `whisper-cli.exe` and compatible Whisper model from [whisper.cpp](https://github.com/ggml-org/whisper.cpp). The server does not download a binary or model at runtime. These paths must be absolute and reference the installed files. In an existing ignored `.env` (create it from `.env.example` only if it does not exist), configure e.g.:

```dotenv
ROUNDS_WHISPER_EXE=C:/tools/whisper/whisper-cli.exe
ROUNDS_WHISPER_MODEL=C:/tools/whisper/models/ggml-base.bin
```

Restart. In a supported desktop browser, use a separate tab playing an authorized synthetic spoken fixture. Select Record call, confirm participant permission and choose **Check audio sources**. Select that browser tab with tab-audio sharing enabled and grant microphone permission. Verify that each individual meter responds and then start recording. The worklet mixes microphone and shared audio to silent-output 16 kHz mono PCM; no video track is connected to the audio pipeline. Stop sends the WAV for local transcription. Discard, expiry, successful persistence, reset and server startup cleanup remove temporary audio. After a transcription failure a single explicit retry is available within 15 minutes; expiration purges the audio. Recording is limited to one active call and one hour of PCM samples, with a bounded reconnect window. Availability depends on OS/browser permissions and the installed transcriber. This is not an automatic dialer or phone tap.

The recording socket is `/api/audio/v1`, separate from the MCP endpoint. An owner session issues a one-use ticket. Frames carry sequence and sample offset; ACKs, duplicate checks and bounded buffers prevent silent guessing. A browser restart cannot reconstruct unsent frames. Retained audio stays in the OS user's temporary directory, not the Git repository, web server root or SQLite backup. Do not use real patient data.

## Connect a local agent

Open Settings → Agent connections → Enable local MCP. Name each client separately; copy the one-time token into that client's private environment. Connection tokens last up to 24 hours; server restart, demo date change or reset invalidates them. Revoke a connection when finished. Do not paste secrets into a model prompt, repository, issue or transcript.

Codex user configuration template:

```toml
[mcp_servers.rounds]
url = "http://localhost:3001/mcp"
bearer_token_env_var = "ROUNDS_CODEX_TOKEN"
```

Claude Code MCP configuration template:

```json
{
  "mcpServers": {
    "rounds": {
      "type": "http",
      "url": "http://localhost:3001/mcp",
      "headers": { "Authorization": "Bearer ${ROUNDS_CLAUDE_TOKEN}" }
    }
  }
}
```

Set the corresponding environment variable privately in the client environment, restart the client as necessary, and verify the handshake in Settings. Templates are also present in the UI. No external client configuration is edited by Rounds. These templates are intended for local clients; hosted agents generally cannot reach your computer's localhost. Official client compatibility must still be checked.

The five discoverable tools are `rounds_status`, `rounds_request_capture`, `rounds_request_status`, `rounds_read_excerpt`, and `rounds_propose_interaction`. The owner must approve capture requests. An approved call request says to open a practice and start permission checks; it cannot open the microphone. An inbox request starts only a configured, owner-approved Gmail sync. The agent cannot obtain OAuth credentials, live audio, arbitrary message IDs or the owner's write APIs.

From an open review, select a connection, preview the capped filtered excerpt, and confirm sharing. Hand the tool the grant ID, not the raw source. Grants expire in five minutes, are bound to the source, client and revision, and can be revoked. The client proposes a note/outcome with exact supporting quote(s) from the shared excerpt. Inspect and apply a proposal, then separately Save interaction. Filtering is best effort; only approve synthetic data. Exact-quote validation is not a semantic entailment guarantee.

## Original implementation verification and outstanding checks

See [current verification notes](verification.md) for submission checks.

| Area | Result |
| --- | --- |
| Original CRM regressions | 15 existing tests retained |
| New integration/unit tests | 8 passed: business photo upload and reset, call acceptance, scope/quote checks, binary socket to WAV, worklet mix, local retry, actual pre-v2 schema migration/backup, 11-page Gmail continuation |
| Offline evaluation | 12/12 practices; active/later ordering passed |
| Production build | Passed with installed dependencies; both landscape assets now bundled |
| Browser proof | Not achieved. Interactive preview timed out; local headless capture returned no screenshot. Contrast, mobile, rapid theme toggles, frame timings, accessibility, manual walkthrough remain unmeasured |
| Real recording/transcription | WAV/header/PCM and worklet tested synthetically; no installed Whisper model or real two-track browser recording verified |
| Gmail | Mocked provider checks passed; no live account or real OAuth test |
| MCP | Direct authenticated JSON-RPC harness verified; official MCP SDK and actual Claude Code/Codex handshake not tested |
| Third-party components | React Bits and MCP/WebSocket SDK installation not possible due network/DNS. Native CSS/Web Animations and a bounded local transport are used instead. The WebSocket transport accepts complete masked messages, not extensions or fragments; it is not a general-purpose production transport |
| Audio cues | Existing original Web Audio cues retained; no new third-party sample downloads or listening test |

Run `npm test`, `npm run eval` and `npm run build` after changes. Before claiming full release proof, perform the visual sizes/theme/contrast checks, record the motion workflow, verify a real authorized synthetic two-source call with the installed transcriber, and pair both official clients. Then exercise denied permissions, offline and resume paths, screen-reader/keyboard navigation, Gmail with a synthetic account and a restart during processing. Do not deploy publicly or use clinical data until these checks and appropriate security/privacy review are complete.
