# Brand Palette

## Approved tokens
- Bone swatch: `#F4F4F0`.
- Bone surfaces currently used in CSS: `#EEEAE2` (`--paper`) and `#F6F3ED` (`--paper-light`).
- Rust/burgundy swatch: `#9B3A31`; existing CSS accent is `#8D3D35` and should be consolidated into the approved rust token in a dedicated visual cleanup.
- Dark Olive: `#3A3631` (default garment).
- Dark Charcoal: `#24231F` (`--ink`); deep charcoal surfaces currently include `#252520` and `#1D1D19`.

## Lock
Use bone/off-white surfaces, restrained rust/burgundy accents, dark olive garment surfaces and charcoal typography/contrast. Centralize future color changes in `frontend/src/lib/palette.ts` and CSS variables.

## Forbidden
No Monument orange/coral direction; no Yogi vivid-red/night-black theme; no copying reference hex codes.

## Reference mapping
Borrow composition, negative space, typography scale and scroll pacing only. Re-map accents to rust/burgundy, backgrounds to bone or existing charcoal, garment to dark olive. Check contrast and use tokens, not inspiration-site values.
