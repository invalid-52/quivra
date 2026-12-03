# QUIVRA — Living Atlas

**Your knowledge, beautifully connected.**  
*AI-Powered Personal Knowledge Intelligence Platform by RHLIVERSE.*

---

## Architecture Stack

[Open QUIVRA](https://quivra-seven.vercel.app)

- **Frontend**: React 19, TypeScript, Vite 7, Cognitive Atlas CSS Design Tokens
- **Local-First Persistence**: IndexedDB via **Dexie.js** (`quivra-dexie-v2`) with account-isolated workspaces, durable sync queue, and non-destructive migration from legacy `second-brain-v1` `localStorage`
- **Cloud Platform**: Supabase PostgreSQL (FTS + GIN/Trigram indexes + Row-Level Security), Supabase Auth, Private Supabase Storage (`quivra-vault` bucket), Supabase Realtime change triggers, and Supabase Edge Functions
- **AI Intelligence**: **QUIVRA Intelligence** & **Cognitive Lens**, powered exclusively by **Groq** through authenticated Supabase Edge Functions (`quivra-ai` & `knowledge-retrieval`)

---

## QUIVRA Relay

Open [Relay](https://quivra-seven.vercel.app/relay) to retrieve a clipboard without an account. Signed-in creators can publish up to 20 text, link, code, Markdown or JSON entries (64 KiB total), set expiration, protect them with a password, limit retrievals, rotate a code or revoke access. The fragment link and locally generated QR carry a bearer credential. The database retains its digest. Rotate the code if the original link is lost. Expired content is inaccessible immediately and an hourly database job clears it.

## Supabase & Groq Setup

1. **Frontend Environment (`.env.local`)**
   Copy `.env.example` to `.env.local` and set:
   ```env
   VITE_SUPABASE_URL=https://<your-project>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
   ```
   *(Never place `GROQ_API_KEY` or `VITE_GROQ_API_KEY` in frontend env files.)*

2. **Database Migrations, RLS & Private Storage**
   Review the linked project with `supabase migration list` and apply pending migrations with `supabase db push`. The schema includes:
   - `supabase/migrations/202612020001_quivra_core_schema.sql`
   - `supabase/migrations/202612020002_rls_search_and_storage.sql`
   - `supabase/migrations/202612020003_ai_limits_and_relationships.sql`
   - `supabase/migrations/202612030001_relay.sql`
   - `supabase/migrations/202612030002_conversation_organization.sql`

3. **Edge Functions & Groq Secrets**
   Set server-side secrets in Supabase Dashboard → Edge Functions → Secrets (or CLI):
   ```bash
   supabase secrets set GROQ_API_KEY=PASTE_YOUR_GROQ_API_KEY_HERE GROQ_MODEL=openai/gpt-oss-20b
   supabase functions deploy relay
   supabase functions deploy knowledge-retrieval
   supabase functions deploy quivra-ai
   ```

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

---

See [LICENSE](LICENSE) for independently owned project code and [NOTICE.md](NOTICE.md) for third-party notices.

Crafted by **RHLIVERSE**
