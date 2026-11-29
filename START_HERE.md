# Zenneet — Correct project-root package

This ZIP is flattened intentionally. When opened, `package.json`, `index.html`, `src/`, `public/`, and `supabase/` must be directly at the project root. There is no enclosing `zenneet_build/` folder.

## Replace the project source

1. Stop/restart the existing development preview before checking the update. This project can run with HMR/file watching disabled in AI Studio.
2. Extract/copy the contents of this ZIP into the actual project root (the same directory that contains `package.json`), replacing matching source files. Do not place the extracted folder inside another folder.
3. Confirm these paths exist exactly: `package.json`, `src/App.tsx`, `src/components/Dashboard.tsx`, `src/components/Navbar.tsx`, `src/components/MellowMentor.tsx`, and `public/mellow/happy.png`.
4. Install dependencies if needed (`npm install`), preserve your existing `.env.local`, then run/restart the preview.

## What should visibly change

- The default Today page is the preparation command centre, headed “Preparation command centre”.
- The primary navigation reads Today, My plan, Curriculum, Practice, Revision, Exams and Insights.
- The dashboard shows the next learning mission, Mellow mentor guidance, mission queue and NCERT route.
- Chat/Study Rooms and Duels are not in the primary navigation; their source/data are retained.

## Supabase

The ZALE migrations are included for source history. They have already been applied to the connected Supabase project in this work session. Do not reapply them blindly. Preserve your current `.env.local` values.

## Important limitation

The ZIP is source code, not a hosted deployment. If your app is served from a separate hosting deployment, you must also build and deploy this source to that host for the live URL to change.
