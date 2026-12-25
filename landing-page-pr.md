# Wakati public pages: copy and design rules

The copy lives in the page files; this note records the rules they follow so edits stay consistent.

## Pages

| Route | File | Job |
| --- | --- | --- |
| `/` | `web/src/app/page.tsx` | Show the product: example week, a move-a-class demo on the real rule checker, the semester steps, electives, roles, FAQ |
| `/features` | `web/src/app/features/page.tsx` | What it does, in order of use |
| `/for-institutions` | `web/src/app/for-institutions/page.tsx` | What to bring, data and access, what it does not do yet |
| `/about` | `web/src/app/about/page.tsx` | Why it exists |
| `/get-started` | `web/src/app/get-started/page.tsx` | Choose how to join |

Header, footer, closing band and section layout: `web/src/components/marketing/site.tsx`.
Example timetable data: `web/src/lib/example-week.ts`.

## Claims

Only describe what the app does today. Do not advertise these until they are built:
exam timetables, single-class cancellation, one-off room booking, PDF or .xlsx export,
undo/redo, "find a slot", version comparison, portal or SIS integration, availability deadlines.

No customer logos, testimonials or numbers that are not real. Example data is labelled as such.

## Design

- Colours and fonts are tokens in `web/src/app/globals.css`. Brand red is for the logo and primary actions.
  Red also means a clash, so clashes always carry an icon or text as well.
- Headings use Schibsted Grotesk, body text Inter.
- Motion is small: classes settle into the grid once, sections ease in on scroll. Nothing is hidden
  without motion, and reduced motion shows the finished state.
