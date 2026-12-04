# Optional design skills

These skills are kept outside `.agents/skills` and `.claude/skills` so agents do not discover or load them automatically. Read one only when a task needs it, after `.agents/skills/human-atlas-design/SKILL.md`.

| Skill | Use for |
|---|---|
| `emil/mobile-native` | Web app feel on phones: safe areas, tap highlight, 100vh, input zoom, overscroll |
| `emil/gestures` | Drag, swipe and sheet interactions that track the finger |
| `emil/animation-performance` | Janky or dropped-frame animation; which properties to animate |
| `emil/review-animations` | Reviewing motion code (explicit request only) |
| `sakuga-vfx` | Ideas for restrained micro-interactions; read HUMAN-ATLAS-NOTES.md first |

Emil skills sometimes point at sibling skills such as `../choreograph` or `../pick-ui-library`. Those are not vendored; follow the pinned upstream links in `../THIRD-PARTY-SKILLS.md` if one is needed and treat them as unreviewed. Pins, licences and review notes are in that file.
