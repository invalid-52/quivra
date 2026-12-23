# QUIVRA — Living Atlas

**Your knowledge, beautifully connected.**
*AI-Powered Personal Knowledge Intelligence Platform by RHLIVERSE.*

---

[Open QUIVRA](https://quivra-seven.vercel.app)

Capture a note, link or code snippet, edit it in Thought Studio and explore its connections in Cognitive Atlas. Organize collections, review flashcards, or ask Cognitive Lens to work with selected notes across seven modes.

## How it works

- React 19, TypeScript and Vite 7 serve a responsive workspace with offline support.
- Dexie stores notes and pending changes in account-specific IndexedDB workspaces. Guest data stays on the device until explicitly migrated.
- Supabase provides authentication, PostgreSQL search, row-level security, private files and Realtime updates.
- Cognitive Lens uses Groq through authenticated Edge Functions. AI requires consent and excludes restricted notes and collections.

---

## QUIVRA Relay

Open [Relay](https://quivra-seven.vercel.app/relay) to retrieve a clipboard without an account. Signed-in creators can publish up to 20 text, link, code, Markdown or JSON entries (64 KiB total), set expiration, protect them with a password, limit retrievals, rotate a code or revoke access. The fragment link and locally generated QR carry a bearer credential. The database retains its digest. Rotate the code if the original link is lost. Expired content is inaccessible immediately and an hourly database job clears it.

## Supabase & Groq Setup

1. **Frontend environment**
   Use Node.js 22.12+ and npm. Copy `.env.example` to `.env.local` for cloud access.
   ```env
   VITE_SUPABASE_URL=https://<your-project>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
   ```
   *(Never place `GROQ_API_KEY` or `VITE_GROQ_API_KEY` in frontend env files.)*

2. **Database Migrations, RLS & Private Storage**
   Review the linked project with `supabase migration list` and apply only pending migrations with `supabase db push`.
   - `supabase/migrations/202612020001_quivra_core_schema.sql`
   - `supabase/migrations/202612020002_rls_search_and_storage.sql`
   - `supabase/migrations/202612020003_ai_limits_and_relationships.sql`
   - `supabase/migrations/202612030001_relay.sql`
   - `supabase/migrations/202612030002_conversation_organization.sql`
   - `supabase/migrations/20261216052315_harden_workspace_functions.sql`

3. **Edge Functions & Groq Secrets**
   In Supabase Dashboard → Edge Functions → Secrets, set `GROQ_API_KEY` and `GROQ_MODEL` (tested with `openai/gpt-oss-20b`).
   ```bash
   supabase functions deploy relay
   supabase functions deploy knowledge-retrieval
   supabase functions deploy quivra-ai
   ```

4. **Authentication and deployment**
   In Supabase Auth, enable Google and allow `http://localhost:5173/auth/callback` and your production origin with `/auth/callback`. Google redirects to the Supabase project's `/auth/v1/callback`. Keep the Edge Function origin allowlist in sync. Vercel builds `main` using `vercel.json` and the two public Vite variables above.

---

## Development & Verification

```bash
npm ci
npm run dev
npm run typecheck
npm run test
npm run build
npm run test:e2e
```

The browser suite uses Chrome. For a live Relay check, supply `QUIVRA_QA_ORIGIN`, `QUIVRA_QA_EMAIL`, `QUIVRA_QA_PASSWORD` and both public Vite variables in the process environment, then run `node e2e/live-relay.mjs`. Use only a dedicated test account. This creates and removes test clipboards on the configured service.

---

See [LICENSE](LICENSE) for independently owned project code and [NOTICE.md](NOTICE.md) for third-party notices.

Crafted by **RHLIVERSE**
