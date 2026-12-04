# Sakuga VFX in Human Atlas

Reference only. Upstream `core.js`, `starter.html` and `look.mjs` are not vendored, so the commands in SKILL.md do not run here. Do not copy Sakuga code, canvases, lettering or palette into the app.

Take only these principles, and only where DESIGN.md allows motion:

- The control is plain at rest. No idle animation.
- State changes happen at once; motion only decorates them. Nothing a learner must read depends on an effect.
- Things the hand moves follow it (springs, interruptible), and effects scale with speed.
- Honor `prefers-reduced-motion` and keep the state change.
- Look at stepped frames before calling motion done, and say whether it was checked frame by frame or at real speed.

Out of scope for a medical education product: impact bursts, smoke, slashes, splashes, manga sound-effect lettering, pink accents and any effect drawn over the anatomy canvas.
