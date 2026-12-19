# Submission verification

The submission was checked on Windows with Node 24.12.0 and npm 11.6.2. The application source revision under test includes the glass interface, capture integrations and business photo functionality (`535a944`); subsequent submission changes affect documentation and ignored file patterns only.

| Check | Result |
| --- | --- |
| Automated suite (`npm test`) | 23/23 passed. Includes persistence/reset, action state, capture acceptance, mocked Gmail paging/disconnect, audio PCM/retry, MCP scopes/proposals and photo upload/replacement/removal. |
| Offline evaluation (`npm run eval`) | 12/12 practices passed, plus active/later queue ordering. No live model calls. |
| Production build (`npm run build`) | Passed. Both background assets and the audio worklet are included. Vite emitted non-blocking Lucide module-directive warnings. |
| Production HTTP smoke | Passed: built HTML, JS, CSS, both WebPs (correct MIME), worklet and a freshly seeded no-key snapshot (12 practices, 15 contacts, 56 original interactions, 2 urgent and 4 follow-ups). |
| Clean-source verification | Extracted committed source with `git archive` into a disposable directory. Copied only installed, version-matched packages from the lockfile (21 available packages, excluding unrelated packages), built, ran tests/evaluation and served a separate fresh database. |
| Fresh network dependency installation | Not verified: local `git clone` was blocked by the execution environment's Git shell permissions; `npm ci` in the archived source failed with an npm exit-handler error, and an offline retry reported `ENOTCACHED` for Zod. The lockfile and all dependency declarations are present; the extracted source check does not replace a fresh registry install. |
| Repository contents | No committed `.env`, database, private key, recording, or dependency/build directory found. Sample contact addresses use reserved `.example` domains. Common credential patterns were scanned across historical text blobs, with no matches. Historical design notes contained private Library reference URLs; those were removed from the current files, but earlier Git commits still contain the old references. The existing Git history was preserved. This is a targeted check, not a proof that no sensitive information can ever exist. |

Browser visual/mobile checks, rapid theme switching, sound playback and the actual photo selection interaction still need a manual browser pass. The optional live OpenAI, Gmail OAuth, Whisper speech transcription, microphone/tab capture and official Claude Code/Codex client integrations have not been verified against real providers/devices. Their local logic has the coverage described above; the demo does not require any of these services.

## Reproduce on a fresh machine

```sh
npm ci
npm run build
npm test
npm run eval
npm start
```

Open `http://localhost:3001` and follow the [reviewer walkthrough](walkthrough.md). A successful install on an unrestricted network, the core walkthrough and a refresh/restart persistence check are the final submission checks. The application uses a synthetic demo, not clinical records; do not use actual patient data for provider testing.
