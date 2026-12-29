# Design

How the dashboard looks and why, plus a tracker of design work. Update both when you change the interface.

## Idea

**The connection line is the design.** It comes from the logo and always carries data:

| Line | Meaning |
|---|---|
| Double | Covered: documented as using hybrid PQC. Two strands, classical and post-quantum together |
| Single | Not covered: documented without it, or outside its scope |
| Dashed | Not publicly confirmed: public pages do not settle it |
| Broken | The simulated handshake failed |

This line is only for hybrid key exchange. TLS 1.3, AES, signatures and every other capability use plain text, never the line, the green or the word "Covered".

Never use these lines as decoration. Never draw a double line without documented evidence or a recorded handshake. Every line also has a text equivalent.

On a service page, connections that meet at the same point are drawn as one path, such as client, edge and origin. Only the provider's side can join two connections: two lines from "client" are two different clients. Each line keeps its own state, the caption says that no claim is made about the whole path, and the rows below say the same in words.

Counts of connections use bar segments in the same three states: solid accent, solid gray and dashed outline. Bars share one scale and show plain counts, never percentages, because "not publicly confirmed" is not a failing score.

## Foundations

Values live in [`styles.css`](dashboard/src/styles.css). Use the names, not raw colors.

- **Color:** white pages, deep petrol (`band`) page openings, and one accent, green to mint, for coverage and actions. Amber means review or caution. `.on-band` swaps the palette for everything inside a dark area.
- **Type:** Archivo, slightly widened, for headings. IBM Plex Sans for text. IBM Plex Mono only for algorithm names and commands.
- **Layout:** content is up to 80rem wide and left aligned, with the heading beside the content on large screens. Rules and space separate items. Avoid grids of identical cards.
- **Shape:** 4px corners on controls, no shadows.
- **Motion:** nothing moves on its own.
- **Words:** sentence case, plain verbs, no marketing claims. Official status names keep their capitals.

## Quality floor

- Text contrast of at least 4.5:1 in light and dark mode
- No sideways scrolling at 375, 768 and 1440 pixels
- Full keyboard use with visible focus
- Meaning never depends on color alone
- No third-party requests, trackers or provider logos

## Tracker

### Done, December 2026

- [x] Replaced the stat boxes with a drawing of every connection, then the drawing with a provider summary, because unnamed lines were hard to read and to use as links
- [x] Gave every page a strong opening and a display typeface
- [x] Turned the coverage table and service cards into connection diagrams with text labels
- [x] Folded the filters away on phones, so results start on the first screen
- [x] Added "On this page" navigation to service pages
- [x] Grouped news by month and used the full width on the About page
- [x] Showed the simulator result as a connection between client and server
- [x] Put the answer first on every page and folded details under plain titles (`Fold`). Limits that change what a result means stay visible
- [x] Added a real endpoint test to the "Test a site" page, first on the page and written in JavaScript, with OpenSSL (including a certificate check) and PowerShell sections below, for people who run the site locally
- [x] Fixed status labels that overlapped their descriptions

### Next

- [ ] **Social preview image.** Shared links have a title and text but no picture. Needs the final public address.
- [ ] **Named human reviewers.** "No person yet" on every record is the biggest limit on trust. Design cannot fix it.
- [ ] **Screen reader test.** Test with NVDA and VoiceOver. Only structure and labels have been checked so far.
- [ ] **Compare services.** Put two or three services side by side, without ranking them.
- [ ] **Status history.** Show when and why a status changed. Needs history in the catalog data.

### Later

- [ ] Light and dark switch. The site follows the device setting today.
- [ ] Print layout for a service record
- [ ] Custom domain

## Accessibility and print

- `accessibility.test.tsx` runs axe on every page. It cannot see contrast, so run axe in a browser in both themes after a color change.
- Printing opens every folded section, uses black on white, hides controls and writes out source addresses. Line shapes, not colors, carry the state.
- Header links are for the main tasks. Reference pages are linked from the footer, so the header fits on a phone.
- An area that scrolls sideways needs `relative`. Without it, hidden labels inside it widen the whole page on phones.
