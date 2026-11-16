# Changes in this copy (EduPrefs / `faculty-preferences-mern`)

## New: Preference workbook (Excel) for manual allocation
Admin only. Buttons: **Preference Forms -> Excel** (per form) and **View Submissions -> Preference Workbook**.
API: `GET /api/preferences/export/workbook?formId=<id>&academicYear=<yyyy-yyyy>`

Sheets
- **Summary** - faculty submitted / pending, subjects nobody chose, demand per subject (count of 1st/2nd/3rd), pending faculty list.
- **Subject-wise** - each subject with the faculty who chose it as 1st / 2nd / 3rd (and 4th+) preference, seniority-ordered, plus current allocation and an empty "Final allocation" column for the HOD.
- **Faculty-wise** - each faculty with their 1st / 2nd / 3rd preference per program + semester (+ PE group); faculty who have not submitted are marked.
- **Raw Data** - one row per faculty / subject / rank for filtering or pivot tables.
Non-teaching staff (operators, programmers, office staff) are left out of the pending list.

## New: Bulk subject import (Subjects page -> "Import from PDF / Excel")
Upload a CBIT "Scheme of Instruction" PDF (text PDFs only, not scanned images) or an Excel/CSV file
(template available in the dialog). The file is read in the browser, you review/edit a preview, then import.
- Reads code, title (including wrapped titles), credits, semester, and the Professional Elective lists (PE-1, PE-3, ...).
- Labs are merged into their theory course ("X & Lab", credits added, lab code kept in the description) - switchable.
- Not selected by default: courses of other departments (Maths, Management, EEM, EGC...), non-credit courses, certification courses,
  subjects whose code already exists, and subjects with the same name in the same semester.
- Existing subjects are never overwritten. API: `POST /api/subjects/bulk` (admin).
- Tested on the R-22A Scheme IV & VI PDF (`client/tests/fixtures`). Other layouts may need small parser tweaks; the Excel template always works.

## Fixes
- Auto-allocation rewritten (`server/services/autoAllocation.js`): global rank order, seniority tie-break, keeps manual allocations, `dryRun` / `overwrite`.
- Academic year is July-June (even semester no longer lands in the next year).
- Allocation index allows several teachers per subject. **Run once on the live DB:** `cd server && npm run fix:allocation-index`.
- Public registration disabled (`ALLOW_PUBLIC_REGISTRATION=true` to enable); hardcoded admin email removed; `npm run create:admin`.
- `CORS_ORIGIN` is honoured. `client/vercel.json` fixes the 404 on page refresh.
- Committed `.env` files removed. **Rotate the MongoDB Atlas password and JWT secret** that were in the original repo.

## Tests
`cd server && npm install && npm test`  and  `cd client && npm install && npm test`
