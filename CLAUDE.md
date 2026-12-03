# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is an AirSchool React Native for Web prototype application that connects aspiring pilots with flight schools. The app is built using Expo and React Native Web, focusing on UI/UX with mock data. **UPDATED**: Full authentication system implemented using Supabase Auth for secure email/password login with role-based access control (admin/user).

## Common Development Commands

### Running the Application
- `npm start` - Start Expo development server
- `npm run web` - Start the web development server
- `npm run ios` - Run on iOS simulator
- `npm run android` - Run on Android emulator

### Testing and Validation
- Jest + React Native Testing Library (NEW: for authentication testing)
- No linting configuration exists yet
- TypeScript is configured with strict mode
- Test authentication with: `npm test -- --testPathPattern=auth`

### Building and Deployment

#### EAS (Expo Application Services) Deployment
The project is configured for EAS with project ID: `f565a3ab-2f02-4143-ae06-9410a6d0bf57`

**Prerequisites:**
- Install EAS CLI: `npm install -g eas-cli`
- Login to Expo account: `eas login`

**Native App Builds:**
- `eas build --platform ios` - Build for iOS (requires Apple Developer account)
- `eas build --platform android` - Build for Android
- `eas build --platform all` - Build for both iOS and Android

**Update Deployment (for native apps):**
- `eas update` - Deploy updates to existing builds
- `eas update --branch preview` - Deploy to preview branch
- `eas update --branch production` - Deploy to production branch

#### EAS Hosting (Web Deployment)

**Web Deployment Steps:**
1. Ensure `expo.web.output` is configured in `app.json` (set to "static" for this project)
2. Export the web build:
   ```bash
   npx expo export --platform web
   ```
3. Deploy to EAS Hosting:
   ```bash
   eas deploy
   ```

**First Deployment:**
- You'll be prompted to connect your project
- Choose a preview subdomain
- Preview URL format: `https://[subdomain]--[unique-id].expo.app/`
- Production URL format: `https://[subdomain].expo.app/`

**Local Build Testing:**
- `npm run build:web` - Generate static web files in `web-build/` directory
- `npx serve web-build` - Test production build locally

## Architecture and Structure

### Directory Structure
```
src/
├── components/       # Reusable UI components
├── screens/         # Screen components (pages)
├── navigation/      # React Navigation configuration
├── data/           # Mock data and types
├── styles/         # Theme and global styles
└── utils/          # Utility functions (if needed)
```

### Key Technical Decisions

1. **Navigation**: Using React Navigation with Native Stack Navigator
2. **Styling**: Using React Native StyleSheet API with a centralized theme
3. **State Management**: React Context for auth state, local component state for UI
4. **Data**: Mock data in `mockData.ts` + Supabase for user authentication data
5. **Authentication**: Supabase Auth system with email/password authentication, role-based access control, and automatic session management

### Important Files

- `src/data/mockData.ts`: Contains all mock flight schools and reviews data
- `src/styles/theme.ts`: Central theme configuration with colors, spacing, etc.
- `src/navigation/AppNavigator.tsx`: Main navigation configuration
- `App.tsx`: Root component with navigation setup
- `src/services/AuthService.ts`: Authentication service with Supabase Auth integration
- `src/context/AuthContext.tsx`: React context for authentication state management
- `src/components/ProtectedRoute.tsx`: Route protection component for secured screens
- `src/types/auth.ts`: TypeScript definitions for authentication system
- `src/utils/session.ts`: Session management utilities
- `supabase/migrations/`: Database schema files (legacy, now using Supabase Auth)

### Component Architecture

- **Screens**: Each screen is a separate component in `src/screens/`
- **Components**: Reusable components like `FlightSchoolCard`, `ReviewCard`, `ReviewModal`
- **Navigation**: Type-safe navigation using TypeScript generics

### Mock Data Structure

The app uses the following main data types:
- `FlightSchool`: Contains school information, programs, contact details
- `Review`: User reviews with ratings and content
- `Program`: Flight training programs offered by schools

All data is static and resets on app refresh.

## Development Tips

1. When adding new screens, update `RootStackParamList` in `AppNavigator.tsx`
2. Follow the existing theme system for consistent styling
3. Use the mock data structure when adding new features
4. For authentication: Use AuthContext for auth state, ProtectedRoute for secured screens
5. Test authentication flows: login, logout, admin access, session persistence
6. Authentication is handled by Supabase Auth (no custom database tables needed)
7. Security: Use Supabase's built-in security features, validate inputs, use RLS policies

## Admin Access

Admin is a server-side fact: a user is an admin only if their auth user id has a row in `public.admin_users`. RLS policies (migration 026) and the app's UI gate both go through `public.is_admin()`, which the app calls via `supabase.rpc('is_admin')` on login and session restore. `user_metadata.role` is ignored (it is client-writable) and the former "Switch to Admin Role (DEV)" toggle was removed.

**Grant admin** (Supabase SQL editor or Management API):

```sql
INSERT INTO public.admin_users (id, email, role, created_at)
SELECT id, email, 'admin', now() FROM auth.users WHERE email = 'person@example.com'
ON CONFLICT (id) DO NOTHING;
```

**Revoke admin**: `DELETE FROM public.admin_users WHERE email = 'person@example.com';`

**Write access summary**: `study_materials` (and its `study-images` bucket), `flight_schools`, `programs` and `app_settings` are admin-only; `community_posts` / `community_comments` can be created by any signed-in user (own `author_id`) and edited or deleted by the owner or an admin; `profiles` rows are editable only by their owner. Content tables are publicly readable (reviews: approved only); `admin_users`, `admin_activity_logs` and `legal_document_versions` are not readable by anon. See **Security model** below.

**Test accounts**: there are no seeded credentials. For QA, sign up a throwaway account in the app; to test admin flows, add that account to `admin_users` with the SQL above and remove it afterwards.

## Security model (LIGH-569, migrations 030–032)

- **Keys**: app code and every bundle carry only the anon key (`EXPO_PUBLIC_SUPABASE_ANON_KEY`). Never put the service_role key in an `EXPO_PUBLIC_*` variable, `app.json`/`eas.json`, EAS env or app code; a script that needs it reads `SUPABASE_SERVICE_ROLE_KEY` from the shell (`scripts/create-test-user.js`). Before `eas deploy`, run `node scripts/check-bundle-secrets.js dist` (fails on any non-anon JWT or `sb_secret_` key; never prints key values). `tests/contracts/security.test.ts` checks the source.
- **Passwords**: Supabase Auth only (`signUp`, `signInWithPassword`, `updateUser`, `resetPasswordForEmail`). The app never hashes or stores passwords; the old `src/utils/crypto.ts`, `scripts/create-admin.js` and the `public.users` table (SHA-256 `password_hash`) are gone. `SessionManager`'s `token` is a cache checksum, not a security control. Do not write account passwords into this public repo.
- **RLS / privileges**: every `public` table has RLS. anon can only SELECT (030 revoked INSERT/UPDATE/DELETE/TRUNCATE from anon) and cannot touch `admin_users`, `admin_activity_logs`, `legal_document_versions`. Personal data: `profiles` exposes only `id` + `nickname`; e-mail lives in `auth.users` (and `admin_users`, readable only by that admin). Do not add e-mail/phone columns to publicly readable tables. `update_user_role_by_email()` was dropped; `delete_user()` is callable only by signed-in users.
- **Pitfalls for new migrations**: Supabase grants anon/authenticated ALL on new tables and EXECUTE on new functions by default. Enable RLS in the same migration, `REVOKE INSERT, UPDATE, DELETE ... FROM anon` where anon must not write, and for `SECURITY DEFINER` functions `REVOKE ... FROM PUBLIC, anon` plus `SET search_path = public`. If you DROP and re-create `delete_user()`, repeat its REVOKE (CREATE OR REPLACE keeps grants; 061 repeats it anyway). Never trust `user_metadata` / `raw_user_meta_data` in policies (client-writable); use `public.is_admin()`.
- **Storage (031)**: admins (`is_admin()`) can read, upload, replace and delete any file in any bucket — remove a reported file with the Storage API as an admin (`supabase.storage.from(bucket).remove([...])`; SQL deletes are blocked by Supabase). Members may write only `<auth.uid()>/...` and only their own files (`owner_id`), and only in buckets listed in `public.storage_member_upload_buckets()` — empty today, because no screen lets members upload. To open a bucket for member uploads, `CREATE OR REPLACE` that function keeping existing entries. `school-images`: public read, admin writes, JPEG/PNG/WebP up to 5 MB.
- **Tests**: `supabase/tests/security/run.sh` (Docker, postgres:17) loads `00_supabase_stub.sql` and a schema-only production snapshot (`01_prod_baseline_2026-12-01.sql`), applies 030–032 twice and runs the anon / member / admin matrix in `10_rls_matrix.sql` (`--baseline` runs it on the untouched snapshot). Add checks there when you change policies. Migrations applied to production after 2026-12-01 are not in the snapshot: regenerate it with `snapshot.sql` or apply them in `run.sh` before the matrix.

## Email verification and account deletion (LIGH-572, migrations 060–061)

**Reviews need a verified e-mail address.** `public.is_email_verified()` reads `auth.users.email_confirmed_at` for `auth.uid()` (never the JWT or `user_metadata`, which the client can write), and the `reviews_verified_member_insert` policy lets a member insert only their own review (`user_id = auth.uid()`), only when verified, with `status = 'approved'` and the moderation fields at their defaults (`is_verified = false`, no `admin_reply`, `helpful_count = 0`). Reviews are published on submit; there is no approval queue, bad reviews are handled by report + admin delete. Admins keep `reviews_admin_all`.

**Supabase Auth settings this depends on** (Dashboard → Authentication; production changes need the owner's approval):
- *Confirm email* on (`mailer_autoconfirm = false`). While it is off, every account is confirmed at sign-up and the review check never bites. With it on, an e-mail/password account cannot sign in at all until the address is confirmed (Supabase has no "sign in first, confirm later" mode for passwords: `mailer_allow_unverified_email_sign_ins` only applies to OAuth providers), so in practice every signed-in member is verified and the review gate is a second lock.
- *Site URL* = the production web URL, and *Redirect URLs* containing `https://<web host>/**` and `airschool://**` (plus `http://localhost:8081/**` for development). A redirect that is not listed falls back to the Site URL, for confirmation and password-reset links alike.
- A custom SMTP server. Supabase's built-in mailer only delivers to the project's team members and a couple of messages per hour.

**App side.** Sign-up passes `emailRedirectTo` (`getEmailRedirectUrl()` in `AuthService`); when no session comes back, Sign Up shows "Check your email" with a resend button. Login maps `email_not_confirmed` to `EmailNotConfirmedError` and offers a resend. On web, `AuthContext` takes the session from the `#access_token…&type=signup` fragment the confirmation link returns with (the client runs with `detectSessionInUrl: false`), so opening the link signs the user in. `FlightSchoolDetailScreen` re-checks with `supabase.auth.getUser()` (`actions.refreshEmailVerification`) before opening the review form and otherwise shows `EmailVerificationModal` (resend, "I've verified"); this covers sessions of accounts that are not confirmed, e.g. one whose confirmation was reset. Profile Settings shows the verification status.

**Account deletion.** Profile Settings → Delete Account (type the e-mail to confirm) calls `actions.deleteAccount()` → `AuthService.deleteAccount()` → `rpc('delete_user')`, then `signOut({ scope: 'local' })` so the stored session cannot restore the deleted user. `delete_user()` (061) deletes the caller's reviews, comments, posts (other people's comments on them go too), profile, `admin_users` row and `auth.users` row (cascading to identities, sessions, tokens), and clears `updated_by` / `created_by` / `moderated_by` references and admin log IP addresses on records that stay. Content is deleted, not anonymized, as the Privacy Policy states. If deletion fails, the dialog points to support@preflightnet.com.
- New tables that store a user id need `ON DELETE CASCADE` / `SET NULL` or a line in `delete_user()`; a plain foreign key makes deletion fail for every user who has a row there.
- Members cannot upload files today. When a bucket is opened to member uploads, remove the member's folder with the Storage API in `AuthService.deleteAccount()` before the RPC (SQL cannot delete storage objects).
- Tests: `supabase/tests/security/60_email_verification_account_deletion.sql` (run by `run.sh`) and `tests/contracts/account.test.ts`.

## Legal Documents (Terms of Service / Privacy Policy / Community Guidelines / Copyright Policy / Accessibility Statement)

The five documents live in `public.legal_documents` (fixed slugs: `terms`, `privacy`, `community-guidelines` from migration 029; `copyright`, `accessibility` added by migration 070) and are edited by admins in **Admin → Legal Documents** (`src/screens/admin/LegalDocumentsManagementScreen.tsx`). Public pages: `/terms`, `/privacy`, `/community-guidelines`, `/copyright`, `/accessibility` (`src/screens/LegalDocumentScreen.tsx`, fetched on every visit, no sign-in needed); data access and validation: `src/services/LegalDocumentService.ts`. The home footer links all five pages; Sign Up's consent links open the first three.

- Everyone can read; only `is_admin()` can UPDATE; there is no INSERT/DELETE policy, so adding a document means a new migration (replace the slug check the way 070 does, seed the row) plus `LEGAL_DOCUMENT_SLUGS` / `LEGAL_DOCUMENT_LABELS` / `LEGAL_DOCUMENT_SEED_MIGRATIONS` / `LEGAL_DOCUMENT_ROUTES` / `LEGAL_DOCUMENT_PATHS`, a `Stack.Screen` using `LegalDocumentScreen`, and the route in `RootStackParamList`.
- Every edit archives the previous text in `public.legal_document_versions` (admin-readable), so the version in force on any date can be recovered.
- The text in migrations 029 and 070 is only the initial seed (`ON CONFLICT DO NOTHING`); after an admin edit the database is the source of truth. Both are idempotent. 029 is also safe on a project where the earlier terms/privacy-only draft of it was applied, but it resets the slug check to its three slugs: once 070 has run, re-run 070, not 029.
- Content is Markdown rendered by react-native-markdown-display (HTML is shown as text, unsafe link schemes are rejected). If a `public.sanitize_content` function exists in the project, the trigger also applies it and the editor tells the admin when the saved text was adjusted.
- Keep the public URLs stable — they may be published elsewhere (store listings, emails). `tests/contracts/linking.test.ts` and `tests/contracts/legal-documents.test.ts` guard the paths, slugs, RLS shape and limits.

## Content Reports (Report button + Admin → Reports)

Members report a review (`ReviewCard`) or a community post (`ContentDetailModal` with `reportTarget`) from a low-key "…" menu (`src/components/ReportContentMenu.tsx`); guests get the login prompt. Admins handle reports in **Admin → Reports** (`src/screens/admin/ReportsManagementScreen.tsx`), grouped per item, and either **Delete** the content or **Dismiss** the reports. Data access: `src/services/ReportService.ts`; schema: migration 040.

- `public.reports`: one row per (reporter, target), enforced by a unique constraint. Reporters read only their own rows, admins (`is_admin()`) read all; there is no UPDATE/DELETE policy and members may only insert `target_type, target_id, reason, details` (column grant). The `prepare_report()` trigger fills `reporter_id`, `status`, the target's author and a text snapshot, and refuses hidden (non-approved) reviews, missing targets and the reporter's own content.
- Reports are closed only by `resolve_content_reports(target_type, target_id, 'remove' | 'dismiss', note)`, which closes every open report on the item and records who, when, the note and the outcome. `remove` deletes the row and returns the storage files the text linked to (`/storage/v1/object/{public,sign,authenticated}/<bucket>/<path>`) **and that the content's author owns**; the app deletes those with the Storage API, because files cannot be deleted with SQL. Whether that delete succeeds depends on the storage policies: Storage silently skips files the admin may not delete, so the app compares the result and warns the admin about any file left behind.
- Targets are `review` and `community_post`. Study Materials are admin-authored and not reportable. Adding a target type means extending the CHECK, `prepare_report()`, `resolve_content_reports()` and `REPORT_TARGET_TYPES`; `tests/contracts/reports.test.ts` keeps the lists in sync.

## Study Materials (admin-written blog)

Study Materials is a blog: the list at `/StudyBoard` (`src/screens/StudyBoardScreen.tsx`) and one page per post at `/study/<slug>` (`src/screens/StudyPostScreen.tsx`, fetched on every visit so the URL can be shared). Admins write posts in **Admin → Study Materials** (`src/screens/admin/StudyMaterialsManagementScreen.tsx`). The editor is the post itself, Notion style: cover, title, author and body are edited in place on a page laid out like the public one (`src/components/StudyPostArticle.tsx` — keep the two in step); URL, category and summary sit in the side panel. Data access, validation and slug rules: `src/services/StudyMaterialService.ts`.

- **Body editor** (`src/components/StudyRichEditor.web.tsx`, Milkdown Crepe): Markdown shortcuts format as you type, `/` opens the block menu, selecting text shows a toolbar, images can be dropped/pasted/picked. It stores **Markdown**, the format the public page renders and the database sanitizer expects. The slash menu offers only what the public renderer handles (H2/H3, lists, quote, divider, code, image — no H1, tables, task lists, math). Native builds get a plain Markdown box (`StudyRichEditor.tsx`); the admin screens are used on the web.
- It is loaded with `React.lazy` into its own web chunk (~1.3 MB) so visitors never download it. That needs `import '@expo/metro-runtime/async-require'` (done in the admin screen; the app entry does not load `@expo/metro-runtime`) — without it `import()` fails with "Requiring unknown module". Milkdown uses class static blocks, hence `@babel/plugin-transform-class-static-block` in `babel.config.js`.
- Change events are debounced (~200 ms): read the body with the editor ref's `getMarkdown()` when saving, never only the last `onChange` value.
- Images keep their display ratio in the alt text (`![1.00](…)`); `studyMarkdownForReaders()` drops it for the public page and excerpts.
- Uploaded images (cover in `covers/`, body in `images/`) that no post uses any more are removed on save, cancel and delete (`deleteUnusedImages()`).
- Table `public.study_materials` (migrations 013, 026, 050). Migration 050 added `slug` (unique; generated from the title, kept when the title changes), `summary`, `cover_image_url` and `rights_confirmed_at/_by`. The legacy `likes/comments/views/attachments` columns are still there but no longer shown.
- Everyone can read; only `is_admin()` can write (RLS). Cover images go to the public `study-images` bucket (5 MB, JPEG/PNG/WebP/GIF), created by 050; write access comes from the storage policies of 031 (admins only, since the bucket is not in `storage_member_upload_buckets()`).
- The disclaimer `STUDY_MATERIALS_DISCLAIMER` ("For educational purposes only; this does not replace official FAA materials.") is shown above the list and under every post (`src/components/StudyDisclaimer.tsx`).
- **Upload rights confirmation**: any screen that uploads files/images or publishes material must show `src/components/UploadRightsCheckbox.tsx` ("I created this material or have permission to share it.") and keep its upload/publish buttons disabled until it is checked (the editor refuses body images until then). The database rejects a new post without `rights_confirmed_at` and stamps the server time and user itself (only for admins; rows the database owner inserts, e.g. seeds, carry no confirmation).
- Keep `/study/<slug>` stable — posts are shared by URL. `tests/contracts/study-materials.test.ts` guards the wording, RLS/storage policy shape, limits and slug rules (client and SQL must match); `supabase/tests/security/50_study_materials_blog.sql` (run by `run.sh`) checks the anon / member / admin matrix, slugs and the rights confirmation on the production schema snapshot.

## Accessibility (WCAG 2.1 AA, LIGH-575)

The web app targets WCAG 2.1 level AA. The public statement is the `accessibility` legal document (`/accessibility`, migration 080 refreshed the 070 draft); update it when accessibility changes. Shared pieces:

- `src/utils/webAccessibility.ts` (`installWebAccessibility()`, called in `App.tsx`): the keyboard focus ring (`:focus-visible`, white + dark double ring, so it shows on any background), reduced motion, `<html lang="en">`, and Ionicons default to `aria-hidden` (decorative). An icon-only button therefore needs `accessibilityLabel`.
- `src/navigation/documentTitle.ts`: page titles (`<title> | Preflightnet`). Every `Stack.Screen` needs `options={{ title }}`; screens about one item set `navigation.setOptions({ title })` (school name, post title).
- `src/components/a11y.tsx`: `Heading` (`<h1>`…`<h6>` on the web), `visuallyHidden` / `VisuallyHidden`, `StatusMessage` (polite live region), `fieldA11yProps` / `fieldErrorProps` (labels, `aria-invalid`, errors as `role="alert"`), `pressedProps` (toggle buttons), `dialogProps` (names a `<Modal>`), `activateOnSpace`.
- `src/components/StarRatingInput.tsx`: the review star picker (radio group: arrow keys, Home/End, Space).

Rules for new UI:
- Use `role` / `aria-*` props. React Native Web 0.21 does **not** forward `accessibilityState` to the DOM: use `aria-selected`, `aria-checked`, `aria-disabled`, `aria-expanded`, `pressedProps()`.
- Every pressable has `accessibilityRole="button"` (or `link`, `tab`, `checkbox`, `radio`) and a name. If you set `accessibilityLabel` on something with visible text, the label must start with that text (axe `label-content-name-mismatch`).
- RNW activates only `role="button"` with Space. Checkboxes, radios and tabs must be a `Pressable` with `{...activateOnSpace(fn)}`: `TouchableOpacity` drops custom `onKeyDown` handlers on the web.
- One `<Heading level={1}>` per screen, sections `level={2}`, dialog titles `level={2}`. Content goes in a landmark (`role="main"`, `navigation`, …).
- Every `<Modal>` needs `onRequestClose` (Esc) and `{...dialogProps(...)}`. RNW's Modal traps focus and returns it on close; custom overlays must do the same, so prefer `<Modal transparent>`.
- `ActivityIndicator` renders `role="progressbar"`: give it `accessibilityLabel`.
- Text contrast ≥ 4.5:1 (3:1 for large text). Theme colors pass on white/off-white (`tests/contracts/accessibility.test.ts`); check new pairings, including text on gradients and photos.
- Layouts must work at 200% zoom (≈640 px wide): no fixed widths that overflow; wrap rows.

Tests: `tests/contracts/accessibility.test.ts` (Jest: theme contrast, titles, migration 080) and `npm run test:a11y` (Playwright, `tests/a11y/`): axe (no critical/serious WCAG A/AA violations, one `<h1>`, title, `lang`) on the main pages and keyboard flows. Build first (`npx expo export --platform web`); `PW_CHANNEL=chrome` uses the installed Chrome. Signed-in pages use a stubbed session (`tests/a11y/stubs.ts`): no account needed and writes are blocked.
