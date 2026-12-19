# Frontend Motion Skill

- Native document scroll is authoritative. Lenis is the only smooth-scroll owner; GSAP ScrollTrigger synchronizes through existing `useEditorialMotion`. Never hijack wheel/touch or add another Lenis instance.
- Use GSAP contexts and clean up timelines, triggers, listeners and ticker callbacks.
- Text reveals use the existing `data-reveal` masked-line convention. Respect reduced motion throughout the loader, scroll transitions, cursor and particle scene.
- Each marquee has one animation owner; never animate the same track in CSS and GSAP.
- Keep loader completion and scroll unlock coordinated. Overlays restore prior scroll state. Avoid transforms on ancestors of fixed navigation.
- Verify forward/reverse scroll, resize, font readiness, loader recovery and reduced-motion behavior in Playwright.
