# Release 2 plan: resume builder, training updates, exports, insight

Status: **draft for approval**. Covers PRD milestones 2 to 5 as one release. Milestone 6 (pilot) is UAT: first the profile builder, then the access flows.

## 1. Decisions already made

| # | Decision | Source |
|---|---|---|
| D1 | Students train and take assessments on NexPro (learning portal) before onboarding. They build their profile here at the same time. Training data reaches this app **only by Excel upload** from a coordinator or Training Manager. No live integration. | user |
| D2 | One resume per candidate in the Hexaware one-page template. Output is DOCX and PDF. Candidates may edit at any time. Autosave keeps a draft; an explicit **Submit** publishes a version. | user |
| D3 | Coordinators can **view** any profile by Superset ID but can **download** resumes only for their own batches. Training Managers view and download everything. | user |
| D4 | Coordinators cannot edit a profile. They **request changes**, which shows as a notification on the candidate's profile page and as an email. | user |
| D5 | Batch export: all resumes as a zip plus an Excel sheet of training and other details. Candidates download only their own resume. | user |
| D6 | Existing resume upload (PDF, DOCX) prefills the builder. Free-form entry always works. Extraction runs **locally**. No data goes to an outside AI service. | user |
| D7 | Uploaded files use local storage now, behind a storage interface. An S3 implementation is added when the app is hosted on AWS. | user |
| D8 | New dependencies approved: `docx` (Word output) and a headless browser for PDF (`playwright-core`, already a dev dependency, becomes a runtime one). | user |
| D9 | The consent and NDA text is the wording already published locally. Legal review of it is separate. | user |

## 2. Needed before the affected phase

- **Sample training Excel** (user will supply). Fixes the columns for phase 5 and the export sheet in phase 7.
- **Superset ID.** Confirm it is the same value as the existing Candidate ID. If so, no new field is needed.
- **Training Manager uploads.** Assumed: Training Managers can upload for any batch; coordinators for their own batches only.

## 3. Does the template fit one page? (measured)

Template geometry: US Letter, 1.55 in logo in the header, Aptos 8.5 pt body, about 652 pt of usable height. Measured with Arial, which is wider than Aptos, so it is the safe side.

| Content | Height | Result |
|---|---|---|
| Template's own sample | 560 pt | fits |
| Fresher with 3 projects, 3 education rows, an internship | 734 pt | over |
| Two roles at 650 characters plus other sections | 775 pt | over |
| Every section at its maximum | 1,445 pt | over twice |
| Very long unbroken words, URLs, names | 473 pt | fits |
| Devanagari text | 284 pt | fits |

**Design rule that follows**

1. The page holds roughly 2,000 characters of body text. Per-section maximums cannot all be reached at once.
2. The builder shows a live **page budget** from the same layout as the preview. Submit and download are blocked while it overflows. Nothing is cut silently (RR-5).
3. Safe wrapping is enforced: long words and URLs break, and each field has a hard maximum length to stop one field consuming the page.
4. Experience accepts internships. Freshers get projects and training as the main sections.
5. Keep a 10% safety margin because Word breaks lines slightly differently from a browser. Verify the DOCX in real Word during UAT.
6. Aptos cannot be embedded in a PDF, so the PDF uses a metric-close open font. The DOCX names Aptos and falls back on machines without it.

## 4. Data model (new)

- `Profile` (one per candidate): header fields, summary, `updatedAt`, `confirmedAt`, `status` (draft, submitted).
- `ProfileItem`: section (experience, project, education, certification), ordered fields, `source` (imported, coordinator upload, candidate), `trainingRef`.
- `SkillEntry`: category (the five template categories), name, unique per profile and name.
- `ProfileVersion`: JSON snapshot, author, source, date. Created on Submit and on a training upload (RR-2).
- `ResumeUpload`: stored file reference, size, type, status (extracted, confirmed, discarded), extracted JSON. Files are not in the database.
- `Training` catalogue: name, linked skills and categories, optional certification (TD-2).
- `TrainingUpload` and `TrainingRecord`: batch, uploader, rows, status, reversible as a whole (TD-4, TD-5).
- `ChangeRequest`: profile, requester, message, status (open, done), created and resolved dates. Drives the notification and the email.
- `Notification`: user, kind, text, read flag.
- Audit events added for: profile view by Superset ID, resume download, zip export, training upload, change request, file upload.

## 5. Build phases (each ends green: lint, typecheck, tests with coverage of 80% or more, browser tests, `npm audit`)

| Phase | Outcome | Notes |
|---|---|---|
| 1 | Profile data model, draft autosave, submit, versions, validation | API tests first. Field limits enforced server-side. |
| 2 | Page budget engine | One layout module shared by the preview and PDF. Tests use the edge cases in section 3. |
| 3 | Builder screens: sections, live preview, budget meter, completeness | Accessible: WCAG 2.2 AA, keyboard, both themes. |
| 4 | DOCX and PDF output | DOCX from the template's styles. PDF through the headless browser, JavaScript off, no network, data only. |
| 5 | Training catalogue and Excel upload: template download, validate, preview, apply, reverse | Never overwrites candidate-written text; skills de-duplicated; data for non-activated candidates held until activation. |
| 6 | Resume upload and prefill (PDF, DOCX) | Local parser. Nothing is published before the candidate confirms. Failure falls back to manual entry. |
| 7 | Staff: lookup by Superset ID, profile view, change requests with notification and email, per-batch zip and Excel export | Role checks on every route. |
| 8 | Search and filters, reminders, reconfirmation, staleness | PRD EX-1 to EX-3, CP-3, CP-5, CP-6. |
| 9 | Dashboards: skills, certifications, readiness, projects by technology | PRD DA-1 to DA-4. |
| 10 | Security review, accessibility pass, UAT guide | UAT order: profile builder first, then access flows. |

## 6. Security and privacy

- **Lookup by Superset ID** is an exact match only. No browsing across batches. Every view is audited.
- **Downloads and exports** check the role and the batch on the server for every file. A zip never includes a resume the requester may not download.
- **Uploaded files**: size cap, type checked by content and not by name, files kept outside any public folder, random storage names, never executed, opened only through an authenticated route. DOCX files are treated as zip archives with limits against oversized or nested contents.
- **Excel exports** neutralise cells that start with `=`, `+`, `-` or `@` so a candidate cannot plant formulas.
- **PDF rendering** takes only escaped profile data, with scripts and network access disabled.
- **Data minimisation**: no photo, date of birth or home address. Phone and email are required by the template.
- **Retention and deletion** periods are still undecided by the data owner. The design keeps deletion possible (profile, versions, files).

## 7. Risks

| Risk | Handling |
|---|---|
| Word pagination differs from the preview | 10% margin, real Word check in UAT |
| Resume text extraction is poor on scanned or odd layouts | Candidate confirms every field; manual entry always possible |
| Excel sheet format differs from what is assumed | Wait for the sample before phase 5 |
| Superset ID is not the Candidate ID | One migration to add a field and update imports |
| Hosting on AWS changes storage and the browser binary | Storage interface now; headless browser documented for the container |

## 8. Out of scope

Live NexPro or Superset integration, AI-written text, multiple templates, job matching, public signup, coordinator edits to candidate profiles.
