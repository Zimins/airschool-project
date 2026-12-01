# Account Deletion

Members delete their own account in the app: **Profile Settings → Delete Account**, type the account's e-mail address to confirm, then **Delete My Account**.

The database side is `public.delete_user()`, created by `supabase/migrations/023_add_delete_user_function.sql` and replaced by `supabase/migrations/061_account_deletion.sql`. Apply the migrations instead of pasting SQL into the dashboard.

## What gets deleted

In one transaction, for the signed-in user only (`auth.uid()`):

| Data | Action |
|---|---|
| Reviews (`reviews.user_id`) | deleted |
| Community comments (`community_comments.author_id`) | deleted |
| Community posts (`community_posts.author_id`) | deleted, together with other people's comments on them |
| Profile (`profiles`) | deleted |
| Admin membership (`admin_users`, holds the e-mail address) | deleted |
| Account (`auth.users`) | deleted; Supabase removes identities, sessions, refresh tokens and MFA factors with it, so the address can no longer sign in |
| `app_settings.updated_by`, `reviews.moderated_by`, `flight_schools.created_by` / `updated_by`, `legal_document_versions.updated_by` | set to NULL |
| `admin_activity_logs` | the action is kept, the IP address is cleared |

Content is deleted, not anonymized, because the Privacy Policy and Terms of Service say so ("we immediately delete your account, profile, reviews, posts and comments"). Encrypted Supabase backups may keep copies for a limited time, as the Privacy Policy explains.

After the RPC succeeds the app signs out locally (`supabase.auth.signOut({ scope: 'local' })`) and returns to Home.

If deletion fails, the dialog asks the member to try again or to email support@preflightnet.com from the address on the account. To delete an account by hand, open the Supabase dashboard → Authentication → Users → the user → Delete user, then remove their `admin_users` row if they had one. Reviews, posts, comments and the profile go with the user through foreign keys or `delete_user()`; reviews have no foreign key, so also run `DELETE FROM public.reviews WHERE user_id = '<user id>';`.

## Security

- `SECURITY DEFINER` with `search_path = public`: the function runs as its owner so it can delete from `auth.users`, and it only ever deletes `auth.uid()`; it takes no arguments.
- Only signed-in users can execute it (`REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated`).

## Adding tables or uploads

- A new table that stores a user id must use `ON DELETE CASCADE` or `ON DELETE SET NULL`, or be handled in `delete_user()`. A plain foreign key makes deletion fail for every user who has a row in it.
- Members cannot upload files today. If a bucket is opened to member uploads, delete the member's folder with the Storage API in `AuthService.deleteAccount()` before calling the RPC; Supabase does not allow deleting storage objects from SQL.

## Tests

- `supabase/tests/security/run.sh` (Docker): `60_email_verification_account_deletion.sql` deletes a member and an admin and checks that nothing of theirs is left and nobody else's data is touched.
- `npx jest tests/contracts/account.test.ts`
