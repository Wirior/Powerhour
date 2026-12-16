<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Playback buffer coordination lives in `usePlaybackBuffer` with pure range/priority rules in `lib/playback-buffer.ts`; next-video loading upgrades from metadata to media when the current remainder is buffered or the transition is near, and is explicitly cancelled when current playback needs data.
- Playlist generation is a pure function in `src/lib/playlist.ts` (tested in `src/test/playlist.test.ts`); keep it framework-free so it can move to any server.
- All media reads go through `src/lib/media.ts` (signed URLs from the private `media` bucket); keep storage access there so it can be swapped for self-hosted disk streaming.
- Clips/long videos/bookends are separate tables; start/end clips belong to a category (`category_bookends`). Why: user wants a simple schema.
- Playback is recorded one row per item started in `play_events`; cross-user popularity must be read through the `popular_items` security-definer function, never by selecting other users' rows.
- Roles live in `user_roles` with `has_role()`; the first user to sign up becomes admin via trigger. Writes are admin-only by RLS.
- Login is Gamma (Chalmers IT) only, via server-side OIDC + PKCE in `src/lib/gamma.server.ts` (routes `/auth/gamma`, `/auth/gamma/callback`, `/auth/klar`); it finds/creates the Supabase user by email and hands the browser a magic-link token hash to redeem with `verifyOtp`. Why: Supabase has no Gamma provider. Needs `GAMMA_CLIENT_ID`, `GAMMA_CLIENT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` (optional `GAMMA_ISSUER`, `GAMMA_REDIRECT_URI`).
- Clip tags live in `tags` (per category, optional `exclusive_group`) + `clip_tags`; tag filtering is part of the pure `buildPlaylist`. Why: tags differ per category and some are mutually exclusive.
- Upload drafts keep category-scoped tag IDs and save their clip_tags before reporting success; clear tags on category change to prevent cross-category assignments.
- Upload search keeps keyboard focus in its combobox with an active result; the upload queue and detail panel scroll independently to keep batch editing stable.
- Self-hosting lives in `deploy/` (compose: app + supabase/postgres + GoTrue + PostgREST + storage-api on disk + nginx single origin) and root `Dockerfile` (NITRO_PRESET=node-server). Why: app code keeps using supabase-js unchanged; schema in `deploy/db/` must be re-dumped after migrations.
