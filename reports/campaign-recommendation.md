> Round 3 (2026-11-15): at the client's request the homepage hero is the original video again and the campaign slides no longer appear in the hero. Campaigns still drive the **/events** page from the same data and `/admin/campaigns`. The recommendation below stands as the option to re-enable later (the slider code is kept in `public/js/round2.js`).

# Campaigns on the homepage: recommendation

Client minutes, 4 November: the homepage must feature campaigns (PCOS classes, Children's Day vaccination and similar), the hero may change weekly or monthly, and the placement is open. This is what we built and the two alternatives we considered.

## Recommendation: a campaign slider in the hero area (built)

- The hero is a slider. Slide 1 is always the default brand slide (the H1, the search bar and the Book An Appointment / Request a Callback buttons). Every **active** campaign whose dates include today is added as a further slide: title, one-line subtitle, optional description and image, a button and a link to Events & Outreach.
- Campaigns are data: `campaigns[]` with `title`, `subtitle`, `description`, `image`, `ctaText`, `ctaLink`, `startDate`, `endDate`, `active`, `location`. They are added, edited, scheduled and switched on or off at **/admin/campaigns**. Nothing in the code changes when a campaign rotates; a campaign goes live on its start date and drops off after its end date on its own.
- The same records drive the **/events** page (active and upcoming at the top, past events below, an empty-state message when there are none).
- Accessibility: arrows, dots, a pause button and a live region; autoplay pauses on hover and on keyboard focus; no autoplay when the visitor prefers reduced motion; inactive slides are inert.
- Preview mode (the Vercel review link): two clearly labelled placeholder slides ("PCOS awareness class – details to be confirmed", "Children's Day vaccination drive – details to be confirmed") so the client can see the pattern. No dates or details were invented. In production nothing appears until a real campaign is entered.

Why this placement: the hero is the one area every visitor sees, the brand slide keeps booking as the first action, and a slide can carry an image, a date and a button without pushing the appointment form down the page.

## Alternative 1: a campaign banner above the form (not built)

A slim strip under the header or above the booking area ("PCOS awareness class, Saturday – register") on every page.

- Pros: visible on every page, not only the homepage; cheap to build; no slider logic.
- Cons: a strip competes with the sticky action bar and the header for the top of the page; little room for an image or a second campaign; it becomes banner blindness within weeks.

## Alternative 2: a separate homepage campaign section (not built)

A "Campaigns and events" section lower on the homepage, cards in a row, fed by the same data.

- Pros: room for several campaigns at once, with images and full details; the hero stays a single calm slide.
- Cons: it sits below the fold, so a weekly campaign is seen by far fewer visitors; it duplicates the /events page.

A middle path remains available at no extra cost: if the client later wants both, the slider stays and the events section can be added by reusing the `/events` cards on the homepage.

## Where else awards could appear

Awards are data too (`awards[]`: `title`, `issuer`, `year`, `image`), shown as a slider next to the Rainbow Bridge section on the homepage, with placeholders in preview mode and hidden in production while empty. Further places, in order of usefulness:

1. **About Us**: a short "Recognition" row under the Neotia Healthcare family cards. Awards belong with the organisation's story.
2. **Doctor profiles**: the "Awards & Accolades" block already exists per doctor (`doctors[].awards`), for individual honours.
3. **Speciality pages**: an award tied to a department (for example a nursing or NICU recognition) could be shown as a single line under the overview, filtered by a `department` field on the award.
4. **Footer strip**: a row of award logos. Only worth it once there are three or more with logos the client can share.

## What we need from the client

- For each campaign: title, one-line subtitle, start and end dates, where it happens, the action (register, call back, book) and, if available, a landscape image (about 1200 × 700).
- For each award: title, issuing body, year and a logo or photo.
