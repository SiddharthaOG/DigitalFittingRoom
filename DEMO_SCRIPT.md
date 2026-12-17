# DigitalFittingRoom — 3-minute demo script

**Recording target:** 1920×1080, 16:9, clean browser session, no personal notifications or credentials.

**Release-state note for this script:** The B1 API and mock demo endpoint are live. The production web UI has not yet merged the Stage 2 catalogue/consent screen, so the script uses the deployed site for the visual experience and a single PowerShell request for the backend demo. Do not imply the new in-page RUN DEMO TRY-ON button is already on production.

## 0:00–0:20 — Cold open

**Visual direction**

Open on the most legible garment-to-human scene. Start the particle transition within the first 5–10 seconds; do not begin with a title card or team introduction. Let the particle movement occupy the frame.

**Voiceover**

“A product page can show you a garment on a model. But it cannot show you what you came here to understand: how that choice might look in your own context. In Rithum's 2025 survey, 61% of consumers said wrong size or fit was the top reason they returned clothing or shoes. We wanted to make that uncertainty more visual.”

**On-screen text**

- “61% — wrong size or fit cited as top clothing/shoe return reason”
- Small source label: “Rithum, 2025 Global Returns & Profit Impact Report”

**Editing note**

Keep the statistic visible briefly and small. Do not say that 61% of all apparel orders are returned; it is a survey response about the reason for returns.

## 0:20–1:30 — Live experience and demo flow

### 0:20–0:35 — Enter

**Visual direction**

Show the live site loading into the editorial garment experience. Hold the garment view long enough to establish the product. Show the available swatches only if the deployed build presents them correctly.

**Voiceover**

“This is DigitalFittingRoom: a cinematic fitting-room experience built around the transformation, rather than a form and a loading spinner.”

### 0:35–0:55 — The morph

**Visual direction**

Scroll deliberately through the particle transition. Show the garment surface dissolving and resolving into the human form. Capture a close-up so viewers can understand that this is a 3D particle system rather than a video crossfade.

**Voiceover**

“The centrepiece is a custom particle transition. The current source defines 50,000 points for the garment and human surface studies. Scroll becomes part of the interaction and turns the transformation into the story.”

**On-screen text**

- “50,000 points”
- “React Three Fiber · Three.js · GLSL”

### 0:55–1:30 — The mock demo job

**Visual direction**

Switch to a clean terminal beside the live site. Run the POST request once, then poll the returned tryon_id. Keep the command and output large enough to read. Return to the site while the mock job completes.

**Voiceover**

“Behind the visual experience is an asynchronous API. The production B1 contract creates a session with explicit consent, selects a catalogue garment, creates an idempotent try-on job and polls that job by its application ID. For this demo, the provider result is mocked. The preview image is labelled as a demo asset, so we do not present it as a real Clothsy rendering.”

**PowerShell command — execute once per recording**

~~~powershell
$api = "https://digital-fitting-room-api.onrender.com"
$demo = Invoke-RestMethod -Method Post -Uri "$api/demo/tryon"
"Session: $($demo.session_id)"
"Try-on:  $($demo.tryon_id)"

do {
  Start-Sleep -Seconds 2
  $job = Invoke-RestMethod -Uri "$api/tryons/$($demo.tryon_id)"
  "Status: $($job.status)"
} while ($job.status -in @("queued", "processing"))

$job | ConvertTo-Json -Depth 8
~~~

**Show in the output**

- status = done
- result_url = the public mock-result preview asset
- fit.status = insufficient_data
- fit.overall_score = null
- fit.recommended_size = null
- end_to_end_ms as returned for this individual job

**Production note**

POST /demo/tryon creates one new synthetic session and one job. Do not repeat it just to get a cleaner terminal capture; reuse the captured response/job for edits. Do not upload a personal photo for this mock demo.

## 1:30–2:10 — Under the hood

**Visual direction**

Cut to a simple architecture card. Animate the request flow from browser to FastAPI to Neon, then show the mock provider boundary. Keep the words “MOCK PROVIDER” adjacent to the provider box.

**Architecture card**

~~~text
React + R3F + Three.js
        |
        v
FastAPI on Render
  | sessions
  | garment catalogue
  | idempotent try-on jobs
  | status by tryon_id
        |
        +------> Neon PostgreSQL
        |
        +------> Mock provider + demo preview asset

Future: verified Clothsy provider path
~~~

**Voiceover**

“The backend owns the session and job lifecycle. The browser polls the application try-on ID, not a provider ID. The B1 API requires explicit consent and enforces idempotency, so retrying the same request does not create duplicate work. We also made a deliberate product decision: without verified body measurements and validated fit logic, the system returns insufficient_data instead of inventing a fit score.”

**On-screen text**

- POST /sessions — consent required
- POST /tryons — stable idempotency key
- GET /tryons/{tryon_id} — independent job status
- “Fit score: null until evidence exists”

## 2:10–2:45 — Field proof and honest limits

**Visual direction**

Show the current two-garment catalogue and M reference chart values (shoulder 44 cm, waist 102 cm, hem 104 cm for The Everyday Tee). Label them “GARMENT REFERENCE MEASUREMENTS — NOT A FIT SCORE.”

Then show a clean limitations card.

**Voiceover**

“The catalogue includes reference garment measurements, but those measurements are not a recommendation for an individual body. The live provider result is still mocked, and the current response makes that explicit. We have not yet added a verified fit model or claimed real-world fit accuracy.”

**Field-test slot**

After the two-person usability test is actually completed, replace this card with the real observation:

- Task completed by Participant A and Participant B (use anonymous labels).
- One specific point of confusion from each participant.
- One exact, consented quote from each participant.
- The fix made, with its commit or PR reference.

Until that test exists, show **“Two-person field test pending”**. Do not fabricate a quote, photo or result.

**Limits card**

- “Clothsy rendering: mock mode”
- “Fit confidence: insufficient_data”
- “Size chart: reference measurements”
- “Stage 2 production UI migration: pending merge”

## 2:45–3:00 — Close

**Visual direction**

Return to the strongest full-body particle/human composition. Let the camera and composition settle. End on the project name and tagline.

**Voiceover**

“DigitalFittingRoom starts with a simple idea: make the garment easier to imagine before checkout. We have built the visual experience and a consent-aware, idempotent backend foundation. Next is verified Clothsy processing and fit intelligence that earns its confidence.”

**Final frame**

- DigitalFittingRoom
- “From garment to human.”
- “Visualize before you buy.”

---

## Recording checklist

- [ ] Confirm the live URL and production deployment before recording.
- [ ] Start the particle transition within the first 15 seconds.
- [ ] Confirm the source still defines 50,000 particles before showing that figure.
- [ ] Use the live production web UI for the visual demo; do not show Stage 2 UI as live until it has merged and deployed.
- [ ] Run POST /demo/tryon only once and save its response for editing.
- [ ] Show the returned status and fit payload; do not substitute a fabricated score.
- [ ] Label the mock result asset “DEMO PREVIEW — NOT A CLOTHSY RENDER.”
- [ ] Keep API keys, database URLs, personal images and browser account details off-screen.
- [ ] Use only actual participant feedback after the field test; otherwise show “field test pending.”
- [ ] Do not claim live Clothsy API calls, real fit accuracy, or a completed user study.
- [ ] Keep the finished video at or below 3:00.
