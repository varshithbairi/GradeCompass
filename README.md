# Grade Compass for IITH Pulse

A Chromium extension (Chrome, Brave, Edge) that reads your **Course Info** page on
[IITH Pulse](https://pulse.iith.ac.in/course-info) and builds a clean, printable academic summary.

- SGPA per semester and CGPA, with a trend chart, credits by course type and grade distribution
- **Estimate grades** for ungraded courses and see "SGPA / CGPA with your estimates"
- **Target planner**: what your remaining courses must average to reach a CGPA goal
- **Conversion simulator**: the effect of the one-time Additional ⇄ elective conversion
- Save as PDF (print) or a standalone HTML file

Everything runs locally in your browser. Nothing is sent anywhere.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder (the one with `manifest.json`).

## Use

1. On Pulse, open **Course Info**, switch to **List** view, clear filters and search, and expand every semester.
2. Click the extension → **Get grades**. It waits for Pulse to finish loading grades.
3. Check the notes, pick the semesters to include, then **Open report** (or **Save HTML**).
4. In the report tab, use the tabs at the top: **Report**, **Estimate grades**, **Target planner**, **Conversion simulator**.
   **Print / PDF** always prints the report.
5. **Grade hidden on Pulse?** Pulse doesn't show a course's grade until its course feedback is submitted. On the
   **Report** tab, those courses (and only those) have a picker in the **Grade** column: pick the grade you were
   told and it counts as a real grade (labelled *entered*), unlike estimates. A course counts as "grade hidden"
   when it has no grade, isn't Additional, its feedback isn't marked submitted, and either its semester is
   finished (before the current feedback semester — Pulse drops the whole Grade column when every grade in a
   semester is hidden) or, in the current feedback semester, its feedback window has already started. Under each course from the current feedback semester you'll see its feedback status
   (open · closes …, opens …, closed, submitted); courses whose feedback is open now are listed at the top with a
   link to Pulse's Course feedback page.

## GPA rules

From the IITH Academic Handbook (§3.3.5, §3.5.4–3.5.5) and portal practice:

| Grade | A+ | A | A- | B | B- | C | C- | D | P | F / FS / FR |
|---|---|---|---|---|---|---|---|---|---|---|
| Points | 10 | 10 | 9 | 8 | 7 | 6 | 5 | 4 | 2 | 0 |

- S, S\*, U and AU are not counted. Ungraded and I (incomplete) courses are skipped until graded.
- **Additional** courses count in neither SGPA nor CGPA. Minor/Honors courses stay out of the main CGPA.
- SGPA keeps a failed grade permanently; CGPA counts each course code once using its latest grade,
  so a cleared backlog replaces the F.
- A failed elective cleared with a *different* course can be marked in the popup to leave it out of CGPA.
- Course types are taken as Pulse shows them today.

Results are estimates — the official grade card and transcript take precedence.

## Project layout

```
manifest.json
assets/icons/                 extension icons
src/
  core/                       pure logic (no DOM) — safe to unit-test
    grading.js                grade points, course/term helpers
    gpa.js                    SGPA, CGPA, history, estimates
    planner.js                target CGPA planner
    conversion.js             Additional ⇄ elective simulator
    feedback.js               course feedback status and hidden-grade rules
  content/
    scrape-course-info.js     injected into Pulse to read the tables and feedback page (must stay self-contained)
  report/
    report.html               report template (styles + <!--slot:…--> markers)
    render.js                 fills the template
    sections.js, chart.js     report building blocks
    html.js                   escaping and slot helpers
  shared/handoff.js           popup → workspace hand-off, downloads, template loading
  shared/remember.js          "Remember in this browser" storage (on by default)
  popup/                      toolbar popup
  workspace/
    workspace.*               tabbed workspace page
    tools/                    one module per tool; register new ones in tools/index.js
tests/                        Node tests with fictional data (`npm test`)
```

### Adding a feature

- **New calculation** → add a pure function in `src/core/` and a test in `tests/`.
- **New report section** → add a builder in `src/report/sections.js`, a slot in `report.html`, and fill it in `render.js`.
- **New workspace tool** → copy one of `src/workspace/tools/*.js` (`id`, `label`, `mount`, `refresh`, `reportExtras`) and add it to `tools/index.js`.
- **Pulse layout changed** → only `src/content/scrape-course-info.js` reads the page.

## Privacy

- Reads only the active Pulse tab, and only when you click **Get grades** (`activeTab` + `scripting`). It also loads Pulse's own Course feedback page in a hidden frame inside that tab to read feedback status; it never reads login tokens or calls Pulse's API.
- Data is passed to the workspace through in-memory session storage and deleted as soon as it is read.
- Estimates and entered grades are remembered in this browser by default ("Remember in this browser" is ticked). Unticking a box deletes that saved data and keeps it off next time. Nothing leaves your browser.
- No student data is stored in the code; the tests use made-up records.

## Tests

Requires Node 18+: `npm test`
