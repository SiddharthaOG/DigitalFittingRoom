# DigitalFittingRoom — Hack the Fashion 2026

## 1. Inspiration

Online fashion shopping asks people to make a visual decision without the one thing that makes that decision intuitive: trying the garment on.

A product photograph can show fabric, styling and fit on a model, but it cannot reliably show how that same garment might look on the person considering it. We wanted to turn that moment of uncertainty into something more expressive.

DigitalFittingRoom reimagines the virtual fitting room as a cinematic, interactive experience — not a conventional upload form followed by a loading spinner.

## 2. What It Does — Phase 1: The Current Build

Online apparel is often associated with return rates in the 30–40% range, while industry discussions describe a returns economy worth hundreds of billions of dollars. The precise figures vary by market and methodology, but the underlying problem is clear: shoppers frequently make fit and appearance decisions with incomplete visual information.

DigitalFittingRoom approaches this as a visualization problem. It transforms the fitting-room interaction into a cinematic narrative, helping users explore a fashion choice before checkout.

### The Phase 1 experience

The current build is organized as a four-act, scroll-driven 3D experience:

1. **Enter the experience** — an editorial introduction establishes the fitting-room environment.
2. **Prepare the transformation** — the interface introduces the garment and the try-on journey.
3. **Witness the morph** — a large-scale particle transition carries the visual narrative from garment surface toward a human form.
4. **Explore the outcome** — the experience leads toward the try-on result and the next interaction.

The visual experience is built with React, TypeScript, React Three Fiber and custom GLSL shader work. The particle transition is designed as a shared garment-surface-to-human-surface transformation, rather than a simple cut between two static images.

### Backend orchestration

A FastAPI service provides the asynchronous foundation for session creation, image-upload orchestration, try-on requests and status polling. Neon PostgreSQL stores session and try-on records. The current deployed backend runs in mock-provider mode while the real Clothsy API contract and credentials are being validated.

We engineered the particle morph as a latency-hiding mechanism. The backend initiates the user's image-upload flow during Act 1, while the Act 2 particle transition provides a deliberate visual interval for the try-on process. Rather than interrupting the experience with a conventional spinner, the interface uses the transformation itself to make waiting feel intentional.

In Phase 1, this behaviour is demonstrated with the mocked provider. Once the real Clothsy API is validated and integrated, the transition can be calibrated against actual processing times. The design principle is simple: the user should experience the story, not the infrastructure behind it.

### Current scope and limitations

- The immersive 3D narrative and mocked try-on flow are the current Phase 1 focus.
- The backend API and database orchestration are implemented, with the deployed service operating in mock mode.
- The real Clothsy request/response contract, credentials and end-to-end garment-upload flow remain to be validated.
- Any current fit score is a provisional image-framing heuristic, not a validated body-measurement or garment-fit prediction.
- The current build should not be represented as a production-validated virtual fitting or fit-accuracy system.

## 3. How We Built It

The project is a coordinated frontend and backend system:

| Layer | Technology | Role |
|---|---|---|
| 3D frontend | React, TypeScript, Vite | Application shell and interaction |
| Real-time 3D | React Three Fiber, Drei, Three.js | Scene composition and particle experience |
| Visual effects | GLSL shaders, GSAP, Lenis | Particle morph, motion and scroll choreography |
| Backend | Python, FastAPI, Pydantic | Session, try-on orchestration and polling |
| Persistence | Neon PostgreSQL | Session and try-on records |
| Provider integration | Clothsy API (feature-flagged) | Planned real virtual try-on processing; mock mode remains active |
| Deployment | Vercel, Render | Frontend and backend hosting |
| Quality gates | GitHub Actions, Ruff, pytest, ESLint, TypeScript build | Automated validation |

### Multi-agent engineering workflow

To build an ambitious 3D experience and its supporting backend in parallel, the human project director coordinated a multi-agent workflow. The primary frontend development track (Kimi) focused on the React Three Fiber experience, scene composition and GLSL shader work. The secondary architecture and backend track (GPT-6) focused on FastAPI orchestration, database integration, deployment and technical documentation through connected development tools.

The human director retained responsibility for product direction, integration decisions and review. Work was separated into branches and isolated worktrees, then brought together through pull requests, merge commits and automated CI checks. This parallel structure helped keep frontend and backend responsibilities distinct while preserving explicit integration gates.

## 4. Challenges We Ran Into

### Making waiting feel intentional

A real try-on pipeline can take longer than a typical UI interaction. A conventional spinner would break the visual language of the experience. The particle transition is designed to make that interval part of the narrative. Its timing will be tuned against real provider latency after the Clothsy integration is verified.

### Coordinating a graphics-heavy frontend with an asynchronous backend

The frontend and backend have different performance and integration concerns. Isolated worktrees, explicit API contracts and pull-request checks help prevent one workstream from silently destabilizing the other.

### Keeping the prototype honest

A visually compelling result is not the same as a validated fit prediction. The current scoring experiment is heuristic and provisional. We are keeping that limitation visible rather than presenting an image-based estimate as reliable anthropometric intelligence.

## 5. Accomplishments That We're Proud Of

- Building a four-act, scroll-driven 3D fitting-room narrative.
- Developing a particle-based garment-to-human visual transition as a central interaction, not a decorative loading screen.
- Establishing a FastAPI backend with asynchronous session and try-on orchestration.
- Connecting the backend to Neon PostgreSQL and deploying the service to Render.
- Setting up automated backend and frontend quality checks.
- Structuring development around parallel workstreams, isolated branches and reviewed merge commits.

## 6. What We Learned

The project reinforced that a convincing interactive product is not just a collection of visual effects. It needs a coherent relationship between motion, user intent, asynchronous work and system feedback.

We also learned to separate what a prototype demonstrates from what it has actually validated. A mocked provider can prove the orchestration shape and experience flow; it cannot prove real-world provider compatibility or fit accuracy. Those require explicit integration and evaluation.

## 7. What's Next — The Phase 2 & Phase 3 Roadmap

### Phase 2 — Real fitting intelligence

- **Real Clothsy integration:** validate the account-specific API contract, credentials, image-upload flow and provider status lifecycle before enabling live mode.
- **Visual fit heatmaps:** explore localized garment/body fit visualization once suitable measurements and validated model outputs are available.
- **Persistent digital wardrobes:** allow users to organize garments and revisit try-on experiences with appropriate privacy and consent controls.

### Phase 3 — Cinematic fashion export

- **Runway video export:** evolve the interactive transformation into shareable, cinematic fashion sequences.

The progression is deliberate: Phase 1 establishes the immersive 3D experience and mocked backend flow; Phase 2 adds verified try-on processing and more meaningful fitting intelligence; Phase 3 expands the result into a cinematic fashion format.

DigitalFittingRoom starts as a fitting experience. The roadmap takes it toward a complete digital fashion platform.

---

*Built for Hack the Fashion 2026 — exploring a more expressive way to experience fashion online.*
