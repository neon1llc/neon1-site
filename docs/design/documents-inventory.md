# Documents inventory

Which neon1 documents use the Field Guide look (`documents.md`) and which still use the earlier one, as of 2026-12-11. Update a row when a document moves.

## Migrated

All 60 Knowledge Center PDFs, and the on-page sheets of the 16 forms and templates that take writing, come from one pipeline (`doc-page.mjs`, `print.css`, `sheet.js`), so they moved together. Pages in total went from 153 to 149.

| Document | Kind | Family | Takes writing | Pages before | Pages after |
|---|---|---|---|---|---|
| Free work for neighbors, schools, and small businesses | Case study | Case |  | 2 | 2 |
| Home technology and account security | Case study | Case |  | 1 | 1 |
| Operations integration and monitoring | Case study | Case |  | 1 | 1 |
| Patient intake portal | Case study | Case |  | 1 | 1 |
| Permission-aware document assistant | Case study | Case |  | 2 | 2 |
| Security awareness sessions | Case study | Case |  | 1 | 1 |
| Two-site server migration | Case study | Case |  | 1 | 1 |
| Where neon1 started | Case study | Case |  | 1 | 1 |
| Open-source tools on my shortlist | Comparison | Read |  | 4 | 4 |
| Where else to get help | Comparison | Read |  | 2 | 2 |
| Capability statement | Engagement | Read |  | 3 | 3 |
| How a project runs | Engagement | Read |  | 1 | 1 |
| How I price my work | Engagement | Read |  | 2 | 2 |
| Services | Engagement | Read |  | 2 | 2 |
| Ways to engage | Engagement | Read |  | 2 | 2 |
| Business associate agreement request, filled in | Filled-out example | Read |  | 3 | 3 |
| Intake, filled in | Filled-out example | Read |  | 2 | 2 |
| Proposal with options, filled in | Filled-out example | Read |  | 6 | 6 |
| Proposal, filled in | Filled-out example | Read |  | 4 | 3 |
| Release and handover record, filled in | Filled-out example | Read |  | 2 | 2 |
| Change request | Form | Form | Yes | 2 | 2 |
| Discovery and outcome record | Form | Form | Yes | 3 | 3 |
| Incident and restore record | Form | Form | Yes | 2 | 2 |
| Intake | Form | Form | Yes | 3 | 3 |
| Metric record | Form | Form | Yes | 2 | 2 |
| Publication permission | Form | Form | Yes | 3 | 3 |
| Release and handover record | Form | Form | Yes | 3 | 3 |
| Service and recovery profile | Form | Form | Yes | 3 | 3 |
| Tool and architecture decision | Form | Form | Yes | 2 | 2 |
| A password manager for your family | Guide | Read |  | 3 | 3 |
| Backups you can trust | Guide | Read |  | 2 | 2 |
| Before you buy a new tool | Guide | Read |  | 2 | 2 |
| Cloud, DevOps, and AI | Guide | Read |  | 2 | 2 |
| Custom software | Guide | Read |  | 2 | 2 |
| Do you need a business associate agreement? | Guide | Read |  | 2 | 2 |
| General tech support | Guide | Read |  | 1 | 1 |
| Getting ready for a first call | Guide | Read |  | 2 | 2 |
| Modernization | Guide | Read |  | 2 | 2 |
| Networks, connected devices, and IoT | Guide | Read |  | 2 | 2 |
| Security awareness | Guide | Read |  | 2 | 1 |
| Security readiness | Guide | Read |  | 2 | 2 |
| Workflow automation | Guide | Read |  | 2 | 2 |
| Accessibility statement | Policy | Quiet |  | 2 | 2 |
| Cookie and browser storage notice | Policy | Quiet |  | 4 | 4 |
| How I work with AI | Policy | Quiet |  | 2 | 2 |
| Privacy and data policy | Policy | Quiet |  | 8 | 8 |
| Security disclosure | Policy | Quiet |  | 2 | 1 |
| Service agreement | Policy | Quiet |  | 6 | 5 |
| Terms of use | Policy | Quiet |  | 3 | 3 |
| Working with neon1 | Questions | Read |  | 2 | 2 |
| AI quality and oversight | Standard | Read |  | 3 | 3 |
| Business associate agreement | Template | Quiet | Yes, initials on every page | 4 | 4 |
| Business associate agreement request | Template | Quiet | Yes | 3 | 3 |
| Care plan | Template | Quiet | Yes, initials on every page | 3 | 3 |
| Decision review | Template | Quiet | Yes | 2 | 2 |
| Partner responsibilities | Template | Quiet | Yes | 2 | 2 |
| Proposal | Template | Quiet | Yes | 5 | 5 |
| Services agreement | Template | Quiet | Yes, initials on every page | 6 | 6 |
| State registration | The practice | Read |  | 2 | 2 |
| Where I learn from | The practice | Read |  | 2 | 2 |

## Not migrated

| Surface | Where | Why not yet |
|---|---|---|
| Knowledge Center reading pages (the web view of guides, policies, case studies, pages) | `src/app/public/shared/doc.css` | A site design change: the web view follows the site's design system, and moving it to the Field Guide is a separate review across every site page |
| 1NEON proposal, invoice, and Word file | neon1-1NEON `Proposal.tsx`, `.pp-*` in `app.css`, `lib/docx.ts` | Next step: needs its own release of 1NEON, and the Word file matches heads by their text |
| Emails | Their own templates, outside this pipeline | Email clients drop most of this layout; they keep the logo and the one green |
| Agreements' key terms cover page | corpus templates | Restates legal terms, so it waits on the lawyer list |
| Signed and filed records | wherever they are kept | Never restyled: a historical record keeps the look it was signed in |
