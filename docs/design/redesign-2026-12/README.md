# Redesign exploration, December 2026

Design documentation for the premium UI/UX milestone. Not part of the app build and not distributed with it. See [UI-UX-AUDIT.md](../../../UI-UX-AUDIT.md) and [DESIGN-CONCEPTS.md](../../../DESIGN-CONCEPTS.md). Nothing here is approved for implementation.

- `audit/`: screenshots of the production build at integration commit 5e17090, captured with headless Chromium and software WebGL.
- `concepts/`: static HTML prototypes for directions A, B and C (open them through any local static server so the images load) and `renders/`, the same frames rendered at 2×.

Attribution and limits:

- The anatomy shown in screenshots and in `concepts/assets/body*.webp` and `heart.webp` is the BodyParts3D 4.0 model, © Database Center for Life Science, licensed CC BY 4.0, rendered by this app and cut out from its night background. See `public/ATTRIBUTION.md`.
- `concepts/assets/mark.svg` is a copy of the app's own `public/favicon.svg` (original artwork, see CONTENT-PROVENANCE.md, Application artwork).
- Icon paths in the prototypes come from lucide-react 1.31.0 (ISC licence), the icon set the app already uses.
- Learner progress shown in study frames is illustrative sample data and is labelled as such. All other text is existing app content with its original citations.
- Tailwind scans repository text files for class names. Some ordinary words that match utility names (for example the CSS words for all-caps text or a centred max-width wrapper) can add CSS to the production build; check the build hash after editing docs.
