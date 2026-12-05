# Third-Party Services

The external services Preflightnet uses in production, with what each one does and which personal information it handles.

Last verified: 2026-12-03, against the live site (preflightnet.com) and the `main` branch.

## Services in use

| Service | Category | What it does | Personal information it handles | Location |
|---|---|---|---|---|
| **Supabase** (Supabase, Inc.) | Database, authentication, file storage, account emails | Stores all app data. Handles sign-up, sign-in, password changes and password resets. Stores school images. Sends account emails such as password-reset messages. | Email address, password (stored only as a salted hash by Supabase Auth; the app never sees or stores it), display name, reviews, posts and comments, sign-in sessions, request logs (IP address) | United States (East US, North Virginia) |
| **Expo EAS Hosting** (650 Industries, Inc.) | Web hosting | Serves the website at preflightnet.com and preflightnet.expo.app, on Cloudflare's network. | Request logs: IP address, browser and device type, page requested, date and time | United States and a global edge network |
| **Namecheap** (Namecheap, Inc.) | Domain, DNS, email forwarding | Registers preflightnet.com and hosts its DNS. Forwards mail sent to support@preflightnet.com to the operator's mailbox. | Sender's email address and message content (support email only) | United States |
| **i.pravatar.cc** | Placeholder images | Shows a placeholder profile picture next to each review. The viewer's browser loads the image directly from this service. | Viewer's IP address; the reviewer's display name, which is part of the image address | Not published by the provider |

**SDKs.** The Supabase JavaScript client (`@supabase/supabase-js`) is the only SDK in the app that talks to an external service. The other libraries (navigation, icons, Markdown rendering, image picker) run on the device and send nothing out. Icon fonts are served from preflightnet.com itself.

## Not used

- Analytics, advertising and tracking pixels
- Error tracking
- Social login (sign-in is email and password only)
- Push notifications
- Maps
- Payments

The home page links to Preflightnet's Instagram and TikTok pages. These are plain links with no SDK, so nothing is sent to those services unless the user follows the link.

## Where each service is configured

- **Supabase**: `src/lib/supabase.ts` (client), `src/services/AuthService.ts` (auth and account emails), `src/services/ImageUploadService.ts` (`school-images` bucket), `supabase/migrations/` (schema and policies). Project settings are in the Supabase dashboard.
- **Expo EAS Hosting**: `app.json` (Expo account `preflightnet`). The site is published with `npx expo export --platform web` and then `eas deploy`.
- **Namecheap**: DNS records for preflightnet.com (name servers `dns1`/`dns2.registrar-servers.com`, mail `eforward*.registrar-servers.com`).
- **i.pravatar.cc**: `src/services/FlightSchoolService.ts` (`addReview` stores the avatar address with each new review) and `src/data/mockData.ts`.

## Keeping this document current

When you add, remove or replace an external service (for example a dedicated email provider for Supabase Auth emails, analytics or error tracking), update this file and the Privacy Policy's "How we share information" and "International transfers" sections (Admin → Legal Documents) in the same change.
