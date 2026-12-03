-- 070: Copyright Policy and Accessibility Statement as admin-editable legal documents
--
-- Adds two rows to public.legal_documents (migration 029):
--     'copyright'     → /copyright     (Copyright Policy)
--     'accessibility' → /accessibility (Accessibility Statement)
--   The slugs mirror LEGAL_DOCUMENT_SLUGS in src/services/LegalDocumentService.ts.
--
-- Nothing else changes: the RLS policies, privileges, normalize trigger and
-- version archive from 029 already cover every row, so the new documents are
-- publicly readable, editable only by admins (public.is_admin()), and every
-- edit archives the previous text in public.legal_document_versions.
--
-- Requires 029. Safe to re-run: the slug check is replaced and existing rows
-- are never overwritten (ON CONFLICT DO NOTHING). The seeded text is only the
-- initial draft; after an admin edits a document in the app, the database copy
-- is the source of truth.
--
-- Do not re-run 029 after this migration: 029 resets the slug check to its
-- three original slugs, which fails once these rows exist. Re-run 070 instead.

DO $$
BEGIN
  IF to_regclass('public.legal_documents') IS NULL THEN
    RAISE EXCEPTION 'public.legal_documents does not exist; apply 029_legal_documents.sql first';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Allow the new slugs (replaces the check created by 029)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.legal_documents'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%slug%'
  LOOP
    EXECUTE format('ALTER TABLE public.legal_documents DROP CONSTRAINT %I', c.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.legal_documents
  ADD CONSTRAINT legal_documents_slug_check
  CHECK (slug IN ('terms', 'privacy', 'community-guidelines', 'copyright', 'accessibility'));

-- ---------------------------------------------------------------------------
-- 2. Initial text
--    Same rules as 029: keep each body free of HTML and of anything that looks
--    like a javascript:/vbscript:/file:/data: link (including prose such as
--    "file" or "data" followed by a colon), so an optional sanitizer leaves it
--    unchanged. tests/contracts/legal-documents.test.ts checks this.
--    Both texts are drafts that still need the operator's review.
-- ---------------------------------------------------------------------------
INSERT INTO public.legal_documents (slug, title, content, effective_date)
VALUES
('copyright', 'Copyright Policy', $copyright$
This Copyright Policy explains how Preflightnet handles copyright in the content on our website and apps (the "Service") and how to tell us about content you believe infringes your copyright. It is part of our [Terms of Service and User Agreement](https://preflightnet.com/terms) and works together with our [Community Guidelines](https://preflightnet.com/community-guidelines).

## 1. Our approach

Users can share reviews, community posts, comments, images and files on the Service (together, "User Content"), and we publish study materials and other content of our own. We expect everyone who uses the Service to respect other people's copyright. When we learn that content infringes someone's copyright, we remove it, and we may close the accounts of people who infringe repeatedly.

## 2. Before you post or upload

- Post only content you created yourself or have permission to share.
- When you upload a file or image, we ask you to confirm that you created it or have permission to share it. Confirm only if that is true.
- Do not copy exam questions, paid courses, textbooks, manuals or other training materials you are not allowed to distribute, even in part.
- If you quote or summarize someone else's work, keep it short and credit the source.
- If you want to point others to an official publication or a resource made by someone else, link to the original source instead of uploading a copy.

You keep ownership of your User Content, as described in our Terms. Posting it does not give anyone else the right to copy it outside the Service.

## 3. How to report copyright infringement

If you believe content on the Service infringes your copyright, you can:

- **Use the Report option.** Open the "…" (More options) menu on the review, post or comment, choose **Report**, and select **Copyright** as the reason. You need to be signed in to report.
- **Email us** at [support@preflightnet.com](mailto:support@preflightnet.com) with the subject line "Copyright notice". You do not need an account to email us.

So that we can act on your notice, please include:

1. your name and contact details (an email address, and a postal address or phone number);
2. a description of the copyrighted work you believe has been infringed;
3. a link to each item on the Service you believe infringes it, or enough detail for us to find it;
4. a statement that you believe in good faith that the use is not authorized by the copyright owner, its agent or the law;
5. a statement that the information in your notice is accurate and that you are the copyright owner or are authorized to act on the owner's behalf; and
6. your physical or electronic signature (typing your full name is enough).

A report made with the Report option starts our review. For a formal notice we may ask you to send the details above by email.

Please make sure the content really infringes your rights before you report it. Knowingly making a false or misleading claim may make you responsible for the harm it causes.

## 4. What happens next

- We review every notice we receive. If a notice is incomplete, we may ask you for more information.
- If we conclude that the content infringes, or is likely to infringe, someone's copyright, we remove it or disable access to it. Uploaded files are also deleted from our storage.
- We tell the person who posted the content that it was removed and why.
- We aim to act on complete notices promptly.

## 5. If your content was removed by mistake

If you believe content you posted was removed because of a mistake or misidentification, or that you have the right to use it, email [support@preflightnet.com](mailto:support@preflightnet.com) with the subject line "Copyright counter-notice" and include:

1. your name and contact details;
2. a description of the content that was removed and where it appeared;
3. a statement that you believe in good faith that the content was removed by mistake or misidentification, or an explanation of why you have the right to use it; and
4. your physical or electronic signature.

We review every counter-notice fairly. Where appropriate, we may share it with the person who reported the content and restore the content.

## 6. Repeat infringers

We keep track of copyright removals. We may restrict, suspend or terminate the account of anyone who repeatedly posts infringing content, and we will terminate accounts in appropriate circumstances. A single serious case, such as uploading an entire copyrighted book or paid course, may be enough.

## 7. Our content

The Service, including its design, software, logos and the content we create, such as study materials, is owned by Preflightnet or its licensors. You may read and use it for your own personal, non-commercial learning, as described in our Terms. Please do not copy, republish or sell it without our written permission.

To ask for permission to use our content, email [support@preflightnet.com](mailto:support@preflightnet.com).

## 8. Changes to this policy

We may update this Copyright Policy from time to time. When we do, we will post the updated version on this page and change the effective date shown above.

## 9. Contact

For copyright notices, counter-notices and questions about this policy, email [support@preflightnet.com](mailto:support@preflightnet.com).
$copyright$, DATE '2026-12-01'),
('accessibility', 'Accessibility Statement', $accessibility$
Preflightnet wants everyone, including people with disabilities, to be able to find flight schools, read and write reviews, take part in the community and learn from our study materials. This statement explains the accessibility standard we are working toward, where our website and apps (the "Service") stand today, and how to tell us about a barrier.

## 1. Our goal

We aim to conform to the [Web Content Accessibility Guidelines (WCAG) 2.1](https://www.w3.org/TR/WCAG21/) at level AA, published by the World Wide Web Consortium (W3C). These guidelines explain how to make digital content easier to use for people with disabilities, including people who are blind or have low vision, are deaf or hard of hearing, or have motor, speech or cognitive disabilities.

This statement covers the Preflightnet website (preflightnet.com) and the Preflightnet mobile apps.

## 2. Current status

The Service is **partially conformant** with WCAG 2.1 level AA. "Partially conformant" means that some parts of the Service do not yet fully meet the standard.

We are reviewing every main page, including the home page, flight school listings and details, sign-in and sign-up, writing reviews and uploading content. We use automated checks (such as Lighthouse and axe) together with keyboard and screen-reader testing, and we will update this statement with the results and the fixes we make.

## 3. What we are working on

- making every feature usable with a keyboard alone (Tab, Enter, Space and Esc), with a clearly visible focus indicator;
- giving every form field a label and making sure screen readers announce error messages;
- adding text alternatives to images and names to icon-only buttons;
- making the star-rating control usable with a keyboard and a screen reader;
- giving each page a descriptive title and a clear heading structure, and identifying the page language;
- keeping a text contrast ratio of at least 4.5 to 1, and making sure pages still work when zoomed to 200%; and
- adding automated accessibility checks to our testing, so that problems are caught before release.

## 4. Known limitations

While this work is under way, you may run into the following:

- **Keyboard and focus.** Some buttons, menus and dialogs may be hard to reach or close with a keyboard, and the focus indicator may be hard to see in places.
- **Screen readers.** Some icon-only buttons and the star-rating control may not yet be announced with a clear name, and some error messages may not be read out automatically.
- **Page structure.** Some pages may not yet use headings in a logical order or have a unique page title.
- **Contrast and zoom.** Some secondary text may fall below a 4.5 to 1 contrast ratio, and some layouts may not adapt well when zoomed to 200%.
- **Content from others.** Reviews, community posts, comments and images posted by users may lack text alternatives or a clear structure. Links to school websites and social-media services (such as Instagram and TikTok) lead to sites we do not control, and their accessibility may vary.

If something you need is hard to use, contact us and we will help you get the information or complete the task another way.

## 5. Feedback and contact

We welcome your feedback on the accessibility of Preflightnet. If you run into a barrier, need information in a different format, or have a suggestion, email us at [support@preflightnet.com](mailto:support@preflightnet.com) with the subject line "Accessibility". It helps if you tell us:

- the page or feature (a link is ideal);
- what you were trying to do and what went wrong; and
- the device, browser and any assistive technology you use (for example, a screen reader and its version).

We aim to reply within 5 business days.

## 6. Compatibility

The Service is designed to work with current versions of major web browsers (Chrome, Safari, Edge and Firefox) and with the screen readers built into common operating systems, such as VoiceOver on Apple devices and TalkBack on Android. Older browsers and assistive technologies may not be fully supported.

## 7. How we assess accessibility

We assess the Service ourselves, using automated testing tools, manual checks with a keyboard and screen readers, and feedback from users. The Service has not yet been audited by an independent party.

## 8. Updates to this statement

This statement was prepared on December 1, 2026. We will update it as we fix the issues above, and review it at least once a year.
$accessibility$, DATE '2026-12-01')
ON CONFLICT (slug) DO NOTHING;
