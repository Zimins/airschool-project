-- 080: Accessibility Statement after the WCAG 2.1 AA work (LIGH-575)
--
-- Replaces the draft text that 070 seeded for /accessibility with the results
-- of the December 2026 accessibility review.
--
-- Only touches the 'accessibility' row, and only while no admin has edited it
-- in the app (updated_by IS NULL: 029's trigger records the admin on every
-- in-app save). Once an admin has edited the statement, the database copy is
-- the source of truth and this migration leaves it alone (it prints a notice);
-- paste the text below in Admin -> Legal Documents instead.
--
-- The previous text is archived in public.legal_document_versions by 029's
-- trigger. Safe to re-run: it does nothing when the text is already current.
-- Requires 029 and 070. Same text rules as 029/070: no HTML, nothing that
-- looks like a javascript:/vbscript:/file:/data: link (tests/contracts/accessibility.test.ts).

DO $$
DECLARE
  new_content text := $accessibility$
Preflightnet wants everyone, including people with disabilities, to be able to find flight schools, read and write reviews, take part in the community and learn from our study materials. This statement explains the accessibility standard we follow, where our website stands today, and how to tell us about a barrier.

## 1. Our goal

We aim to conform to the [Web Content Accessibility Guidelines (WCAG) 2.1](https://www.w3.org/TR/WCAG21/) at level AA, published by the World Wide Web Consortium (W3C). These guidelines explain how to make digital content easier to use for people with disabilities, including people who are blind or have low vision, are deaf or hard of hearing, or have motor, speech or cognitive disabilities.

This statement covers the Preflightnet website (preflightnet.com). The Preflightnet mobile apps share most of their screens with the website, but we have not yet tested them in the same depth.

## 2. Current status

The Preflightnet website is **partially conformant** with WCAG 2.1 level AA. "Partially conformant" means that most of the website meets the standard, but some parts do not yet fully meet it (see "Known limitations" below).

In December 2026 we reviewed every main page: the home page and the flight school list, flight school pages, sign-in and sign-up, writing a review, the community board, Study Materials, our legal pages and the screens our team uses to publish content. On these pages:

- automated checks with Lighthouse and axe find no critical or serious accessibility issues;
- every feature can be used with a keyboard alone; and
- pages keep working when zoomed to 200%.

## 3. What we changed

- **Keyboard.** Every button, link, tab, checkbox and menu can be reached with Tab and used with Enter or Space. Dialogs keep the focus inside while they are open, close with Esc and return the focus to where you were. A clearly visible focus indicator shows where you are.
- **Forms.** Every form field has a label that screen readers announce. Error messages are announced as soon as they appear, and the field with the problem is marked as invalid.
- **Names and text alternatives.** Icon-only buttons have names (for example "Close", "Show password" or "Open profile menu"), photos have text alternatives, and decorative icons are hidden from screen readers.
- **Star ratings.** The rating picker works like a group of radio buttons: use the arrow keys to choose 1 to 5 stars, and screen readers announce the selected rating. Ratings shown on schools and reviews are announced as text, for example "Rated 4 out of 5".
- **Page structure.** Each page has a unique, descriptive title, one main heading and a logical heading order, and marks its main content (and, in the admin area, the navigation) as landmarks. The page language is set to English.
- **Contrast and zoom.** Text has a contrast ratio of at least 4.5 to 1 against its background (3 to 1 for large text), and layouts adapt when the page is zoomed to 200%.
- **Status messages.** Changes such as the number of schools found by a search are announced without moving the focus.
- **Testing.** Automated accessibility and keyboard tests run on the main pages, so that problems are caught before release.

## 4. Known limitations

- **Content from others.** Reviews, community posts, comments and images posted by users may lack text alternatives or a clear structure. Links to school websites and social-media services (such as Instagram and TikTok) lead to sites we do not control, and their accessibility may vary.
- **Study Materials editor.** The editor our team uses to write Study Materials is labelled and keyboard accessible, but some of its formatting menus may not be fully announced by every screen reader. This editor is only used by our staff; published Study Materials are not affected.
- **Horizontal lists.** The city and state filters on the home page scroll sideways. Each filter can be reached with Tab, and the list scrolls to the focused filter.
- **Mobile apps.** We have not yet tested the iOS and Android apps with VoiceOver and TalkBack in the same depth as the website.

If something you need is hard to use, contact us and we will help you get the information or complete the task another way.

## 5. Feedback and contact

We welcome your feedback on the accessibility of Preflightnet. If you run into a barrier, need information in a different format, or have a suggestion, email us at [support@preflightnet.com](mailto:support@preflightnet.com) with the subject line "Accessibility". It helps if you tell us:

- the page or feature (a link is ideal);
- what you were trying to do and what went wrong; and
- the device, browser and any assistive technology you use (for example, a screen reader and its version).

We aim to reply within 5 business days.

## 6. Compatibility

The website is designed to work with current versions of major web browsers (Chrome, Safari, Edge and Firefox) and with the screen readers built into common operating systems, such as VoiceOver on Apple devices and Narrator on Windows. Older browsers and assistive technologies may not be fully supported.

## 7. How we assess accessibility

We assess the website ourselves: with automated tools (Lighthouse and axe) on every main page, by using each page with a keyboard alone, by checking each page zoomed to 200%, and with automated accessibility tests that run before release. The website has not yet been audited by an independent party.

## 8. Updates to this statement

This statement was last updated on December 3, 2026, after the accessibility review described above. We will update it when we make further changes, and review it at least once a year.
$accessibility$;
  updated_rows integer;
BEGIN
  IF to_regclass('public.legal_documents') IS NULL THEN
    RAISE EXCEPTION 'public.legal_documents does not exist; apply 029_legal_documents.sql and 070 first';
  END IF;

  UPDATE public.legal_documents
     SET content = btrim(new_content, E' \t\r\n'),
         effective_date = DATE '2026-12-03'
   WHERE slug = 'accessibility'
     AND updated_by IS NULL
     AND content IS DISTINCT FROM btrim(new_content, E' \t\r\n');
  GET DIAGNOSTICS updated_rows = ROW_COUNT;

  IF updated_rows = 0 THEN
    RAISE NOTICE 'Accessibility Statement not changed: it is missing, already current, or was edited by an admin (update it in Admin -> Legal Documents).';
  END IF;
END;
$$;
