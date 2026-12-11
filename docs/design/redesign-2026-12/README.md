# Redesign exploration, December 2026

Design documentation for the premium UI/UX milestone. Not part of the app build and not distributed with it. See [UI-UX-AUDIT.md](../../../UI-UX-AUDIT.md) and [DESIGN-CONCEPTS.md](../../../DESIGN-CONCEPTS.md). The final hybrid (`final-hybrid.html`) was visually approved on 2026-12-05 as "Clinical Immersion"; implementation follows REDESIGN-IMPLEMENTATION.md.

- `concepts/`: static HTML prototypes for directions A, B and C, the first hybrid (`hybrid-final.html`, superseded) and the refined consolidated hybrid (`final-hybrid.html`). They load images from `concepts/assets/` (`body.webp`, `body-tall.webp`, `heart.webp`, `heart-orig.webp`, `mark.svg`), which are deliberately not committed: `scripts/validate-content-sources.mjs` admits only images with a documented origin, and this exploration does not change that gate. The rendered frames, audit screenshots and assets are in the private review gallery https://claude.ai/artifact/9Npy8BX94vyhnMuuFG3KQX. Opened from Git alone, the prototypes show layout and text without the anatomy images.

Attribution and limits:

- The anatomy shown in the gallery screenshots and in the (uncommitted) `concepts/assets/body*.webp` and `heart.webp` is the BodyParts3D 4.0 model, © Database Center for Life Science, licensed CC BY 4.0, rendered by this app and cut out from its night background. See `public/ATTRIBUTION.md`.
- `concepts/assets/heart-orig.webp` shows the same model with the selection tint set to zero (original anatomical colours), rendered from a local build that was never committed or shipped.
- `concepts/assets/mark.svg` is a copy of the app's own `public/favicon.svg` (original artwork, see CONTENT-PROVENANCE.md, Application artwork).
- Icon paths in the prototypes come from lucide-react 1.31.0 (ISC licence), the icon set the app already uses.
- Learner progress shown in study frames is illustrative sample data and is labelled as such. All other text is existing app content with its original citations.
- Tailwind scans repository text files for class names. Some ordinary words that match utility names (for example the CSS words for all-caps text or a centred max-width wrapper) can add CSS to the production build; check the build hash after editing docs.
