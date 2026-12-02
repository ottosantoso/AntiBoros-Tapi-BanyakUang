# Project memory

## Product intent & audience

- Web application using Supabase as backend/database (auth/data).
- App is being prepared for permanent production build with a fixed Supabase project.

## Brand personality & voice

- User communicates in Indonesian; respond in Indonesian unless user switches.
- Tone is direct and task-oriented.

## Visual design & UX direction

- No specific visual direction inferred this turn. Refer to `.bolt/prompt` for global design expectations.

## Decisions, constraints & rationale

- Framework: Vite + React.
- Supabase project switched to:
  - Project ID: `bdaoftrmiesxioinsxlp`
  - URL: `https://bdaoftrmiesxioinsxlp.supabase.co`
  - Publishable key: `VITE_SUPABASE_PUBLISHABLE_KEY` (sb_publishable_...)
- App reads `VITE_SUPABASE_PUBLISHABLE_KEY` as primary key and rejects old/non-matching database URLs.
- `.env.example` updated to reflect new Supabase project values.
- Build completed successfully with new env config.
- Local `.env` created, but Bolt publish-time environment is managed separately via **Database → Advanced** in Bolt panel — that must be manually pointed to the new Supabase project to avoid publishing with old database.

## Open questions & assumptions

- App domain/purpose not yet clear from available context.
- Assumption: only publishable key is needed client-side; service/secret keys not used in frontend.
- Unresolved: whether Bolt panel Database → Advanced has been updated to the new Supabase project.