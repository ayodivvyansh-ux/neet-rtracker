# Zenneet Study UI Refresh

## Design direction
- Study-focused interpretation of the supplied reference: warm off-white canvas, fresh lime progress hero, rounded white metric cards, weekly activity bars, compact calendar navigation and clear subject shortcuts.
- More visual hierarchy and touch-friendly controls on desktop and mobile.
- Subtle entrance, stagger, hover and tap animations using the project's existing `motion` dependency.

## Updated files
- `src/components/Dashboard.tsx` — replaced the previous technical dashboard with a study-first home screen. Keeps existing secure test-generation, question-library navigation and result review callbacks. Subject cards now open the library with the relevant subject preselected.
- `src/components/Navbar.tsx` — refreshed desktop navigation, animated active state, responsive menu and mobile bottom dock.
- `src/components/QuestionLibrary.tsx` — added an optional `initialSubject` prop so dashboard subject shortcuts are functional.
- `src/App.tsx` — wires the dashboard subject shortcut into the library and applies the refreshed outer shell only to non-exam app views.
- `src/index.css` — adds scoped study-app palette, background, card and reduced-motion styles.

## Intentionally untouched
- `src/components/CBTExamInterface.tsx`
- `src/components/PreExamInstructions.tsx`
- CBT question navigation, timer, answer controls, palette and submission/scoring flow
- Supabase schemas, migrations, credentials and question data

## Validation
- TypeScript/TSX transpilation syntax checks passed for all modified TSX files.
- Full `tsc --noEmit` and `vite build` could not be run in this environment because package installation did not complete before timeout. Run `npm install` (or your normal Bun install) and then `npm run lint` and `npm run build` in AI Studio or locally before publishing.
