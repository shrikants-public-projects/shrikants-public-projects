# Reviewer walkthrough and recording guide

Use browser zoom at 100% and a 1440 × 900 viewport for the main recording. Start Rounds using the README. The no-key demo uses reviewed insights and local draft templates. Say “demo insight” or “draft” in the recording. The app creates editable text and copying it does not send an email.

Before each scenario, open **Demo date**, select **Reset demo**, and select **Confirm reset**. The reset restores all sample records and 1 Sep 2026 and clears local edits. On a small screen use **Back** to return from a practice to the list.

## Main recording · about 2½ minutes

| Time | On screen | Expected result and suggested narration |
|---|---|---|
| 0–15s | Open **Today** and point out the demo date. | Central Avenue is selected at desktop width. “I start with six active items. Two are time-sensitive. The demo date puts us just after the last sample interaction.” |
| 15–35s | Select **31 Aug email** under **Evidence**. | The timeline focuses Julia Morris’s request to talk about implementation. Show Julia and Kevin in Contacts. “I can go straight to the note behind this recommendation.” |
| 35–60s | Scroll back to the action. Open **Draft reply**, edit one sentence, select **Copy draft**, then **Save and close**. | The draft asks Julia for availability with Kevin. Six items remain active. Copy feedback appears or the body is selected for manual copying. |
| 60–80s | Select **Done**, then **Undo** in the confirmation, then **Done** again. | Active count goes 5 → 6 → 5. Parkview becomes selected after marking it done. |
| 80–100s | Read Parkview’s recommendation. Choose **Snooze**, **Tomorrow**, and **Save reminder**. | The recommendation asks you to verify whether Sep 15 is feasible. Parkview moves to **Later**, with four active items left. |
| 100-125s | Open **Practices** and enter "Laura" in search. Clear search, then search "Oak". On mobile, tap the matching result. | Evergreen waits for September planning. Oak & Pine shows no immediate action for the resolved delay issue. |
| 125–150s | In Oak & Pine, select **Log interaction** and add the interaction below. Open **Today**, then reload. | The callback appears in the queue and survives reload. There are five active items in this continuous take. |

For the last step select **Megan Brooks**, **Call**, and **1 Sep 2026**. Enter “Megan says the delay returned this morning and asks for a callback.” Choose **Follow-up needed**, enter “Call Megan about the recurring delay”, and select **Save interaction**.

## Optional extras for the reviewer or recording

- In a practice detail, click **Add photo**, select a synthetic or authorized sample image and verify it in the directory. Replace or remove it by using the photo controls.
- In Settings, click **Try sample email**. Open **Review imports**, inspect the original message and match, and accept it after choosing an outcome. Context-only acceptance leaves the active queue unchanged. A pending import does not add an interaction.
- Toggle the theme to view the matching day/night backgrounds. Settings offers scenery and optional interface sound controls.
- Open the call capture panel and demonstrate the synthetic transcript import if desired. Leave real microphones and external accounts disconnected unless they have been separately tested with synthetic data. The optional integration setup is documented in [integrations.md](integrations.md).

## Independent checks

For the Glass visual take: start on Today, inspect the two urgent cards, open Julia's
source evidence, mark Done, switch to Settings, then activate Dark. Review the
settling positions and radial sweep; use the same sequence at mobile width.

Additional settings checks: enable sound and preview; verify mute takes effect
immediately. Enable voice notes and insert the sample transcript into an Oak &
Pine Call; save a follow-up. Try the sample email in Settings, verify the Today
review count without changing the active follow-up count, review/save, and
verify original-source disclosure. Repeat the sample to check deduplication.
Test 11 rapid theme switches, reload, keyboard focus, reduced motion, forced
colors, 320px width, and 200% zoom. Test Gmail only with synthetic credentials.

| Scenario | Steps and expected result |
|---|---|
| Snooze across the demo clock | Snooze Parkview to Sep 2. Reload. Open **Later** and verify it shows a reminder. Set the demo date to Sep 2 with **Apply date**. Parkview appears once under **Needs attention**. Restore Sep 1 and it returns to **Later**. |
| Contact search and event types | Search for “Daniel Kim” in **Practices**. Northstar opens. Sarah is the proposal contact. **Last contact** reads Aug 23 while Aug 29 appears as an internal note. |
| Completed work and a new request | Mark Central Avenue done. From **Completed**, open it and log a **Context only** note, then reload. It stays completed. Log a later **Follow-up needed** event for Julia. The new task appears with its own evidence. |
| Conditional waiting | Set the demo date to Sep 15. Open Evergreen. It should say **Review the status internally**. The primary action is **Log update**. |
| Draft persistence | Edit Julia’s draft and select **Save and close**. Reload and open **Draft reply**. Both fields retain the edits. |
| Reset confirmation | Open the reset prompt and cancel. Verify the edits remain. Then confirm reset. Verify Sep 1, 12 practices, 56 source events across the directory, six active items, and the original Julia draft. |
| Responsive and keyboard | Check 1440 × 900, 1280 × 720 and 390 × 844. The mobile list opens a full-width detail, and **Back** returns to the list. Tab through actions, open a sheet, and press Escape. Verify focus is visible, controls are usable and the page does not scroll horizontally. |
| Optional live take | Configure the key and model. Open Central Avenue, choose **Refresh with AI**, read the data notice, and confirm with synthetic data. Verify **AI insight** and click the evidence. To exercise the error path, restart with an invalid key and use an uncached practice. The sheet should offer a retry while the existing insight remains accessible. Keep credentials out of frame. |
