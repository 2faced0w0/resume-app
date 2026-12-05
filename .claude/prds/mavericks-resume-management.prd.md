# Mavericks Resume Management Application

*Product Requirements Document. Draft, 4 December 2026.*

Priority key: **Must** = needed for MVP. **Should** = MVP if capacity allows. **Later** = after MVP.

## 1. Problem

Resumes for Mavericks are collected through the Superset platform in the 6th or 7th semester and are mostly academic. After the training program, most candidates do not add training details, certifications, skills or projects. When a business evaluation is scheduled, candidates need extra time to update their resumes, which delays evaluation and deployment.

## 2. Evidence

- Management observation: resume updates delay business evaluations and deployment.
- A standard Hexaware resume format and a defined set of post-training details already exist.
- Baseline turnaround time and share of outdated resumes: **TBD - needs validation via a sample of recent evaluation cycles.**

## 3. Users and roles

| Role | Context | Main need |
|---|---|---|
| Candidate (Maverick) | Campus hire before, during and after training | Keep a correct resume with little effort |
| Coordinator (the execution team) | Runs training batches and prepares business evaluations and deployments | Invite candidates, load training data, chase gaps, find candidates and download current resumes |
| Training Manager (`admin` in code) | Owns access and configuration | Manage roles, catalogues, consent text |

**Not for:** external recruiters, clients, applicants who are not invited, and employees outside the Mavericks program.

### Role-permission matrix (proposed)

The execution team and batch coordinators are one role, Coordinator (decided 5 December 2026): they see every batch and change only the batches assigned to them.

| Action | Candidate | Coordinator | Training Manager |
|---|---|---|---|
| View and edit own profile | Yes | - | - |
| View other candidates' profiles | No | Yes | Yes |
| Edit another candidate's data | No | Assigned batches, logged | Yes, logged |
| Invite candidates | No | Assigned batches | Yes |
| Upload training Excel | No | Assigned batches | Yes |
| Configure trainings and skills | No | Yes | Yes |
| Send update-request email | No | Yes | Yes |
| Download resumes | Own | Yes | Yes |
| View dashboards | No | Yes | Yes |
| Manage roles and consent/NDA text | No | No | Yes |
| View audit log | No | No | Yes |

## 4. Hypothesis

We believe a **central, auto-updated resume repository in the standard Hexaware format** will **remove the wait for resume updates before business evaluations** for **coordinators (the execution team) and Mavericks**. We will know we are right when a current resume is available on the same day it is requested.

## 5. Success metrics

All targets are proposals to be agreed once baselines are measured.

| Metric | Baseline | Proposed target | How measured |
|---|---|---|---|
| Time from evaluation request to current resume | TBD | Under 1 working day | Request and download timestamps |
| Resumes showing completed training within 7 days of training completion | TBD | 95% or more | Completion date and version timestamps |
| Candidates confirming their profile within 14 days of training completion | TBD | 80% or more | Confirmation timestamps |
| Invitation activation within 7 days | TBD | 85% or more | Invitation status |
| Profiles meeting all mandatory fields | TBD | 90% or more | Completeness score |
| Extracted fields accepted by candidates without correction | TBD | 70% or more | Review screen edits |

## 6. Recommendation

**Pursue it, as a tightly scoped MVP with one pilot batch.** The pain is specific, the output format is fixed, and the missing data (training and skills) is already known to the training teams, so it need not depend on candidates typing it.

| Option | Effort | What it solves | Gap |
|---|---|---|---|
| Shared template plus email reminders | Low | Format consistency | Still depends on every candidate acting; no central view |
| Extend Superset | Unknown; depends on its extensibility and ownership | Reuses existing resume collection | Post-training data and Hexaware format may not fit: **TBD - confirm with the Superset owner** |
| Dedicated application | Highest | Central data, auto-update, downloads, analytics | Needs build, hosting, security review and an owner |

**Would change the answer:** the baseline delay turns out to be small; Superset or an existing internal talent system can already do this; no team will own the application and the training data.

**Cheap test before the full build:** for one batch, merge the training sheet into the template for each candidate and measure the time saved at the next evaluation.

## 7. Scope: MVP requirements

### 7.1 Access and onboarding

| ID | Requirement | Priority |
|---|---|---|
| AC-1 | There is no public or open self-registration anywhere in the application. | Must |
| AC-2 | Coordinators sign in only through corporate single sign-on (SSO) with Microsoft Entra ID. The local deployment uses Clerk in its place. | Must |
| AC-3 | Training Managers sign in through the same SSO. | Must |
| AC-4 | Candidates get an account only from an email invitation, and sign in with their email and the password they set during onboarding. The application manages this login itself, locally and hosted. | Must |
| AC-5 | Coordinators can invite candidates individually or in bulk from Excel, and can resend or revoke. | Must |
| AC-6 | Access follows the role matrix and is enforced for every view, download and change. | Must |
| AC-7 | Access can be disabled when a candidate leaves the program. | Must |

### 7.2 Resume repository and format

| ID | Requirement | Priority |
|---|---|---|
| RR-1 | One current profile per candidate; the resume is generated from it. | Must |
| RR-2 | Every published change creates a version with date, author and source. Earlier versions can be viewed. | Must |
| RR-3 | Output follows the Hexaware one-page template (below). Candidates cannot change layout or styling. | Must |
| RR-4 | Download as DOCX and PDF. | Must |
| RR-5 | Content that exceeds one page or a section limit is flagged, and a person chooses what to include. Nothing is silently cut. | Must |

**Template content rules** (limits for Experience come from the template; other rules are proposed)

| Section | Content | Rule |
|---|---|---|
| Header | Name, title, location, phone, email, LinkedIn, GitHub | Name, title, phone and email mandatory; links optional |
| Professional Summary | Short narrative | Mandatory; length limit TBD from template owner |
| Experience | Employer, role, location, dates, bullets | Maximum 3 bullets; 650 characters per role including bullets (recommended limit in template) |
| Selected Projects | Name, technologies, year, description | At least one for trained candidates |
| Education | Degree, institution, year | Mandatory |
| Certifications | Name, issuer, year | Optional |
| Technical Skills | Languages, Frameworks, Cloud & DevOps, Databases, AI / Data | Every skill belongs to one category |

Candidates without work experience: the proposal is to omit the Experience section, or show training or internship under it. **TBD - confirm with the template owner.**

### 7.3 Training data (Excel)

Training completion, certification and skill data arrives as Excel uploads. There is no system integration in the MVP.

| ID | Requirement | Priority |
|---|---|---|
| TD-1 | A downloadable Excel template is provided. | Must |
| TD-2 | Coordinators can configure a training catalogue: training name, linked skills with categories, and optionally a certification. | Must |
| TD-3 | An upload is validated and previewed before anything is applied, with a row-level error report. | Must |
| TD-4 | Re-uploading the same record does not create duplicates; a corrected row updates the earlier one. | Must |
| TD-5 | A wrong upload can be reversed as a whole. | Should |

**Proposed upload columns**

| Column | Required | Notes |
|---|---|---|
| Employee or candidate ID | Yes | Matching key; which ID exists at this stage is TBD |
| Candidate email | Yes | Cross-check against the ID |
| Batch code | Yes | Must be a batch the uploader manages |
| Training name | Yes | Must exist in the catalogue |
| Completion status | Yes | Only "Completed" updates resumes |
| Completion date | When completed | Cannot be in the future |
| Extra skills | No | Added to the catalogue's linked skills |
| Certification name, issuer, date | No | All three or none |
| Project title, technologies, description | No | Candidate may refine the description |

### 7.4 Candidate profile, requests and downloads

| ID | Requirement | Priority |
|---|---|---|
| CP-1 | A guided profile builder collects everything the template needs. | Must |
| CP-2 | Candidates can review, edit and confirm their profile at any time and see a preview. | Must |
| CP-3 | Candidates are asked to reconfirm periodically (proposed: every 90 days, configurable). | Must |
| CP-4 | The source of each item is visible: imported, uploaded by coordinator, or entered by candidate. | Should |
| CP-5 | Completeness and staleness indicators are shown per profile. | Must |
| CP-6 | Automatic reminders are sent for incomplete or stale profiles. | Should |
| UR-1 | Coordinators can send update-request emails to one, selected or filtered candidates. | Must |
| UR-2 | Each request shows status: sent, delivery failed, opened in app, completed, overdue. | Must |
| EX-1 | Search and filter by name, batch, skill, certification, training and last-confirmed date. | Must |
| EX-2 | Download one resume, or many as a single archive. | Must |
| EX-3 | Search results and downloads show how current each resume is. | Must |
| AU-1 | Sign-ins, invitations, uploads, edits by others, downloads and emails are recorded in an audit log. | Must |

### 7.5 Dashboards and analytics

| ID | Requirement | Priority |
|---|---|---|
| DA-1 | Skill and certification counts, filterable by batch. | Must |
| DA-2 | Resume readiness: invited, incomplete, ready, stale. | Must |
| DA-3 | Project experience by technology. | Must |
| DA-4 | Export of dashboard data to Excel. | Should |

## 8. Mandatory workflows

### WF-1 Import an existing resume

**Steps:** the candidate uploads their existing resume in the profile builder; the system extracts header, education, projects, skills and certifications; the candidate reviews and corrects; confirmed data enters the profile. Training details and newly gained skills are added later through WF-2. There is no export from Superset and no bulk import.

**Failure cases:** unsupported, corrupt, oversized or scanned-image file; low-confidence extraction; candidate has no existing resume or uploads the wrong file.

**Acceptance criteria**
- [ ] PDF and DOCX files are accepted (other formats TBD).
- [ ] Nothing extracted appears in a published resume before the candidate confirms it.
- [ ] Uncertain or missing fields are highlighted.
- [ ] If extraction fails, the candidate can still complete the profile manually.
- [ ] The candidate can discard an upload and upload another file.

### WF-2 Add skills automatically on training completion

**Steps:** coordinator uploads the training sheet; the system validates and previews; coordinator confirms; each completed training, its skills and any certification or project are added; a new resume version is created; the candidate is notified.

**Failure cases:** unknown candidate or training; duplicate rows; skill already present; candidate not yet activated; resume would exceed one page; partly invalid file.

**Acceptance criteria**
- [ ] Valid rows apply without any candidate action; invalid rows are reported and do not block valid ones.
- [ ] A skill never appears twice.
- [ ] Existing candidate-written content is not overwritten.
- [ ] If the page limit is reached, the data is stored in the profile and the candidate is asked to choose what to show.
- [ ] Data for a candidate who has not activated is held and applied on activation.

### WF-3 Coordinator-triggered update email

**Steps:** coordinator selects a training (name and skills configurable) and recipients; previews the email; sends; candidate follows the link, signs in, adds training and project details, and confirms.

**Failure cases:** bounced email; recipient not yet activated (send or resend the invitation instead); no response by the due date; accidental repeat send.

**Acceptance criteria**
- [ ] Training name, skills, message text and due date are configurable without a code change.
- [ ] The link opens the relevant section after sign-in and grants no access by itself.
- [ ] The coordinator sees status per recipient and can remind only those pending.
- [ ] A repeat send within a short window asks for confirmation.

### WF-4 Coordinator sign-in through SSO

**Steps:** coordinator chooses corporate sign-in; authenticates with the identity provider; the application applies the assigned role and batches.

**Failure cases:** no assigned role; disabled account; identity provider unavailable.

**Acceptance criteria**
- [ ] In hosted environments coordinators have no application password; local development may use Clerk test accounts.
- [ ] A valid corporate account without an assigned role is refused with guidance on requesting access.
- [ ] Disabling the corporate account ends access.
- [ ] If sign-in is unavailable, a clear message is shown and no fallback password login is offered.

### WF-5 No open signup

Confirmed: "remove login/signup completely" means no public self-registration. A login page remains for invited candidates.

**Failure cases:** direct request to create an account; probing for registered email addresses.

**Acceptance criteria**
- [ ] No page, link or direct request can create a candidate account without a valid invitation.
- [ ] Staff access comes only from SSO plus a role assigned by a Training Manager.
- [ ] Sign-in and password-reset messages do not reveal whether an email address is registered.

### WF-6 Invite-only candidate onboarding

**Steps:** email invitation -> consent form and NDA -> password setup/reset -> login page -> successful login -> profile builder.

| State | Moves to | When |
|---|---|---|
| Invited | Consented | Both consent and NDA accepted |
| Invited | Expired | Link validity passes (proposed: 7 days) |
| Invited | Declined | Candidate declines either document |
| Expired or Declined | Invited | Coordinator resends |
| Consented | Activated | Password set |
| Activated | Profile in progress | First successful login |
| Profile in progress | Ready | Mandatory fields complete and confirmed |
| Ready | Stale | Reconfirmation period passes or a requested update is overdue |
| Stale | Ready | Candidate reconfirms |
| Any | Disabled | Candidate leaves or access is revoked |

**Failure cases:** expired, reused or forwarded link; consent declined; flow abandoned part way; forgotten password; wrong email on the invitation.

**Acceptance criteria**
- [ ] The invitation link works once and expires.
- [ ] Password setup is impossible before both acceptances.
- [ ] Click acceptance of the consent form and NDA is sufficient; no e-signature is required.
- [ ] Each acceptance is stored with document version and timestamp.
- [ ] Declining creates no active account and notifies the coordinator.
- [ ] An abandoned flow can be resumed at the first incomplete step.
- [ ] Forgotten password is self-service; repeated failed logins are throttled.
- [ ] A new consent or NDA version requires acceptance at the next login.

## 9. Additional features

| Feature | Decision | Reason |
|---|---|---|
| Completeness and staleness indicators | MVP, Must (CP-5) | Shows which resumes can be used now |
| Audit log of downloads and changes | MVP, Must (AU-1) | Personal data can be downloaded in bulk |
| Automatic reminders | MVP, Should (CP-6) | Reduces manual chasing |
| Coordinator approval of candidate edits | Later | Adds a queue that could recreate the delay; revisit if quality is poor |
| Skill-based shortlisting with ranking | Later | Needs trustworthy data first |
| Direct training-system or Superset integration | Later | Excel is the agreed source for the MVP |
| AI-written summaries and project bullets | Later | Needs data-handling approval; must be candidate-reviewed |
| Client-facing portal | Rejected | Outside the stated problem and raises exposure |

## 10. Non-functional requirements

- **Privacy:** collect only what the resume and onboarding need. Confirm obligations under India's Digital Personal Data Protection Act and Hexaware policy, including candidate access, correction and deletion.
- **Consent records:** retained with version and timestamp, and retrievable.
- **Retention and deletion:** periods TBD - needs a decision by the data owner.
- **Security:** role-based access, encryption in transit and at rest, expiring links, safe handling of uploaded files, security review before the pilot.
- **Accessibility:** proposed WCAG 2.2 AA for all screens.
- **Volume, performance and availability:** TBD - needs batch sizes, annual intake and peak evaluation load.

## 11. Constraints

- Resume output must follow `Hexaware_One_Page_Resume_Template.docx`.
- Training data enters by Excel upload in the MVP.
- Preferred stack for planning: React, Node.js (TypeScript), PostgreSQL.
- Staff (coordinators and Training Managers) sign in with Microsoft Entra ID when hosted, and with Clerk in local development.
- Candidates sign in with email and password managed by the application.
- Clerk is approved to hold candidate data only in local development mode; hosted environments do not use it.
- Email outside local development is sent through Outlook.
- Consent form and NDA text are provided by Hexaware; click acceptance is sufficient.
- Existing resumes are uploaded by candidates.

## 12. Out of scope for MVP

- Public signup of any kind.
- Live integration with Superset, learning or HR systems: Excel is enough to test the hypothesis.
- Multiple or custom resume templates: one standard format is the goal.
- Native mobile apps: a responsive web application is enough.
- Job matching, interview scheduling and deployment tracking: separate problems.
- Verification of certificates with issuers.

## 13. Delivery milestones

| # | Milestone | User-visible outcome | Status | Plan |
|---|---|---|---|---|
| 1 | Secure access | Coordinators use SSO; invited candidates consent and activate | in-progress | .claude/plans/mavericks-resume-management.plan.md |
| 2 | Standard resume | Candidates import, build, confirm and download in Hexaware format | pending | - |
| 3 | Training auto-update | An Excel upload updates a whole batch | pending | - |
| 4 | Execution readiness | Search, bulk download, update requests and tracking | pending | - |
| 5 | Insight | Skill, certification, project and readiness dashboards | pending | - |
| 6 | Pilot | One batch used in a real evaluation, metrics reviewed | pending | - |

## 14. Traceability to the request

| Source item | Covered by |
|---|---|
| Central, up-to-date repository | RR-1, RR-2, CP-3, CP-5 |
| Auto-populate training, certifications, skills, projects | TD-1 to TD-5, WF-2 |
| Standard Hexaware format | RR-3, RR-5, template rules |
| Periodic candidate review and update | CP-2, CP-3, CP-6 |
| Quick download by execution team | EX-1 to EX-3, RR-4 |
| Execution team (now Coordinator) sends update emails | UR-1, UR-2 |
| Reduce turnaround time | Hypothesis, success metrics, EX-3 |
| Dashboards and analytics | DA-1 to DA-4 |
| Workflow 1: capture data from existing resume | WF-1 |
| Workflow 2: add skills after training | WF-2 |
| Workflow 3: coordinator email, configurable training and skills | WF-3, TD-2 |
| Workflow 4: coordinator SSO | WF-4, AC-2 |
| Workflow 5: remove login/signup | WF-5, AC-1 |
| Workflow 6: invite, consent, NDA, password, login, profile builder | WF-6, AC-4, AC-5, CP-1 |
| Other relevant features | Section 9 |
| Is it worthwhile? | Section 6 |

## 15. Open questions

- [x] "Remove login/signup completely" means no public signup only.
- [x] Candidates upload their existing resumes.
- [x] Hexaware provides the consent form and NDA text.
- [x] Corporate SSO is Microsoft Entra ID; the local deployment uses Clerk.
- [x] Click acceptance is sufficient; no e-signature.
- [x] The execution team and administrators use SSO.
- [x] Hosted candidates sign in with email and password, not through Clerk.
- [x] Outlook sends email outside local development.
- [x] Clerk may hold candidate data only in local development mode.
- [ ] When will the consent and NDA text be available?
- [ ] Which Outlook mailbox sends the application's email, and who approves its app registration?
- [ ] Which email address are candidates invited on, and what happens when they receive a corporate account?
- [ ] Do candidates who become employees move to SSO?
- [ ] Which candidate ID is stable enough to match Excel rows?
- [ ] What are the expected batch sizes, annual intake and concurrent use?
- [ ] Who owns the application, the training catalogue and the data?
- [ ] How are freshers without experience shown in the template?
- [ ] Where may the data be hosted, and how long is it kept?

## 16. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Resume extraction is inaccurate | High | Medium | Mandatory candidate review; manual entry fallback |
| Excel data is wrong or inconsistent | High | High | Fixed template, preview, row errors, reversal |
| Candidates do not engage | Medium | High | Auto-population, targeted reminders, readiness dashboard |
| Personal data exposed through bulk download | Medium | High | Role limits, audit log, security review |
| Content overflows one page | High | Medium | Live limits and item selection |
| Approvals for SSO, email or hosting take long | Medium | High | Raise these before milestone 1 |
| Duplicates an existing internal system | Medium | High | Confirm with Superset and talent-system owners first |

## 17. Handoff

**Status: needs product clarification on the section 15 questions that affect each milestone.** Next step: `/plan .claude/prds/mavericks-resume-management.prd.md`, starting with milestone 1.
