# Rounds • Glass, motion and interaction capture

> Historical implementation brief, retained for design rationale. See the repository README for the current app.


**Sol implementation brief** · Existing React + Vite + Node + SQLite app · Baseline `f50c135`

## Paste this into Sol

```text
Work in the existing rounds-micro-crm Git repository. Read AGENTS.md if present, README.md, docs/walkthrough.md and docs/Rounds-Glass-Sol.md in full. Open docs/Rounds-Motion-Study.html locally to understand composition, gesture and timing. This is a design study with sample data. Build on the live React components, API, SQLite records and existing action logic. The written brief governs data, accessibility, behavior, and acceptance. Match the study’s visual hierarchy. Use the two supplied images for material and color only.

Implement every pass in order, including the working capture paths, Settings, sound assets and browser checks. First inspect git status, existing code, dependency availability and the current render. Preserve unrelated changes, stored data and the working no-key demo. Keep the product runnable after each pass. Fix failures before moving on. If a provider, package, browser or credential is unavailable, finish the independent work, exercise the adapter with deterministic fixtures, and identify exactly which real-world check remains open. Never simulate a live connection or claim an unrun check. Avoid scope additions and rewrites.

For the design review, show Today in both themes at desktop and phone sizes, the opened Julia card, the Parkview handoff, and the email review state. Compare each to the rejection criteria and correct it. Run the existing suite, the twelve-case evaluation, production build and walkthrough on a separate temporary database. Report changed files, test outcomes, visual evidence, sound provenance, setup steps, remaining blockers and the local commit. Keep the repository local. Do not publish, contact anyone, use a real mailbox or send private data during development.
```

## The first five seconds

**Product.** A single owner needs to keep promises to practices and remember a conversation when the phone rings.

**Character.** Quiet, tactile, precise. A caller is waiting. The next action deserves more visual weight than the controls.

**World.** A pale glass desk with two translucent appointment slips and a readable open folder. In dark mode the desk becomes smoked graphite. Keep the Rounds name and overlapping-disc silhouette.

**Moments.** Julia's request arrives slightly raised. When the owner finishes it, Parkview takes its place and the owner sees the capacity check. The second memorable moment is a slow circular sweep from the theme button.

**Signature.** A soft optical disc sits in the clear corner of a time-sensitive slip. The saturated disc identifies the selected urgent request. Its quieter neighbor still carries an explicit timing label. The disc visually connects to the overlapping circles in the existing mark. No severity score or clinical meaning.

### What changes and why

| Current source | Problem to solve | Direction |
| --- | --- | --- |
| `styles.css` frame, corner forms, apricot disc and contour | Decoration repeats in three places with no relationship to the selected request. | Remove the green surround and contour. Spend that color on the actual urgent work. |
| `Today.tsx` | A scheduling request and a routine check-in share the same row shape and dot. | Give the first two urgent items a raised surface with a printed timing line. Keep routine work as tightly aligned rows. |
| `PracticeDetail.tsx` | The header, duplicate evidence lists and profile data compete with the action. | Lead with a short verb phrase, a reason, one original quote and the action strip. Keep all citations available. |
| `App.tsx`, `Sheets.tsx` | Two destinations, instant selection changes and manual logging only. | Add Settings. Show the capture entry points in context. Keep the owner in control of the saved record. |
| `fixtures/insights.json`, deadline rendering | Julia said “this week”. The fixture's 4 Sep is an inference. Chris asked about feasibility **before** 15 Sep. | Preserve their language and encode the distinction in data. Never print “Requested by 4 Sep” for Julia. |

## Pass 0 · Establish the baseline

1. Record the current commit, working tree and available tooling. Read `src/{App,Today,Practices,PracticeDetail,Sheets}.tsx`, `src/{api,types,format}.ts`, `src/styles.css`, `shared/`, `server/`, `fixtures/`, `scripts/eval.mjs` and the tests. Adapt to any later code changes. The app uses a native Node HTTP server and SQLite. Keep those boundaries.
2. On Node 24.12.0, capture a baseline of Today, Practices, a log sheet and the empty state in an isolated copy. Use a fresh install in a disposable checkout. Preserve a working dependency tree if the registry is offline. Use the existing scripts. Inspect the page before calling a screenshot a pass.
3. Add a supported temporary DB path for smoke tests if needed. Seed via the existing import transaction. Never reset the owner's `.rounds` directory. At 1 Sep 2026 there are 12 practices, 15 contacts, 56 events and 6 active requests. Two urgent, four follow-ups, four later and two quiet. Keep the seed CSVs byte-for-byte intact.
4. Agree on one state path. Existing snapshot and server priority rules own actions. The URL owns view and explicit selection. Device preferences own display and sound. SQLite owns capture records and deduplication. AI offers suggestions. A visual transition never commits business state.

**Exit** — Identify the exact six active practices and record baseline test results before styling.

## Pass 1 · Compose the resting screen

Work in this order across all screens. Set spacing, color, icons, copy, typography, layout, details, optical artwork, then motion. Get a convincing still in both modes before adding animation.

### Desktop

- At 1440 × 900 use a centered 1280 px content area. At 1280 × 720 use 32 px side margins. Header 88 px tall, wordmark left, centered three-way navigation, demo date and a round 44 px theme control on the right. Keep the header on screen. Use a 24 px gutter and approximately 47/53 columns. Leave 28 px below the work area. Scroll columns independently. Left is on the desk itself. Right is one continuous raised reading surface.
- **Today** sits above “2 time-sensitive · 4 follow-ups”. Do not add a welcome line, graph, KPI row, or introductory paragraph. Put “Needs attention” above two equal-width slips, 16 px apart, about 208–228 px tall. Use an upper strip for timing and the disc. Below it fit practice, one verb-led action and contact. The full slip is a single real button. The arrow belongs to that button. Aim for 3–4 lines of text below the timing. Keep long names and dates intact. Allow extra height when needed.
- First slip reads **This week / Central Avenue Dentistry / Arrange an implementation call / Julia Morris**. Second reads **Before 15 Sep / Parkview Dental Studio / Check onboarding capacity / Chris Evans**. Source shortened text through reviewed fixture fields or a generic presentation helper with fallback to the real title. Avoid switches on IDs in production. For 1 urgent use a single wide slip. For 3+ keep the first pair and add compact urgent rows before ordinary follow-ups. Zero urgent removes the section entirely.
- **Follow up soon** has four flat rows in server order. Each row shows practice, concise action and contact. A small aligned chevron indicates opening. Use 64–72 px rhythm and hairlines between rows. Later and Completed follow as disclosures with counts. At 720 px height keep both urgent cards, the first two follow-ups and the primary action visible. At 900 px aim to see all six active items. Avoid a second outer card around the stack.
- The right sheet shows practice name, prospect/customer, last external contact, and **Log interaction**. Then the action title “Arrange an implementation call”, one sentence explaining Julia's request, her original 31 Aug email and **Draft reply**, **Snooze**, **Done**. Put Dismiss behind a labeled overflow menu. Keep Done easy to find. A selected card has a fine keyline, visual lift and accessible current state. The selected practice and matching detail must agree during every transition.
- Show the anchor event as a short, verbatim excerpt with date, type and contact. **View evidence (3)** exposes all action citations and focuses each original timeline item. Derive the count from unique IDs. Show the relationship brief, contacts and reverse chronological history below. Give summary citations their own disclosure, avoiding a second row of identical links. Keep the stale label and latest visible note together. Distinguish internal notes from external contact.
- Parkview's detail says **Check onboarding capacity** with **Log update** as its primary action. No guaranteed slot. Waiting shows the condition and **Set reminder**. Done shows **Reopen**. Quiet practices show the supporting evidence and **Log interaction**. The prior completion and snooze rules continue to apply.
- **Practices** shares the detail. Keep search by practice, person or email, All/Customers/Prospects, last contact, status and next step. A filtered-out practice cannot remain in detail. Preserve selection, query, scroll and keyboard focus on return. Clear filters and no-result states must work.
- **Settings** is one readable column up to 800 px with section dividers, labels left and controls right. Use Appearance, Sound, Interaction capture and AI. Show last sync result, review count, disconnect and retry only when applicable. Keep Reset demo in the existing date menu. No grid of provider logos.

### Phone and narrow widths

At 900 px and below, use list → full-width detail → Back. At 390 × 844 give the content 16 px gutters. Put the mark, compact date and theme button in a single top row. Dock the same three-way nav at the bottom with safe-area padding. One semantic nav tree, repositioned with CSS. Reserve its height plus 16 px in the scroll area. Stack the urgent slips vertically as shorter horizontal cards, with a 60 px isolated disc at the right. Show both and at least the first routine item without horizontal scrolling. At 320 px allow all labels to wrap. Keyboard-open forms must scroll to their submit button. Suppress the dock while a modal is open. Restore focus and list position on Back, including browser Back.

### Token sheet

| Role | Day | Night |
| --- | --- | --- |
| Desk | `#F0F1F3` | `#101216` |
| Reading sheet | `#FCFCFD` | `#1B1E24` |
| Glass | `rgba(255,255,255,.70)` | `rgba(43,47,56,.76)` |
| Text / secondary | `#191B20` / `#545C68` | `#F4F5F7` / `#B1B8C4` |
| Hairline | `rgba(22,28,38,.11)` | `rgba(235,240,255,.14)` |
| Primary fill / label | `#20232A` / `#FFFFFF` | `#F3F4F8` / `#14171D` |
| Timing text / focus | `#922F45` / `#315BC3` | `#FFADB9` / `#A7C2FF` |

- Typography uses one variable sans, preferably local DM Sans, fallback Segoe UI, system-ui, sans-serif. Bundle a licensed Latin woff2 and its notice if available. Use 40/44 medium for Today, 30/36 medium for the recommendation, 22/28 medium for a practice, 16/24 for body, 14/20 for metadata. On mobile use 32/36 and 26/32 for the two largest sizes. Tighten large titles by 0.03em. Normal tracking below 20 px. Tabular dates. Sentence case throughout.
- Spacing scale 4, 8, 12, 16, 24, 32, 40. Radius 28 for the sheet, 24 for slips, 12 for actions. Full rounding only on the navigation track, its thumb and round icon controls. Lucide at 18–20 px, 1.7 stroke. Controls and hit areas at least 44 × 44. Check text at 4.5:1, focus and meaningful non-text elements at 3:1 against their actual backgrounds.
- Use glass only where material overlaps something — nav, urgent slips and sheets over a scrim. A single 14–18 px backdrop blur, slim top edge and soft neutral contact shadow. Use an opaque fallback with a visible outline for unsupported blur, transparency reduction and forced colors. Keep text on a calm, nearly solid field. No nested filters, colored shadows, giant background orbs, iridescent headings or glossy effect on every button.
- The first image supplies milky edges, tight stacking, gentle pink refraction and dark neutral text. The second supplies one asymmetric, softly focused optical disc. Build it as a clipped circle with a warm apricot upper-left reflection, a diagonal raspberry body, a dark plum crescent at lower right and a small reflected patch. Soften the interior while keeping the silhouette legible. Use a faint offset echo on the selected card. Parkview uses a muted apricot/ink variant. Clamp each to 72–92 px on desktop. Keep at least 12 px of clear space around text. The illustration is decorative, static at rest and hidden from assistive tech. The references' tilted camera, blurred writing, patient language and six-tile poster are outside the product.

**Exit** — At rest a person can name the practice, the owner’s next step, the reason and the primary button in five seconds. Cover the disc with a hand. Priority and selection must still make sense.

## Pass 2 · Choreograph the transitions

Use CSS and the Web Animations API where sufficient. Prefer `cubic-bezier(.22,1,.36,1)` for settling. Feedback begins on input. Reserve the longer curve for the theme change.

| Cause | Response | Boundaries |
| --- | --- | --- |
| First snapshot or a new urgent request | Slip face rises from +10 px and .982 scale to rest over 320 ms. The second trails by 52 ms. | Key by request key and urgency transition. Run once per arrival. Keep text present. Skip on passive focus, refetch, reload of seen work or ordinary tab switching. |
| Hover or keyboard focus | Face lifts 3 px, the small echo moves 2 px behind it over 160 ms. Press settles by 1 px for 80 ms. | Keep the button’s hit box fixed. Animate an inner surface. Clamp travel. No tilt of text, pointer pursuit, loop, vibration or hover sound. |
| Open a request | The selected keyline appears immediately. Transition the detail over 180 ms with 5 px of travel. | Keep list scroll. Update the actual data synchronously. Cancel older effects. The detail stays interactive. |
| Done or Snooze | On successful write, fade and lower the departing slip 6 px over 140 ms. Neighbors settle into measured final positions over 240 ms. | Use stable keys and FLIP transforms. A failure leaves the request selected with a retry. Announce the changed count and offer Undo. |
| Change destination | A single translucent thumb glides behind Today, Practices or Settings in 280 ms. Label color responds in 120 ms. | Real links and aria-current. Measure after font load, resize and route change. Use translate and scale on a separate layer. Retarget mid-flight from the current pose. A resize snaps silently. |
| Open sheet | Scrim eases to 20% and the sheet travels 12 px in 210 ms. Return in 150 ms. | Native dialog semantics, Escape, focus return. Do not remount the draft on theme changes. |

### Theme sweep — one writer

1. Store one device preference `system | light | dark` with a versioned key. Resolve at first paint in `index.html`, including color-scheme. Use the same resolver in React. Storage failure falls back to memory. The button selects the opposite resolved mode. Settings also offers System. Subscribe to OS changes only in System mode.
2. Measure the **button center** in viewport coordinates, including keyboard activation. Set radius to `Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 2`. Use the selected Settings control as origin if activated there.
3. With same-document View Transitions, apply the next mode exactly once in the update callback. Animate the new root snapshot from a 0 px circle to the measured radius in **820 ms**, easing `cubic-bezier(.33,0,.22,1)`. Keep the old root static underneath. Disable default crossfade and blend. Both directions expand from the control. The new DOM is the final state.
4. Use a monotonically increasing intent ID, skip any previous transition and guard outdated callbacks. Fallback commits the intended mode idempotently if the API fails. Avoid toggling inside effects, transition completion handlers, storage listeners or MutationObservers. Cross-tab updates apply once without echo. Theme works during an API outage. No network dependency.
5. Reduced motion, hidden document, unsupported transitions, initial hydration and OS updates apply immediately. Test 11 rapid presses from Light, resize during reveal, OS changes, refresh and Back. Final result must be Dark after 11 presses, with no continuing DOM writes, flash, lost input or scroll jump.

### A small Hairline gesture

Use a **three-slip in-tray** only in the capture review area. A lip, two rails and three rounded paper edges make its silhouette recognizable. A single 1.25 px neutral stroke carries the shape. Hovering or focusing a pending row raises its matching slip 4 px, then the nearest edge 1 px after 28 ms. Limit to the first three visible rows. The count and subject live outside the drawing. At zero show the empty tray. Keep selection, focus targets and text in real HTML. Sleep at rest, offscreen and under reduced motion. This is a small product detail, with no separate tour, iframe, demo cursor or animation engine required in production.

**Exit** — Record a normal interaction and scrub it at quarter speed. There is exactly one cause for every motion. Reject flickering hover edges, a second moving thumb, clipped shadows, repeated urgent entrances, automatic selection loops and text sliding under a finger.

## Pass 3 · Sound and Settings

Source from [Kenney UI Audio](https://kenney.nl/assets/ui-audio), a 50-file CC0 library. Audition the actual pack. Pick a dry quiet switch, a soft rounded click and a restrained confirmation. Avoid invented upstream filenames. A second free library is optional if the first lacks a suitable sound. For Freesound use only individually verified CC0 clips with their source pages. Download at build authoring time. No runtime API key, sound CDN or permission request.

| Local asset | Trigger | Target |
| --- | --- | --- |
| `tab.wav` | Intentional destination change or theme selection | 30–55 ms, felt switch |
| `open.wav` | Explicitly opening a different urgent slip | 45–80 ms, low tap |
| `settle.wav` | Successful Done, Snooze or saved interaction | 90–150 ms, muted latch |

Trim silence and tails, use tiny fades to remove clicks, mono, modest consistent volume. Keep all three under 100 KB together. Store in `public/audio/` and record original filename, author, source URL, exact license and edits in `docs/audio-credits.md`. Verify WAV response MIME in production since the current static map lacks it. Confirm file content decodes. If downloads fail, use a clearly documented, locally synthesized Web Audio fallback for the same three cues. Report the outstanding source-asset check.

Sound starts off. Settings offers **Interface sounds**, **Volume** with 25% default, and **Preview sound**. Persist preferences per device. Resume audio only on a trusted gesture. Preview is deliberate and bounded. Muting immediately stops active sources. Suppress duplicate events within 100 ms, and skip stale or unfocused playback. Remain silent on load, hover, keyboard traversal, failed writes, automatic selection, incoming sync, dictation and repeated refreshes. Keep all visual and screen reader feedback independent of audio.

**Exit** — Confirm silence on first load, one cue for one user intent, no confirmation before success, and no playback after mute or while recording. A failed audio decode never interrupts navigation.

## Pass 4 · Let the owner speak a note

**Settings → Interaction capture → Voice notes** enables the feature and offers language selection. **Log interaction → Dictate** is where the user actually speaks. This captures an owner's recap after a call. Do not continuously listen, record another participant or infer that dictation itself was a call.

- Use an adapter with start, stop, abort and normalized interim/final/error events. Feature-detect browser recognition, on-device processing and language-pack checks. Prefer on-device recognition, initially English (India) with English (US) selectable. Show available, download required, unsupported and denied states truthfully. A missing pack requires a user-initiated install. Never silently fall through to remote recognition.
- A separate opt-in may offer browser-provided recognition where the browser might send audio to its service. Explain this first. If unavailable keep typing and paste fully functional. Request microphone access only on **Start dictation**. In a test environment use mock events or the explicitly labeled **Try sample transcript**. This sample does not activate a microphone.
- The control moves through Ready → Listening with elapsed time and **Stop** / **Cancel** → editable transcript → **Insert into notes**. Put interim text apart from committed text. Track result indices to handle corrections without repetition. Preserve all typed notes and append once. Let the user change contact, type, date, notes and outcome before **Save interaction**.
- Stop after 60 seconds, on close, navigation, device loss, unmount or reset. Invalidate late callbacks by session token. Release tracks if used. Never retain raw audio. On denial or silence keep the owner's text. Pause cues while listening. If combined notes exceed the current 2,000-character limit preserve the text for editing and block saving with a clear message.
- Default outcome stays **Context only**. Offer **Suggest follow-up** only with explicit model consent, as in pass 5. Store the interaction through the existing validated write and request ID. Preserve last-contact logic. An internal note stays an internal note.

**Exit** — On Oak & Pine start a Call for Megan Brooks. Test with “Megan says the delay returned this morning and asks for a callback.” Edit, choose Follow-up needed, enter “Call Megan about the recurring delay”, save twice rapidly. One event, one new request with its own evidence, seven active items from reset. Deny permission and retry with typed notes.

## Pass 5 · Email intake, review and optional AI

**Default behavior** — Preparing an interaction is automatic. Committing it requires review. An owner can explicitly turn on **Auto-log exact matches as context** for a connected synthetic test inbox. An LLM cannot enable this, change a queue outcome, or bypass identity checks.

### First vertical slice, usable without credentials

1. In Settings expose **Import email**, **Try sample email**, a review queue and an optional Gmail connection. A compact **Review imports (n)** link appears near Today only when review is pending. Follow it directly to the queue. Pending imports stay out of Today counts, contact dates, evidence, prompts and timelines.
2. Accept pasted email text plus From, Subject and Date. Provide a deterministic synthetic incoming example from Megan's existing `.example` address at 1 Sep 2026 with the callback wording above, a stable message ID and a clearly labeled source. Run it through the same intake path as a provider message. Treat HTML and quoted instructions as untrusted content. Never load remote images, follow links or ingest attachments. Use plain text only. Preserve original evidence alongside editable proposed notes.
3. Match a normalized address exactly to one local contact and its practice. Trim and case-fold. Avoid display-name guessing, domain-only matching and aggressive normalization of plus aliases. Unknown or ambiguous senders require manual assignment. Validate membership on the server. Present From, matched practice, subject, message date, original excerpt, editable notes, type Email and outcome. Actions are **Save interaction**, **Ignore** and **Cancel**. A cancellation leaves the review pending.
4. Capture provenance separately from business data. In SQLite use an additive migration for a capture table with source, account key, external ID, source time, plain text, matched contact/practice, status, interaction ID and creation time. Unique key `(source, account_key, external_id)`. Normalize pasted input and derive a stable content digest when no ID exists. Retain a minimal deduplication marker for ignored items. A second import explains that the message was already seen.
5. Acceptance must be atomic. Factor the existing interaction insertion into a reusable function accepting an open transaction. Do not nest `BEGIN IMMEDIATE`. In one transaction claim the pending row, revalidate generation, date, ownership and fields, insert the interaction exactly once, link the source and mark accepted. Repeated requests return the existing result. Conflicting edits reject with 409. Refresh the snapshot after commit. A DB failure leaves the candidate pending. Concurrent polling and manual import of the same provider ID cannot duplicate it.
6. Use the demo date for eligibility. Keep dates before 1 Sep or after the selected demo day out of the save path. Explain the blocked date and retain the source date. Allow advancing the demo clock explicitly. Never rewrite message dates to today. Keep future content out of earlier snapshots and AI prompts. Prevent auto-log if the source time is invalid, subject/body missing, contact ambiguous, text over the limit or date ineligible.

### Optional connected mailbox

- Ship a working Gmail adapter gated on configuration. Developer setup uses a separate synthetic test mailbox only. Show **Needs setup** with exact steps when unavailable. Keep the no-key sample route visible. Do not connect an owner's real mailbox during testing.
- Use a server-controlled OAuth flow with state, PKCE, a fixed loopback redirect and the narrow read-only scope needed to read message bodies. Register the exact callback for dev and production. Google classifies `gmail.readonly` as restricted. Explain that Google grants mailbox-wide read access and that the chosen label is an application filter. Store secrets server-side. Use an OS secret store or ephemeral credentials with a reconnect-on-restart message. Exclude tokens, message bodies and raw errors from logs, URLs, snapshots and client storage.
- Require a chosen label and explicit **Start sync**. Default to review. Bound initial sync to 25 incoming messages from that label, with a clear older-message policy. Use a provider account identity, pagination, durable per-account cursor and message IDs. Poll every five minutes only while the app is open and the owner has enabled it. Support **Sync now**, last successful sync, bounded retry with backoff, expired-token reconnect, cancellation and **Disconnect**. Avoid concurrent polls across tabs. On stale history cursor, perform a bounded full resync with deduplication. Advance the cursor only after processed pages are durable. Label changes reset the cursor safely.
- Exact-match auto-log is separate, off by default and scoped to the selected label. Eligible inbound messages create ordinary **Context only** email interactions. Keep the source link, show a sync receipt and flag any ambiguous candidate for review. A context event cannot create a callback, undo a completion, or override a wait. Disconnect stops polling and invalidates outstanding results. Keep accepted history. Confirmed demo reset clears captures, cursors, dedupe markers and pending work, disables sync and clears local credentials. Retain device theme and sound choices.

### LLM suggestions

Use `server/insights.mjs` for the existing provider boundary, filtered aliases, strict output validation and error handling. Add a small, separate extraction schema for an unsaved candidate. Supply only the selected synthetic message or transcript after explicit confirmation. Exclude raw headers, signatures, email addresses, quoted threads, attachments, unrelated history and unnecessary identifiers. Explain the exact fields sent and the limits of redaction. Treat incoming text as untrusted data. Keep the demo functional without a model.

Return suggested notes, outcome, optional action text, optional review date, verbatim supporting span and timing type. Reject missing evidence, fabricated dates, invalid outcome combinations and unknown spans. Validate spans against the filtered text then map back to the local source. Keep provider-generated content separate until the owner applies it. Require owner confirmation before a suggestion changes an outcome. A conditional wait stays an internal check. Do not infer a budget approval, booked meeting, release date or guaranteed capacity. Discard results if the selected record, text revision, date, connection or reset generation changed. Leave manual edits on timeout or refusal.

**Exit** — Exercise the sample without credentials. Run adapter tests covering exact/unknown sender, duplicate, copied thread, HTML, attachment, injection text, future date, expired token, stale cursor, interrupted sync, disconnect mid-fetch and concurrent accept. A live provider check requires configured synthetic credentials. Report mocked and live results separately.

## Pass 6 · Protect existing behavior and prove the result

### File ownership

| Area | Existing files and likely additions |
| --- | --- |
| Shell | Extend `src/App.tsx` route parsing to today/practices/settings. Extract a single nav and preference controller. Keep URLs, Back, mobile focus, generation and draft guards. |
| Work | Adapt `src/Today.tsx`, `Practices.tsx`, `PracticeDetail.tsx`, `Sheets.tsx`. Share the existing queue item, evidence navigation, form validation and toast path. |
| Material | Keep tokens and component styles in the project CSS. Add narrow modules for theme transition and sound. Avoid a new component framework, global animation engine or canvas background. |
| Intake | Add Settings, review UI and speech adapter. Extend `src/api.ts` and `types.ts`. Extend `server/index.mjs` with validated same-origin endpoints, DB migration/reset in `db.mjs`, interaction write in `crm.mjs`, and focused email/sync modules. |
| Contracts | Update `shared/schema.mjs`, fixture validation and prompt/cache versions as needed. Read historical rows with a safe fallback. Preserve `requestKey`, server ranking, event order and the no-key path. |
| Proof | Extend existing tests and evaluation for regressions. Update README, audio credits, empty credential names in .env.example and the recording guide. |

### Release checks

| Test | Required observation |
| --- | --- |
| Fresh install, upgrade and restart | All original CSVs preserved. Existing database opens without reseeding. Drafts, snoozes and completed work survive upgrade. Reset restores the seed in one transaction. |
| Main take | Today starts at 6. Julia’s “this week” is visible. Inspect 31 Aug evidence. Edit and copy a draft. Count stays 6. Done → 5, Undo → 6, Done → 5. Parkview selected. Snooze tomorrow → 4. Add Megan's callback → 5. Refresh and verify. |
| Quiet and waiting | Search Daniel Kim. Sarah is the proposal contact. Northstar last contact is 23 Aug with 29 Aug internal note. Search Laura. Evergreen waits until the 15 Sep internal check. Oak & Pine and Maple Grove remain quiet at reset. |
| Stale work | Context-only after Done leaves the request completed. A new explicit request with a new anchor surfaces. A stale AI response cannot replace a newer edit, reset or date change. |
| Visual | Capture 1440 × 900, 1280 × 720, 390 × 844 in both themes. Check 320 px, 200% zoom, long names, zero and 3+ urgent, sticky nav, keyboard-open forms, no clipping, no overflow, focus, readable surfaces behind blur and at rest. |
| Interaction | Keyboard-only navigation, Escape, browser Back, no lost text on errors, no repeated sounds, rapid theme toggles, reduced motion, forced colors, no background movement or blur animation at idle. |
| Capture | Manual, voice adapter and pasted email work independently. Accepting a suggestion twice creates one event. No transmission on initial render. No Gmail or LLM credentials must still yield a complete usable app. |
| Integrity | Static assets serve in dev and production. Production tests run on temporary data. No secrets, database, OAuth state, downloads of entire sound libraries or scratch renders staged. |

Run from a clean disposable checkout in PowerShell. Stop the production server before starting development.

```powershell
npm ci
npm test
npm run eval
npm run build
npm start
# Open http://localhost:3001
# Stop with Ctrl+C
npm run dev
# Open http://localhost:5173
```

**Twelve-second visual review.** Use the real app and real state changes. 0–2 s, settle on the two urgent slips. 2–5 s, open Julia's email and reveal the original words. 5–8 s, mark Done and see Parkview take focus. 8–10 s, move to Settings. 10–12 s, switch to Dark and hold the final still. On a phone, start with a tap on Julia and use Back if necessary. Use this sequence for design QA. The separate full recording guide remains the owner's walkthrough.

**Reject the build** if a static screenshot looks like a grid of equally weighted frosted panels, if a colored element competes with the selected request, if cover art carries meaning by itself, if the owner must open Settings to dictate every note, if a connector claims an unverified connection, or if any animated success precedes a failed save.

### Technical sources and design credits

- The two supplied images guide material and optical treatment. The accompanying HTML is an offline motion study with synthetic preview sounds. Use it for art direction only.
- [Kenney UI Audio · CC0](https://kenney.nl/assets/ui-audio)
- [MDN · Custom circular view transitions](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API/Using)
- [MDN · Speech recognition availability and data handling](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) and [on-device recognition](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)
- [Google · Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) and [synchronization](https://developers.google.com/workspace/gmail/api/guides/sync)
- Design review adapted from [Unslop by Damir Sokolovsky](https://heydamir.design/unslop), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hairline informed the stable hit areas and tray gesture. Stageshow informed the short visual sequence.
