# DigitalFittingRoom — 3-Minute Demo Video Script

**Target runtime:** 3:00  
**Format:** 16:9 screen capture with restrained motion graphics, clean voiceover and a minimal music bed.  
**Delivery rule:** Show the current Phase 1 build honestly. Use mock-provider responses for the recorded demo; do not imply that a live Clothsy transaction or validated fit analysis has occurred.

---

## 0:00 - 0:15 (The Problem)

**Visual**
- Open on a deliberately generic, cluttered e-commerce product page.
- Show a model photograph, a size dropdown and a checkout button.
- Briefly overlay a return label / parcel visual, then cut to black.

**Voiceover**
> Online fashion has a visualization problem. Shoppers are asked to judge fit from product photos that cannot show how a garment will look on them. The result is a costly returns cycle — often described as a six-hundred-billion-dollar problem across the global apparel industry. What if the fitting room started before checkout?

**On-screen text**
- “Buying blind.”
- “The returns problem is also a visualization problem.”

**Production note**
- The $600B figure must be accompanied by a credible, clearly scoped source in the final video or submission. Do not present it as a universally agreed annual figure without verifying its year, geography and methodology.

## 0:15 - 0:35 (The Reveal)

**Visual**
- Hard cut to the DigitalFittingRoom experience.
- Capture the Monument-style loader resolving into the interface.
- Hold on the dark olive garment in Act 1; let the composition breathe.
- Keep the cursor out of the hero composition.

**Voiceover**
> Meet DigitalFittingRoom. We are rethinking virtual try-on as an experience, not just another upload form. A cinematic interface sets the stage, with the garment as the starting point of the transformation.

**On-screen text**
- “DigitalFittingRoom”
- “From garment to human.”

## 0:35 - 1:00 (The Magic)

**Visual**
- Scroll deliberately through the transition.
- Show the garment surface dissolving into approximately 50,000 particles.
- Let the particles travel and resolve into the digital human.
- Include one close-up that makes the surface transition legible.

**Voiceover**
> The centrepiece is a custom particle transition. A GLSL shader drives the movement of tens of thousands of points between two visual surfaces — from the garment toward the digital human. Scroll becomes part of the interaction, turning a technical transition into the story itself.

**On-screen text**
- “50,000 particles”
- “Custom GLSL”
- “Garment → Human”

**Production note**
- Use the exact particle count only if the final frontend build is confirmed to render 50,000 particles in this scene. Otherwise update the overlay and voiceover to the measured count.

## 1:00 - 1:30 (The Flow)

**Visual**
- Navigate to the Try-On form.
- Click **“Add Your Photo”** and select a prepared demo image with permission to use it.
- Show the upload/submit interaction and the API response in a small developer panel or clean screen capture.
- Show the UI continuing its transition while the mocked request is processed.
- Keep any personal image and credentials out of the recording.

**Voiceover**
> Behind the visuals is an asynchronous workflow. The user creates a session, the backend prepares the image and accepts a try-on request. For this demonstration, the provider response is mocked so we can show the complete interaction without depending on an external processing queue. The interface stays focused on the experience instead of interrupting it with a spinner.

**On-screen text**
- POST /session → session created
- POST /tryon → processing
- GET /tryon/{session_id}/status → status

**Production note**
- Label the provider response “MOCK DEMO RESPONSE”. Do not show fabricated output as a live Clothsy result.

## 1:30 - 2:00 (The Tech Flex)

**Visual**
- Cut to a clean 2D motion graphic.
- Animate the flow from browser → FastAPI → Neon PostgreSQL.
- Show the provider boundary as “Clothsy adapter” with a clear “mock mode” label for this recording.
- Animate the status response returning to the frontend while the particle transition continues.
- Briefly show the API docs or a concise code view; never expose API keys or database credentials.

**Voiceover**
> The architecture separates the experience from the processing. FastAPI orchestrates sessions, uploads, try-on requests and status polling. Neon stores the session and result records. Clothsy sits behind a provider boundary, so the integration can be validated independently from the frontend. Our latency-hiding idea is simple: use the visual transformation as a deliberate interval for asynchronous work.

**On-screen architecture**
- React + React Three Fiber
- FastAPI orchestration
- Neon PostgreSQL
- Clothsy provider boundary — mock mode in this demo

**Production note**
- The real Clothsy API contract and credentials must be validated before removing the mock-mode label or claiming a live provider integration.

## 2:00 - 2:30 (The Fit Score)

**Visual**
- Show the digital human with a localized heatmap-style overlay.
- Animate the overlay across shoulder, torso and hem regions.
- Add a small legend such as “visual fit exploration”.
- If the overlay is a composited concept visual rather than live application output, identify it as a prototype visualization.

**Voiceover**
> The next layer is making fit information easier to understand. This heatmap visualizes the direction we want to take: moving beyond a single number toward localized garment and body insights. Our current scoring experiment is only a provisional image-based heuristic, not a validated body-measurement model. Reliable fit intelligence requires better measurements and validation.

**On-screen text**
- “Toward localized fit insights”
- “Prototype visualization — not a validated fit prediction”

**Production note**
- Do not imply this overlay is currently generated by the backend unless the final build genuinely implements and validates that pipeline. If it is not implemented in the demo build, use a clearly labelled roadmap/concept shot.

## 2:30 - 3:00 (The Close)

**Visual**
- Return to the cleanest full-body digital-human composition.
- Perform a slow, controlled orbit.
- End on the DigitalFittingRoom wordmark and project tagline.
- Hold the final frame long enough to read.

**Voiceover**
> DigitalFittingRoom starts with a simple idea: people should be able to visualize a fashion choice before they commit to it. We have built the immersive experience and the backend foundation. Next, we are working toward verified real-provider integration, richer fit visualization and a persistent digital wardrobe. DigitalFittingRoom — from garment to human, from uncertainty to possibility.

**On-screen text**
- “DigitalFittingRoom”
- “Visualize before you buy.”
- “Hack the Fashion 2026”

---

## Recording Checklist

- [ ] Record at 1920×1080, 16:9, with a consistent frame rate.
- [ ] Capture a clean browser session; hide bookmarks, notifications and personal account details.
- [ ] Prepare a consented demo image and a stable garment selection.
- [ ] Confirm the Monument-style loader and dark olive garment are present in the final frontend build.
- [ ] Confirm the particle count before using “50,000” in narration or graphics.
- [ ] Keep the demo backend in mock-provider mode and visibly label mocked responses.
- [ ] Use a concept/roadmap label for the fit heatmap unless it is genuinely implemented and validated.
- [ ] Add a credible source and methodology note for the $600B claim.
- [ ] Record voiceover to the time windows; trim pauses rather than accelerating the narration unnaturally.
- [ ] Verify the exported video is no longer than 3:00 and that all on-screen text is readable.
