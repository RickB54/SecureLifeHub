// STANDING RULE FOR FUTURE WORK:
// Every new feature (or changed feature) MUST have a Help entry in this file and accessible tooltips/popovers in the UI.

export interface HealthHelpStep {
  heading: string
  body: string
}

export interface HealthHelpSection {
  id: string
  title: string
  subtitle: string
  badgeColor: string
  keywords: string[]
  steps: HealthHelpStep[]
}

export const HEALTH_HUB_GUIDE_INTRO =
  "Plain-language guide to every screen, button, and workflow in the Health Hub. Search below or tap any section to expand."

export const HEALTH_HUB_HELP_SECTIONS: HealthHelpSection[] = [
  {
    id: "voice-dictation",
    title: "Voice Input (Dictation & Medication Name Matching)",
    subtitle: "Speak into any eligible Health Hub field, use punctuation commands, and match hard drug names with NLM RxNorm.",
    badgeColor: "cyan",
    keywords: [
      "voice",
      "microphone",
      "dictation",
      "speak",
      "speech",
      "medication name",
      "spelling",
      "spell it out",
      "rxnorm",
      "did you mean",
    ],
    steps: [
      {
        heading: "How to Use Voice Input",
        body: "Tap the microphone icon inside any eligible text field, search box, or textarea in the Health Hub (Overview, Visit Hub, Health Issues, Condition Explorer, Meds, Vitals, Lab Results, Appointments, Notes, Letters, Referrals, Questions, Visit Summary, Dr. AI, My Doctors, Check-in). Speak naturally — live interim text appears while you talk, and final text inserts at your cursor without overwriting existing text. Tap again to stop. Only one field listens at a time, and dictation stops automatically on blur, tab switch, or modal close.",
      },
      {
        heading: "Voice Commands & Number Normalization",
        body: "Say 'period', 'comma', 'question mark', 'new line', or 'new paragraph' for punctuation and spacing. Sentence starts auto-capitalize. In Vitals, Medication dosage, and Lab Results fields, spoken numbers and units normalize automatically (e.g. 'one twenty over eighty' → '120/80', 'five hundred milligrams' → '500 mg'). No AI ever rewrites your medical words.",
      },
      {
        heading: "Medication Name Help ('Did you mean…?' & Spell It Out)",
        body: "After dictating or typing a medication name in Meds or Treatments Tried, Secure Life Hub queries the free NLM RxNorm / RxNav API (sending only the drug term, never patient info, cached 30 days) and shows ranked Generic, Brand, and Strength/Form suggestions. Tap the right match — it never silently replaces what you said. If the match is poor, tap 'Say it again' or 'Spell it out' and speak letters one by one (e.g. 'A T O R V A S T A T I N') to assemble the word. Always check the name and dose against your pill bottle or pharmacy label.",
      },
      {
        heading: "Browser Support, Privacy & Turning It Off",
        body: "Works in Chrome, Edge, and Safari via the browser's Web Speech API (disabled with a tooltip in unsupported browsers like Firefox). Secure Life Hub never records, stores, or uploads audio — in Chrome/Edge, audio may be processed by Google/Microsoft. Sensitive fields (PINs, passwords, emails, phones, URLs, member IDs, file uploads) never get a mic. Turn Voice Input on/off or pick your recognition language anytime in Settings → Appearance.",
      },
    ],
  },
  {
    id: "condition-explorer",
    title: "Condition Explorer (Conditions)",
    subtitle: "Look up conditions via MedlinePlus & Monarch/HPO, match symptoms, compare, and manage your watchlist.",
    badgeColor: "indigo",
    keywords: [
      "conditions",
      "condition explorer",
      "symptoms",
      "lookup",
      "matcher",
      "possible conditions",
      "basket",
      "medlineplus",
      "monarch",
      "hpo",
      "symptom matcher",
      "compare",
      "watchlist",
    ],
    steps: [
      {
        heading: "Find a disease's symptoms (Lookup)",
        body: "1) Open Health Hub → Conditions and select 'Find symptoms of a disease'. 2) Type any disease or condition in the search bar (autocomplete queries Monarch Initiative) or tap any editable Popular chip, then click Look up. 3) Read the MedlinePlus plain-language summary, check the source and retrieval date banner at the top (cached 30 days locally; zero AI-generated medical claims), and browse the Monarch/HPO symptom list grouped by frequency tier or body system. 4) Tick the checkbox next to any symptom you actually experience to add it to My Symptoms Basket — symptoms are never marked present without your tick.",
      },
      {
        heading: "Find possible diseases from my symptoms (Symptom Matcher)",
        body: "1) Build My Symptoms Basket by ticking symptoms on any condition page, clicking 'Load issue's symptoms', picking from the 270+ Symptom library, or typing any symptom term (resolved automatically to an NLM HPO ID). 2) Switch to 'Find diseases from my symptoms' and click 'Find overlapping conditions'. 3) Review the ranked list showing 'matches N of your M symptoms' (expand any row to see matched symptoms vs. other listed features with frequency tiers). 4) Use the 'Matches ≥ N' filter and Sort menu (Best overlap or A–Z) to narrow results. Remember: results are for information only, not a diagnosis — research databases emphasize rare diseases, so always discuss with your doctor.",
      },
      {
        heading: "Lookup, Popular Chips & Collapsible Sections",
        body: "Every section (My Symptoms Basket, Linked issues, MedlinePlus summary, Listed symptoms, Symptom Matcher, Compare, Watchlist) has its own collapse chevron plus an Expand all / Collapse all header button remembered on this device. Edit Popular chips to keep your most-referenced conditions one tap away.",
      },
      {
        heading: "Symptoms Sort/Filter, Compare & Watchlist",
        body: "Sort listed symptoms by Frequency tier, Body system, A–Z, or Checked first, search within them, toggle 'Show only checked', or expand/collapse groups. Use Compare to view 2–4 conditions side by side with reorderable columns and 'You have N of M listed' counts, and manage your Watchlist (sort by status/name/date + status filter) linked both ways with Health Issues.",
      },
      {
        heading: "Product Types, Non-Pill Drawings & Oral-Only Pill Box",
        body: "Use Product type (Tablet, Capsule, Cream, Ointment, Gel, Lotion, Foam, Drops, Spray, Inhaler, Patch, Pen injector, Syringe, Powder, Suppository, etc.) along with Route, Where applied chips (for skin and eye products), How much per use, Count in units (pills, mL, grams, oz, sprays, pumps, drops, applications, tubes or jars), and optional Expiry / Discard after opening dates. Choose two-tone Body, Lid/Cap, and Label colors on the grouped Product Drawing picker. Non-oral items (creams, sprays, drops, inhalers, patches, injections) are automatically skipped by Pill Box auto-fill and listed under 'Not placed: not an oral product' so only oral items fill your pill box.",
      },
    ],
  },
  {
    id: "health-issues",
    title: "Health Issues (Case Tracker)",
    subtitle: "One organized case file per medical issue with 14 collapsible sections and Case Summary PDF.",
    badgeColor: "rose",
    keywords: ["health issues", "case tracker", "symptoms", "symptom diary", "treatments", "family history", "case summary pdf", "medical history"],
    steps: [
      {
        heading: "Issue List, Templates & Medical History Hand-off",
        body: "Create an issue from 7 starter templates or blank. Filter by status, search, sort (Status, Newest, Oldest, A–Z, Most severe), and use the header Expand all / Collapse all button. When an issue is marked Diagnosed or Resolved, use 'Add to Medical History' to copy and link it without duplicates.",
      },
      {
        heading: "14-Section Case Detail & Case Summary PDF",
        body: "Every case opens with 14 collapsible sections (Summary, Symptoms with 270+ library + NLM HPO search, Visit log with '+ Log past visit', Timeline, Symptom diary with severity/flare chart, Treatments tried, Tests & flagged real Lab Results, Specialists & referrals, Conditions under consideration, Family history, Letters & notes, Questions with Suggested Question chips, blurred Private Photos, Documents), plus 'Find related items', Calendar follow-up sync, and Letter-size Case Summary PDF.",
      },
    ],
  },
  {
    id: "lab-results",
    title: "Lab Results",
    subtitle: "Per-report accordions, Reports Index, allowlist data quality, Trends, and Print/PDF.",
    badgeColor: "cyan",
    keywords: ["lab results", "labs", "reports index", "trends", "allowlist", "needs review", "pdf"],
    steps: [
      {
        heading: "Sticky Toolbar, Reports Index & Per-Report Accordions",
        body: "Search by test name, lab, or doctor; sort (Newest, Oldest, Lab A–Z, Doctor A–Z, Most flagged); filter (Flagged only, Lab, Year); toggle 'Hide non-tests' (default ON); Expand/Collapse all; or Print/PDF checked reports (patient details OFF by default). Each report accordion contains its own Summary, Big Picture, Needs Attention, Panels, and Report details.",
      },
      {
        heading: "Allowlist Data Quality & Lab Trends",
        body: "A 600+ analyte allowlist keeps real lab tests in counts, panels, and Trends while moving header/address/ID lines into Report details (and uncertain rows into collapsed 'Needs review') with 'Treat as test / Treat as info' remembered by name. Lab Trends at the bottom lists only real tests using each report's collected date.",
      },
      {
        heading: "Smart Paste Import, Auto-Save & Vitals",
        body: "Paste text from Quest, LabCorp, or MyChart without any AI key: headers (Lab, Collected/Received/Reported date, Physician, Fasting) are auto-detected, Height/Weight/Waist/BP/BMI lines are sent directly to Vitals (never lab rows), missing A1c is calculated from eAG when present, missing ranges show sourced Typical ranges (never marked Normal without a lab range), and clean reports auto-save with an Undo toast while uncertain rows open at the top of Review. Optional AI fallback is OFF by default and strips patient identifiers.",
      },
    ],
  },
  {
    id: "snapshot",
    title: "Snapshot, Profile & Visit Mode",
    subtitle: "Customizable medical snapshot cards, Active health issues, Family history, Recent visits, and Visit Mode.",
    badgeColor: "teal",
    keywords: ["snapshot", "profile", "visit mode", "active health issues", "family history", "recent visits", "conditions being considered"],
    steps: [
      {
        heading: "Collapsible Built-In & Custom Sections",
        body: "All Snapshot sections (Active health issues, Family history, Conditions being considered, Recent visits, Allergies, Conditions, Insurance, Emergency contact, Meds, Doctors, Facilities, Upcoming appointments, Latest vitals, Lab results, Open letters/referrals/questions) are collapsible with Expand/Collapse all, drag-and-drop reorder, show/hide, and per-section 'Show in Visit Mode' toggles.",
      },
      {
        heading: "Read-Only Visit Mode",
        body: "Tap Visit Mode in the Doctor Visit Hub (or 'Visit Mode' on any appointment card) for a clean doctor summary. Use 'Choose meds for this visit' to pick active/OTC/custom items, edit how you take them now, and open Show Doctor (full-screen phone view, one-page Print/PDF, or Copy). Use the Scope switch (This visit / This doctor / Everything) and Sections customizer to show, hide, and reorder all 13 unified visit sections in both Visit Mode and Classic Visit Hub.",
      },
    ],
  },
  {
    id: "health-insurance-portals-diary",
    title: "Medical History, Insurance, Diary, Energy & Mood, Portals & Check-in",
    subtitle: "Supporting Health Hub modules for medical history, coverage, daily tracking, and patient portals.",
    badgeColor: "slate",
    keywords: ["medical history", "insurance", "health diary", "energy", "mood", "portals", "check-in", "timeline"],
    steps: [
      {
        heading: "Medical History, Timeline & Check-in",
        body: "Medical History stores conditions, surgeries, and handed-off Health Issues. Timeline merges appointments (upcoming and past), labs, and records chronologically. Check-in lets you log quick daily wellness snapshots.",
      },
      {
        heading: "Health Insurance, Health Diary, Energy & Mood, Health Portals & GDFT",
        body: "Store insurance plan/member details in Health Insurance, free-form entries in Health Diary, daily mood/energy logs in Energy & Mood, portal links in Health Portals, and workouts/metrics in Gym Day Fit Tracker (GDFT).",
      },
    ],
  },
  {
    id: "overview-tabs",
    title: "1. Health Hub Overview & Tabs",
    subtitle: "How the Health Hub is organized and what each tab does",
    badgeColor: "blue",
    keywords: [
      "overview",
      "tabs",
      "navigation",
      "medical history",
      "meds",
      "dr ai",
      "vitals",
      "doctors",
      "appointments",
      "timeline",
      "check-in",
      "navigation",
      "menu",
      "slide-out",
      "exit",
      "leave",
      "return",
      "startup",
      "settings",
      "categories",
      "search pages",
      "letters",
      "referrals",
      "notes",
      "questions",
      "visit summary",
      "medical snapshot",
    ],
    steps: [
      {
        heading: "Standalone Health App, Back & Exit Buttons",
        body: "Health Hub runs as its own standalone app inside Secure Life Hub (just like GDFT and App Dev Journal), hiding the global SLH header and sidebar so every control belongs to your health. Tap Back on the far left of the top bar to return to the previous page (or Health Hub Overview / SLH Dashboard if opened directly), and tap the red Exit button on the right after Settings (or Exit Health in the menu footer) to leave Health Hub and return to Secure Life Hub. Letters, Referrals, Health Notes, Questions, Visit Summary, and Medical Snapshot each open as their own standalone Health page backed by the exact same records as Doctor Visit Hub (with a 'Use in a visit' link when you want to bring them into an appointment), while the Doctor Visit Hub stays separate via the green DOCTOR VISIT HUB button.",
      },
      {
        heading: "Leaving Doctor Visit Hub & No Auto-Open Panels",
        body: "When you leave the Doctor Visit Hub (Visit Mode or Classic), you return to the exact Health page you came from by default, and modals/panels like Master Correspondence Log never reopen by themselves on return or refresh. Customize 'When I leave the Doctor Visit Hub, go to:' (Page I came from, Health Overview, Last Health page I used, Appointments, or SLH dashboard) and 'Reopen the last panel or window when I return' (default Off) in Health Hub Settings > Startup or Doctor Visit Hub.",
      },
      {
        heading: "Health Slide-Out Menu, Edge Handle & Desktop Tabs",
        body: "Open the Health slide-out menu from any Health page, Visit Mode, Classic Visit Hub, or Health Calendar by tapping the menu button (hamburger + current page name), swiping right from the left edge, or tapping the slim blue edge handle on the left. Sections expand/collapse individually with an Expand all / Collapse all toggle and live search. On desktop, the 2-row category tab bar stays underneath (or switch to Slide-out only in Health Hub Settings). On phones, choose Slide-out menu (default) or Compact chip bar.",
      },
      {
        heading: "Hiding & Restoring Pages + Doctor Visit Hub Button",
        body: "Use the Health Hub Settings gear in the header (the only settings icon inside Health) to reorder or hide pages, move pages between categories, or create custom categories. Hidden pages are never deleted — open them anytime via Search pages or the Hidden pages list in the menu footer and Settings. The green Doctor Visit Hub button in the top-right is the dedicated entry point to Visit Mode and Classic Visit Hub.",
      },
      {
        heading: "Core Health Tabs",
        body: "Overview shows summary cards; Medical History stores lab/clinic records; Meds tracks prescriptions, categories, pill counts, and PDF exports; Dr. AI answers health questions; Vitals charts blood pressure, weight, and glucose; My Doctors manages doctors, facilities, and correspondence; Appointments manages upcoming and past visits; Timeline shows a monthly calendar; Check-in logs daily mood and symptoms.",
      },
    ],
  },
  {
    id: "doctor-visit-hub",
    title: "2. Doctor Visit Hub",
    subtitle: "Preparing for appointments, tracking items given to your doctor, and Visit Mode",
    badgeColor: "emerald",
    keywords: [
      "doctor visit hub",
      "section chips",
      "expand all",
      "collapse all",
      "edit pencil",
      "search",
      "sort",
      "filter",
      "given to doctor",
      "visit mode",
      "copy as text",
      "shortcut links",
    ],
    steps: [
      {
        heading: "Section Chips & All Button",
        body: "Tap the sticky chips under the header (Next Appt, Snapshot, Questions, Notes, Letters, Referrals, Visit Summary, Appointments) to show one or several sections at once. Tap All to display every section in order, or tap All again to collapse back to Next Appt.",
      },
      {
        heading: "Expand / Collapse All & Collapsed Cards",
        body: "Use the double-chevron icon in the top-right header to expand or collapse all sections and item cards at once. When a card is collapsed to a single line, tap the card to read it or tap the small edit pencil icon to edit immediately without expanding first.",
      },
      {
        heading: "Search, Sort & Filter Toolbars",
        body: "Each list section has its own search box, Doctor filter dropdown, Given status filter (All, Not given, Given), and Sort menu (Newest, Oldest, Doctor A–Z, Title A–Z).",
      },
      {
        heading: '"Given to Doctor" Tracking',
        body: "Expand any Note, Letter, Referral, or Visit Summary and check Given to doctor. Choose how you shared it (At visit or Via portal) and the date. Collapsed cards turn green with a Given badge so you never hand the same item twice.",
      },
      {
        heading: "Customizable Snapshot & Profile",
        body: "Every Snapshot section (Allergies, Conditions, Insurance, Emergency contact, Meds, Doctors, Facilities, Appointments, Vitals, Lab results, Letters, Referrals, Questions) is a collapsible card expanded by default with device-local open/closed memory and an Expand/Collapse all toggle. Edit profile items inline (multiple entries per section), jump to edit/add data rows, click + Add section for ready-made medical presets or custom sections (free text, checklist, label/value, dated list), or open Customize to drag-and-drop reorder, show/hide, sort (My order, A–Z, Content first), and toggle Visit Mode & PDF visibility. Layout and custom sections sync via health_profile.",
      },
      {
        heading: "Visit Mode & Copy as Text",
        body: "Tap the green Visit Mode button in the top-right to switch into a high-contrast, large-print read-only screen built to hand to your doctor or print. Use Print / PDF to print cleanly on white paper, or Copy as text to copy the summary into a patient portal message.",
      },
      {
        heading: "Section Shortcut Links",
        body: "Links like Go to full tab (Appointments), Go to Meds, My Doctors, and Medical History jump straight from Visit Hub to the full management tab when you need deeper edits.",
      },
    ],
  },
  {
    id: "notes-letters-referrals-questions-summary",
    title: "3. Notes, Letters, Referrals, Questions & Visit Summary",
    subtitle: "What belongs in each Doctor Visit Hub section and how attachments work",
    badgeColor: "teal",
    keywords: [
      "notes",
      "letters",
      "attachments",
      "pictures",
      "downsized",
      "compressed",
      "referrals",
      "questions",
      "visit summary",
    ],
    steps: [
      {
        heading: "Questions for Doctor",
        body: "Jot down questions before your appointment and link them to a specific doctor or facility. Tap the circle icon to check a question off once answered, and record the doctor's answer in Answer Notes.",
      },
      {
        heading: "Health Notes",
        body: "Keep clinical observations, symptom timelines, and pre-visit notes separate from general vault notes. Link each note to a doctor, facility, and date type (such as Appointment date or Symptom start).",
      },
      {
        heading: "Doctor Letters & Automatic Picture Downsizing",
        body: "Track clearance letters, records requests, and medical correspondence (Needed, Requested, Received, Sent). When you attach a photo of a paper letter, the app automatically downsizes and compresses the image before uploading so pages load fast and storage/egress stay minimal.",
      },
      {
        heading: "Referrals & Specialists",
        body: "Track specialist referrals from Needed -> Requested -> Scheduled -> Seen, including the referring doctor, target specialist, facility, phone number, and reason.",
      },
      {
        heading: "Dropdown Options, Custom Entries & Optional Dates",
        body: "Every Health Hub dropdown (Date Type, Specialty, Location/Facility, Pharmacy, Reason, Form, Frequency, Category, Letter Direction/Status, Referral Status, Vitals Context/Mood, Insurance Plan/Relationship, Portal Type) always lists built-in defaults, your previously used values, and a final '+ Custom...' option. Custom options are remembered locally and show a small 'x' button to remove them from the dropdown without changing existing records. New Notes, Letters, Referrals, and Visit Summaries default Date Type to 'Date written' and allow leaving Date blank ('No date', sorted last).",
      },
      {
        heading: "Condition Explorer (MedlinePlus & Monarch / HPO)",
        body: "Open the Conditions tab (Condition Explorer) to look up any disease or condition using MedlinePlus (NLM/NIH) plain-language summaries and Monarch Initiative / Human Phenotype Ontology (HPO) symptom lists — with zero AI-generated medical claims and 30-day local caching. Tick symptoms on any condition page to build your My Symptoms Basket and copy ticked symptoms to a Health Issue. Use Symptom Matcher to find conditions whose listed features overlap your symptoms (educational only, not a diagnosis), Compare 2–4 conditions side by side, and manage your Watchlist linked both ways with Health Issues.",
      },
      {
        heading: "Health Issues (Case Tracker & Case Summary PDF)",
        body: "Open Health Issues from the Health Hub tab, Doctor Visit Hub, or Health & Fitness sidebar to keep one organized case file per medical condition or symptom work-up. Pick a starter template (Recurring skin condition, Autoimmune, Neurological, etc.) or start blank. Each case includes 14 collapsible sections: Doctor-ready Summary (with Follow-up Calendar sync & Medical History hand-off when Diagnosed/Resolved), Symptoms (250+ plain-language library + live NLM HPO search cached 30 days + Custom), Visit log, Timeline, Symptom diary with severity/flare chart, Treatments tried, Tests & flagged real Lab Results, Specialists & referrals, Conditions under consideration (with Visit Mode toggle), Family history (feeds Snapshot), Letters & notes, Questions with Suggested Question chips, Private Photos (compressed & blurred until tapped), and Documents. Use 'Find related items' to link existing records in one click, and 'Case Summary PDF' to print a clean 1–3 page Letter-size summary for your specialist.",
      },
      {
        heading: "Lab Results (Upload, Batch Queue, Plain-Language Explanations & Trends)",
        body: "Open Lab Results (between Vitals and My Doctors) to upload PNG/JPG/PDF lab reports from LabCorp, Quest, or any hospital, paste copied text, or add results manually. Use the sticky toolbar to search (test name, lab, doctor), sort (Newest, Oldest, Lab A–Z, Doctor A–Z, Most flagged), filter (Flagged only, Lab, Year), Expand/Collapse all, or Print/PDF checked reports (patient details excluded by default). Click any row in the collapsible Reports Index to jump to that report's accordion, which contains its own Plain-language summary, Big Picture, Needs Attention list, collapsible Panels (with What this means, Lab note, and clickable test-name Trend modal), and Report details (non-test lines like DOB/NPI/Rte are automatically excluded from counts and trends with a non-destructive Treat as test / Treat as info toggle). Lab Trends (all reports) sits collapsed at the bottom.",
      },
      {
        heading: "Visit Summary",
        body: "Paste or type after-visit instructions, medication changes, or portal encounter recaps in the Visit Summary clinical box. You can copy any summary as plain text in one tap.",
      },
    ],
  },
  {
    id: "doctors-and-facilities",
    title: "4. My Doctors & Medical Facilities",
    subtitle: "Linking providers and hospitals/clinics, auto-fill dropdowns, and one-tap facility import",
    badgeColor: "rose",
    keywords: [
      "my doctors",
      "facilities",
      "hospitals",
      "clinics",
      "pharmacies",
      "linking",
      "create facilities from existing doctors",
      "portal",
    ],
    steps: [
      {
        heading: "Doctors & Facilities Sub-Tabs",
        body: "Open My Doctors in the Health Hub to switch between Doctors (providers and specialists) and Facilities (hospitals, clinics, labs, imaging centers, and pharmacies).",
      },
      {
        heading: "Linking Doctors and Facilities",
        body: "When adding or editing a doctor, select zero, one, or multiple Linked Facilities. You can also link doctors from inside a Facility form. Tapping a facility badge on a doctor card jumps straight to that facility.",
      },
      {
        heading: "Smart Doctor & Facility Dropdowns",
        body: "Across Medications, Appointments, and Visit Hub, selecting a doctor who is linked to a single facility automatically fills in the Facility field for you (while still letting you change or clear it).",
      },
      {
        heading: '"Create Facilities from Existing Doctors"',
        body: "In the Facilities sub-tab, tap Create facilities from existing doctors to automatically build facility records from facility names already typed on your doctors and link them together without duplicates.",
      },
    ],
  },
  {
    id: "appointments",
    title: "5. Appointments & Google Calendar",
    subtitle: "Scheduling medical visits, relative countdown badges, and optional Google Calendar view",
    badgeColor: "indigo",
    keywords: [
      "appointments",
      "visits",
      "schedule",
      "google calendar",
      "upcoming",
      "past",
      "notes",
    ],
    steps: [
      {
        heading: "Scheduling & Editing Appointments",
        body: "Tap Schedule Appointment to enter the visit title/reason, date and time, doctor, facility, specialty, location, and arrival instructions. Cards show relative badges like Today, Tomorrow, or in 10 days.",
      },
      {
        heading: "Filtering, Sorting & Past Visits",
        body: "Use the search box, the All / Upcoming / Past toggle, and the Sort menu (Soonest first, Latest first, Doctor A–Z). Past visits stay neatly tucked inside a collapsible Past appointments section below your upcoming cards.",
      },
      {
        heading: "Expanding Appointment Notes",
        body: "Long arrival instructions (such as fasting or check-in steps) stay truncated to one clean line on the card — tap the small (i) icon next to the note to expand the full text.",
      },
      {
        heading: "Optional Google Calendar Connection",
        body: "Use the compact Connect Google Calendar bar if you want to view upcoming Google Calendar events alongside your Health Hub appointments. Disconnecting revokes access at any time.",
      },
    ],
  },
  {
    id: "vitals-bp-reference",
    title: "6. Vitals, My Profile & Reference Ranges",
    subtitle: "Vital sign trends, shared My Profile, Blood Pressure Reference, and reference panels for every vital",
    badgeColor: "rose",
    keywords: [
      "vitals",
      "blood pressure",
      "bp",
      "reference",
      "chart",
      "systolic",
      "diastolic",
      "hypertension",
      "normal",
      "elevated",
      "stage 1",
      "stage 2",
      "severe",
      "age",
      "sex",
      "aha",
      "nhanes",
      "90/60",
      "my profile",
      "height",
      "weight",
      "bmi",
      "temperature",
      "fever",
      "blood oxygen",
      "spo2",
      "heart rate",
      "exercise zones",
      "glucose",
      "fasting",
      "a1c",
      "sleep",
      "sleep score",
      "water",
      "calories",
      "steps",
      "activity",
      "units",
      "sparkline",
      "expand all",
      "collapse all",
      "arrange",
      "reorder",
      "hide",
      "show",
      "entries first",
      "vital signs report",
      "pdf",
      "print",
    ],
    steps: [
      {
        heading: "Collapsed Vital Cards, Sparklines & Expand / Collapse All",
        body: "Every vital card starts collapsed as a compact summary showing its icon, name, latest value with unit and date, colored verdict chip, and a 14-entry sparkline (or 'No entries' when empty). Tap any card header or its chevron to expand the full trend chart, notes, and Reference panel. Use the double-chevron icon button next to Log Vital to Expand all or Collapse all visible vitals at once (remembered on this device).",
      },
      {
        heading: "Arrange Vitals (Custom Order, Show/Hide & Entries First)",
        body: "Tap Arrange in the Vitals header to reorder vitals with the up/down arrows or drag handles, uncheck vitals to hide them from the page, or turn on 'Show vitals with entries first' (entries on top, empty ones below, keeping your custom order inside each group). Tap Reset to default at any time. The Vitals page, PDF checklist, and Expand/Collapse all follow your arranged order.",
      },
      {
        heading: "Save or Print Vital Signs Report (PDF)",
        body: "Tap PDF in the Vitals header to generate a Letter-size Vital Signs Report directly in your browser with zero server calls. By default, vitals with entries are selected. Choose whether to include line charts, reference bands, and history tables (Last 30 days, Last 90 days, or All), optionally enter a Patient name (remembered on this device), and click Download PDF or Print.",
      },
      {
        heading: "Opening the Blood Pressure Reference Chart",
        body: "On the Vitals tab, find the Blood Pressure card and tap the Blood Pressure Reference bar (or the small chart icon next to BLOOD PRESSURE). It stays collapsed by default so your Vitals dashboard stays compact, and uses zero network or database queries.",
      },
      {
        heading: "Age & Sex Controls (Saved Only on This Device)",
        body: "Enter your Age (18 and older for adult data) and choose Male or Female. Your selection is saved only in localStorage on this browser/device. For ages under 18, no adult numbers are shown because pediatric blood pressure depends on age, sex, and height percentiles.",
      },
      {
        heading: "Part A: Goal Categories (2025 AHA/ACC Adult Guideline)",
        body: "Goal categories are the same for all adults regardless of age or sex: Normal (<120 AND <80), Elevated (120–129 AND <80), Stage 1 hypertension (130–139 OR 80–89), Stage 2 hypertension (140+ OR 90+), and Severe (>180 and/or >120). Your most recent logged blood pressure reading is automatically marked using the higher category when systolic and diastolic fall in different tiers. Readings below about 90/60 may be low — tell your doctor if you feel dizzy or faint.",
      },
      {
        heading: "Part B: Typical Survey Readings vs Clinical Target",
        body: "Part B shows typical middle range (25th–75th percentile), average (mean and median), and usual full range (5th–95th percentile) measured in US adults without high blood pressure (CDC/NCHS Report No. 35, NHANES 2001–2008). These typical readings describe what adults in that age/sex group measured — they are NOT a target. The clinical goal for all adults remains the Normal category, and reference charts are never a medical diagnosis.",
      },
      {
        heading: "My Profile (Shared Age, Sex & Height)",
        body: "The small My Profile bar at the top of Vitals holds your age, sex and height (ft/in or cm). Every reference panel, including Blood Pressure, uses these same values. They are saved only in this browser's local storage and never sent anywhere. If a panel needs a value you have not entered, it shows a small inline prompt where you can fill it in.",
      },
      {
        heading: "Reference Panels on Every Vital Card",
        body: "Each vital card (Weight, Temperature, Blood Oxygen, Heart Rate, Glucose, Sleep Duration, Sleep Score, Water Intake, Calorie Intake, Steps, Activity) has a collapsed Reference bar and a small chart icon. Open it to see color-coded bands (green = in range, yellow = borderline, orange = needs attention, red = get care), a marker for your latest logged value, a one-line verdict, notes and the source. The verdict also appears as a small colored chip on the card. With no entries, only the reference is shown. Everything uses vitals already on screen; nothing is downloaded.",
      },
      {
        heading: "Units Are Converted Before Comparing",
        body: "Readings are converted before comparing (lb/kg, °F/°C, mmol/L to mg/dL, and oz/mL/L/cups) and shown in the unit you logged.",
      },
      {
        heading: "Weight (BMI), Temperature, Blood Oxygen & Heart Rate",
        body: "Weight uses BMI from your latest weight and profile height (CDC bands for adults 20+), plus your healthy weight range (BMI 18.5 to 24.9) and how far you are from it; under 20 it only shows a pediatric note. Temperature uses oral bands in °F and °C. Blood Oxygen uses SpO2 bands (95 to 100% normal). Heart Rate picks the normal resting range for your age, and adults see exercise zones based on about 220 minus age.",
      },
      {
        heading: "Glucose Context & A1C Table",
        body: "Glucose is compared by context: Fasting, 2 hours after eating, or Random. Choose the context in the Log Vital form's State/Context menu (Glucose group). For older entries with no context, pick one inside the Glucose Reference panel (saved on this device only). Under 70 is always flagged as low. An A1C reference table is shown for lab results.",
      },
      {
        heading: "Sleep, Water, Calories, Steps & Activity",
        body: "Sleep Duration compares your latest night and 7-night average to the recommended hours for your age. Sleep Score labels are approximate and device-specific, compared with your own 7-day average. Water compares your latest day's beverages to the adequate intake for your sex. Calories compare your latest day's total to the Dietary Guidelines range for your age, sex and chosen Activity level. Steps uses informal tiers plus your 7-day average. Activity totals this week (Monday to Sunday) against the 150 to 300 minute weekly goal.",
      },
    ],
  },
  {
    id: "medications",
    title: "7. Medications (Meds), Pill Counts, Categories & Quick Import",
    subtitle: "Complete guide to tracking prescriptions, pill estimates, categories, and importing",
    badgeColor: "purple",
    keywords: [
      "medications",
      "meds",
      "track pill count",
      "pills per dose",
      "count starts",
      "refill",
      "skip",
      "take",
      "reset",
      "info",
      "detail",
      "med info",
      "categories",
      "category",
      "filter",
      "surgery",
      "print",
      "interaction",
      "specific drugs",
      "custom check",
      "pick drugs",
      "timeline",
      "red flag",
      "preview",
      "import",
      "contradiction",
      "calendar",
      "history",
      "usage",
      "adherence",
      "fix dose time",
      "missed dose",
      "not logged",
      "count method",
      "logged doses only",
      "ignore",
      "date range",
      "manage categories",
      "rx quick import",
      "preset",
      "pill library",
      "ai assistant",
      "dailymed",
      "popular questions",
      "drug interactions",
      "question history",
    ],
    steps: [
      {
        heading: "Adding, Duplicating Medications, Duplicate Check & Pill Library",
        body: "Tap + Add Med to save a medication's name, strength/dosage, form (tablet, capsule, inhaler, etc.), category, schedule, prescriber, facility, pharmacy details, Rx number, dates, and pill shape/color. To add another prescription or strength of an existing drug without changing the original, tap the blue Duplicate (copy) button on any medication card or inside its Info (i) detail view — this opens Add Med prefilled with that medication's details (with Rx number, end date, and reminders cleared so you can customize any setting freely). Each copy keeps its own adherence log, pill count, and reminders, and when two or more active (non-archived, non-ended) entries share the same drug name, a dismissible warning reminds you not to take both; interaction checks and the AI Assistant still treat the drug once. If you tap + Add Med normally for an already-listed drug, an 'Already in your list' banner lets you choose Open existing or Add anyway. You can also use Pill Library to preview pill shapes/colors and quick-add a drug.",
      },
      {
        heading: "Track Pill Count & Count Method (Schedule vs Logged Doses Only)",
        body: "Turn on Track pill count in Add/Edit Med for automatic remaining-pill and run-out estimates. Enter Pills per dose, Current Quantity, Low-Stock Alert, and choose a Count Method (also shown as a badge on each card): 'Schedule (assume taken unless skipped)' (default) deducts scheduled doses automatically and restores a dose if you log Skipped; 'Logged doses only (best if I log every dose)' deducts pills only when you explicitly log Taken. Choose Count starts (Now, After today's dose, or Tomorrow) to set your count baseline date without double-counting today.",
      },
      {
        heading: "Fix a dose time or log a missed dose",
        body: "Every medication card (including As needed medications) shows a Dose times panel with the exact date and time of logged Taken and Skipped doses — use + Log time, the Pencil icon to change a date/time or add an optional Reason (SmartSelect with custom values) and free-text Note, or the Trash icon to remove an entry directly on the card. You can also edit dose times and notes in the Usage Calendar (green calendar icon), Timeline Day Inspector, or Info (i) detail sheet — editing a dose time never double-counts pills unless you move it across your count-baseline date. For scheduled meds, use the amber 'N doses not logged' banner to mark Taken, Skipped, or Ignore in one tap, and view the Timeline's All Drugs Taken Calendar across Day, Week, Month, or custom Date Range views.",
      },
      {
        heading: "Recording a Refill or Correcting the Count",
        body: "When you pick up a new bottle, tap Refill on the medication card or detail screen and enter the new pill count — this resets your count baseline to today. To manually fix a count at any time, open Edit (pencil icon), change Current Quantity, and save.",
      },
      {
        heading: "Skip, Take, Reschedule, Reminder Popup & Reset",
        body: "Tap Take to log a dose, Skip to skip a scheduled dose (skipped doses are not subtracted from your pill count), or Reschedule to set a one-off reminder time. Right after any Take or Skip — on the card, alarm popup, not-logged banner, Usage Calendar, or Timeline — a non-blocking 'Add a reason or note (optional)' bar lets you attach a SmartSelect Reason and Note. When 'Warn before taking' is enabled (default ON) and an active medication has an official label overlap with another drug taken within 12 hours or scheduled within 4 hours, a confirmation prompts you to review the label warning before logging. Tap Reset on the card to undo today's logged status back to Not taken.",
      },
      {
        heading: "AI Assistant: Lookup Pills, Free-Form DailyMed Q&A & Manage My Questions",
        body: "Tap AI Assistant on the Meds page to ask free-form or popular questions about any drug. Saved medications appear as solid pills (tap to select; cannot be deleted here). Typing into '+ Any other drug...' shows fuzzy spelling & brand-to-generic suggestions (e.g. 'Proacta' -> 'Promacta (eltrombopag)') and creates dashed Lookup-only pills (up to 20 kept locally, never saved to Supabase; up to 6 selected at once) with x delete, Compare with all my medications, Add to my medications (opens Add Med prefilled with label info only, never dose/schedule, never auto-saved), and Clear lookups. If no exact label is found, tappable 'Did you mean...?' chips appear. Free-form questions score all FDA/DailyMed SPL sections (including Geriatric Use, Hepatic/Renal Impairment, Dosage, Warnings, Drug Interactions, Medication Guide) with highlighted matched words, Boxed Warning on top, Show full section toggles, and a per-drug label chooser. Under Manage My Questions (stored only in this browser), uncheck Save this answer to history when you don't want to keep a lookup, set For: (Me, Mom, etc.), star to pin, add tags and private notes, filter/sort, Delete all for a person, select entries to Export PDF / Print / Copy, or Export all to a file / Import JSON.",
      },
      {
        heading: "Info (i) Detail Screen, Official FDA Label Lookup & Safe Fill Fields",
        body: "Tap the teal Info (i) icon on any card to open the full-screen clinical sheet showing every saved field and your adherence log. Tap the blue sparkles icon (or Look up Drug Info in Add/Edit) to fetch official FDA & DailyMed drug labels for ANY medication (searching generic name first, then brand name, cached locally in your browser for 7 days). If multiple labels match, pick the manufacturer/date from the list; tap Show more on any trimmed section to read full FDA wording or open the DailyMed link. Tap Fill fields to preview checkboxes for Generic name, Drug class, Purpose, Common side effects, and Drug interactions — only checked items are copied into the open form, never touching your dose/schedule and never saving until you click Update/Add Medication.",
      },
      {
        heading: "Medication usage calendar",
        body: "Tap the green calendar icon on any medication card (next to Info, FDA Lookup, Edit, Delete, and Refill) to open its per-medication Usage Calendar. Switch between Week (7 days with each scheduled dose and status), Month (color-coded calendar grid), and Year (compact 12-month heatmap). Days are marked Taken (green), Partial (e.g. 1 of 2 taken), Skipped (red), Missed / not logged (amber/grey), or Not scheduled (empty), with a note-dot icon when doses have reasons or notes, prev/next arrows, and a Today button (disabled when you are already viewing the current period). Tap any day to inspect or edit logged dose times and notes.",
      },
      {
        heading: "Filter categories, Period meds, Calendar Day Notes & Warnings",
        body: "Use All Categories or Pick drugs to filter both List and Timeline (Day/Week/Month/Range). In Timeline, the collapsible 'Medications in this period' strip above the calendars groups every active medication overlapping the visible dates into As needed, Scheduled (with clock times), and Preview templates (click any saved chip to open its Usage Calendar). Tap 'Notes (N)' in the Timeline header or click any day to add searchable Day Notes (optional linked meds and Private flag); click the warning triangle or 'Medication warnings (N)' badge to inspect DailyMed/openFDA label overlaps, toggle 'Warn before taking', or record 'I reviewed this with my pharmacist'. Quick Reference, Full Details, and Timeline Print/PDF include optional 'Include dose reasons and notes' and 'Include day notes' checkboxes (off by default; private notes export only when Include private notes is checked).",
      },
      {
        heading: "Categories & Manage Categories",
        body: "Assign each medication a Category (such as Every Day Usage, As Needed, Surgery, Short-term / Temporary, Supplements, or + New category... to create your own). Filter the Meds list with the Category dropdown, and tap Manage categories to rename a category (updates every med using it) or delete one (safely moves its meds to Uncategorized).",
      },
      {
        heading: "Weekly Pill Box (Full Page & Modal), Take/Skip, Hinged Lids, Grid, Pill Setup & Another Person",
        body: "Open the Weekly Pill Box in one tap from the Pill Box button in the Meds header, the Pill Box shortcut on the Health Hub Overview Meds card, Favorites, or Health > Meds > Pill Box (it remembers your last Organizer/Grid and phone Portrait/Landscape layout). Rows default to Morning (blue, top), optional Afternoon (yellow, middle), and Night (purple, bottom); switch between Morning first and Night first or toggle Include Afternoon and optional label-based door interaction warnings under Options. In View mode (default), tap any compartment lid to swing it open (showing up to 8 pill drawings in a 4×2 grid, with any extra pills behind a separate +N chip in the door footer) and tap a pill to highlight it — the pill box stays locked in place while the fixed-height detail panel below scrolls smoothly inside itself. Use Take, Skip, Take all, and Undo right in the open compartment panel for today or earlier days this week (future days are disabled until they arrive) — every action writes through the same medication log as the Meds view so dose history, adherence, pill counts, Overview, and Timeline stay immediately in sync, and doors show live progress (such as 1/2) and turn green with a check when all pills are taken. Switch to Edit mode for the draggable medication tray, inline door quantity steppers, Move/Copy/Remove with Undo, Bulk actions, and Undo/Redo (Ctrl+Z / Ctrl+Y) with an unsaved-changes Save/Discard bar. Use the Grid tab or Pill Setup to manage placements, save/restore named Layout snapshots, review medication library updates in the Sync Banner, print the Fill Guide, or switch to the isolated Another Person tab. Lids not animating? Your device may have animations turned off. Android: Settings > Accessibility > turn OFF 'Remove animations' (Samsung: Settings > Accessibility > Visual enhancements > Reduce animations). iPhone: Settings > Accessibility > Motion > turn OFF 'Reduce Motion'. Windows: Settings > Visual effects > turn ON 'Animation effects'. Mac: System Settings > Accessibility > Display > turn OFF 'Reduce motion'. Battery saver or low-power mode can also reduce animations.",
      },
      {
        heading: "Rx Quick Import: Built-In Preset Groups vs Your Categories",
        body: "Tap Import Rx to pick from built-in template groups (Severe Rash, Cold Medicine, Pain Relief, Antihistamines). Built-in groups are starter templates; the Assign medication category dropdown in the footer defaults to that group's name (e.g. Pain Relief) unless you pick another category or manage categories right there. Imported meds start safe with Track pill count OFF and no reminder alarms unless defined. If a drug with the same name and strength is marked Already in your list, it is skipped by default unless you switch duplicates to Update category. In the Pick Drugs modal, use the second 'Show on Meds page' column ('Show' on phones) to hide or show saved meds on the Meds page List, Timeline, stats, and search — hidden meds are NOT paused and keep reminders, alarms, Pill Box placement, interaction checks, Quick Reference, visit lists, and exports.",
      },
    ],
  },
  {
    id: "exporting-pdfs",
    title: "8. Exporting PDFs, Printing & Copy as Text",
    subtitle: "Quick Reference vs Full Details, picking medications, and plain-text sharing",
    badgeColor: "amber",
    keywords: [
      "export",
      "pdf",
      "print",
      "quick reference",
      "full details",
      "by category",
      "pick medications",
      "copy as text",
      "patient name",
      "private notes",
    ],
    steps: [
      {
        heading: "Opening the Export Dialog",
        body: "Tap the Printer or Download PDF icon at the top of the Meds page to export from your full list, or tap them inside a medication's Info (i) detail screen or Edit form to export just that single drug.",
      },
      {
        heading: "Quick Reference vs Full Details",
        body: "Quick Reference creates a compact 1-page Letter table with only what a doctor or pharmacist needs for refills (drug/generic name, strength, form, directions, purpose, prescriber, pharmacy, Rx #, refills, last filled). Full Details starts with a summary table followed by one complete clinical sheet per medication.",
      },
      {
        heading: "Choosing Medications & Grouping",
        body: "Choose All medications, By category (multi-select categories), or Pick medications (searchable checklist of every medication in your vault, including imported and unscheduled ones). Leave Group by category ON to organize drugs under category headings, and optionally enter a Patient Name (remembered only on this device).",
      },
      {
        heading: "Privacy Toggles & Copy as Text",
        body: "In Full Details, Private Notes are OFF by default so personal notes stay private unless you check Include private notes. Tap Download PDF to save a crisp Letter PDF, Print to open a print-ready view, or Copy as text to paste a clean plain-text list into a pharmacy or portal message.",
      },
    ],
  },
  {
    id: "security-locks",
    title: "9. Security, Module Access Locks & PIN",
    subtitle: "Protecting Health Hub with a PIN lock and changing the default 1234 PIN",
    badgeColor: "cyan",
    keywords: [
      "security",
      "pin",
      "1234",
      "lock",
      "module access",
      "settings",
      "auto-lock",
    ],
    steps: [
      {
        heading: "Module Access Locks",
        body: "You can require a 4-digit PIN before opening Health Hub (including Doctor Visit Hub) while leaving other hub modules unlocked.",
      },
      {
        heading: "Default PIN (1234) & How to Change It",
        body: "The default module PIN is 1234. To turn the lock on/off or change your PIN, click the Settings gear in the top header -> Module Access, toggle Health Records lock ON, and enter your new custom PIN.",
      },
      {
        heading: "Vault Auto-Lock Timer",
        body: "The countdown badge in the top header shows when your entire Secure Life Hub session will auto-lock due to inactivity. Click the timer badge at any time to reset the countdown, or adjust the timeout in Settings -> Security.",
      },
    ],
  },
  {
    id: "tips-troubleshooting",
    title: "10. Helpful Tips & Troubleshooting",
    subtitle: "Clinical safety reminders and refreshing cached screens",
    badgeColor: "slate",
    keywords: [
      "tips",
      "estimates",
      "verify",
      "pharmacist",
      "doctor",
      "refresh",
      "hard refresh",
      "restart",
      "cache",
      "old screen",
    ],
    steps: [
      {
        heading: "Estimates Are Estimates",
        body: "Remaining pill counts, low-stock badges, and run-out dates are automatic client-side estimates based on your schedule. Always check your physical bottle before ordering refills.",
      },
      {
        heading: "Verify With Your Pharmacist or Doctor",
        body: "Preset templates, AI drug lookups, and exported medication sheets are informational tools only. Always verify dosages, instructions, and interactions with your pharmacist or physician.",
      },
      {
        heading: "If a Screen Looks Old (Hard-Refresh or Restart)",
        body: "If you update the app and a page still shows an older layout, press Ctrl + Shift + R (Windows/Linux) or Cmd + Shift + R (Mac) to hard-refresh the browser cache. On phones or installed PWA windows, close the tab/app completely and reopen it.",
      },
    ],
  },
  {
    id: "correspondence-log",
    title: "11. Correspondence Log",
    subtitle: "Track calls, portal messages, orders requested, and follow-ups across doctors & facilities",
    badgeColor: "cyan",
    keywords: [
      "correspondence",
      "call",
      "log",
      "follow-up",
      "secretary",
      "bloodwork",
      "master log",
      "phone",
      "portal",
      "orders",
      "referral",
      "callback",
      "thread",
      "reply",
      "continue",
      "filter",
      "sort",
      "date range",
      "from",
      "to",
      "group",
      "collapse",
    ],
    steps: [
      {
        heading: "Open a Provider's Log or Quick-Log a Contact",
        body: "Every doctor card and facility card in My Doctors has a Correspondence button (showing total entries, last contact date, and any open follow-ups) plus a one-tap + Log contact button for fast entry.",
      },
      {
        heading: "Master Correspondence Log",
        body: "Click Master Log in the My Doctors header (or open it from the Open Follow-Ups card on Health Hub Overview) to search, filter, sort, and group contacts across every office at once.",
      },
      {
        heading: "Filtering and sorting the log",
        body: "Use the full-width Search box to find text across subjects, summaries, people, and requests. Tap the compact Filters button (with its active-count badge) to open the Filters panel for Method, Topic, Direction, Follow-up status, Sort (Newest, Oldest, Follow-up due soonest, Subject A–Z, Starred first), From/To dates (MM-DD-YYYY), quick-range chips (Last 30 days, Last 90 days, This year, All time), and Provider or Group by (Month / Provider / Topic / None) in the Master Log. Active filters appear as removable chips below the bar, and CSV / Print exports respect your current filters.",
      },
      {
        heading: "Browsing large logs (Collapse, Month Groups & Load More)",
        body: "Entries start collapsed to compact one-line rows (with the newest entry expanded on open) — tap any row or chevron to expand it, or use Expand all / Collapse all (remembered across visits). Contacts are grouped under sticky collapsible month headers (e.g. December 2026) and paged 25 at a time with Load more so hundreds of entries stay fast. The Open Follow-Ups banner is also collapsible and shows the 5 most urgent with a Show all toggle.",
      },
      {
        heading: "Logging a callback",
        body: "Tap Log follow-up on any entry to create a NEW linked reply with the provider, category, subject (Re: ...), requested items, linked records, and health issues copied over, Direction flipped to the opposite of the original, and Date/Time set to now. Your original entry is never overwritten; if it had an open follow-up, you are asked whether to mark the original Done (and you can always Reopen it later).",
      },
      {
        heading: "Threads",
        body: "Entries with replies show a Thread (N) badge — tap it to view the full conversation in chronological order with date, time, direction, method, and who spoke. Reply cards show a clickable ↳ Reply to link back to the original. Use the Group as threads toggle in the filter bar (off by default) to group replies under their original entry.",
      },
      {
        heading: "Structured Requests, Templates & Linked Records",
        body: "Use Quick Templates (Requested bloodwork, Scheduling call, Refill request, Results call-back, Billing/insurance call) to prefill common calls. Add line-item Requests / orders discussed with statuses (Requested, Scheduled, Done, Results received), link Health Issues or existing Lab Results, Appointments, Meds, and Notes via the separate Add a link picker, and use the mic button for voice dictation.",
      },
      {
        heading: "Follow-Ups, Calendar Markers & Export",
        body: "Open follow-ups appear at the top of the log with a one-tap Done button, on the Health Hub Overview card, and on the Health Calendar as distinct cyan (contact) and amber (follow-up) markers you can toggle on/off. Export any filtered view to CSV or Print/PDF. Note: correspondence is for your own tracking only (not medical advice) and never syncs to Google Calendar.",
      },
    ],
  },
  {
    id: "visit-mode",
    title: "12. Visit Mode (At the Doctor)",
    subtitle: "Before, During, and After workflow alongside Classic Visit Hub",
    badgeColor: "emerald",
    keywords: [
      "visit",
      "visit mode",
      "doctor",
      "before",
      "during",
      "after",
      "questions",
      "summary",
      "classic",
      "navigation",
      "menu",
    ],
    steps: [
      {
        heading: "Opening Visit Mode & Switching to Classic",
        body: "Tap the green Doctor Visit Hub button to open Visit Mode by default. Use Classic Visit Hub in the header to switch back to the classic workspace anytime, or tap Try Visit Mode from Classic. Use the gear icon in Visit Mode to set your Default visit screen (Visit Mode or Classic).",
      },
      {
        heading: "Before Your Visit",
        body: "Auto-selects your next upcoming appointment (or Quick visit). Review collapsible sections for Questions to ask (type or dictate with the mic, tick off), Current saved meds (with Check interactions and Show doctor Print/PDF), Recent contact with this doctor (+ Log contact), Latest labs & vitals, Health issues & What changed since last visit (autosaved locally), and Bring with me (referrals, letters, and a printable Visit Snapshot).",
      },
      {
        heading: "During & After Your Visit",
        body: "Switch the bottom bar to DURING for a large live notes box with timestamps, voice mic, quick-add buttons (Medication change, Test / order requested, Next step / follow-up, Next appointment), and your tickable question checklist. Switch to AFTER to plainly assemble your Visit Summary from your notes and answered questions, log orders/follow-ups in Correspondence, and tap Finish visit to save the summary and mark the appointment Completed.",
      },
      {
        heading: "Look Anything Up Without Losing Your Draft",
        body: "Tap the search icon in the Visit Mode header to search across meds, issues, doctors, notes, correspondence, and questions in memory, or tap any quick-link chip. Your typed notes and draft autosave locally and restore automatically when you return.",
      },
    ],
  },
  {
    id: "health-hub-settings",
    title: "13. Health Hub Settings",
    subtitle: "Customize pages, Overview layout, quick links, Visit Mode, and display preferences",
    badgeColor: "blue",
    keywords: [
      "settings",
      "display",
      "reorder",
      "hide",
      "pages",
      "layout",
      "customize",
      "quick links",
      "visit hub settings",
      "wake lock",
      "reset",
    ],
    steps: [
      {
        heading: "Pages, Categories & Hidden Pages",
        body: "Tap the gear icon in the Health Hub header to open Settings. Reorder pages with drag handles or up/down buttons, move pages between categories or create custom categories, and hide pages you rarely use. Hiding never deletes data — hidden pages remain reachable in Search pages and can be restored anytime from the Hidden Pages list.",
      },
      {
        heading: "Pages & Navigation: Styles, Colors & Hiding Safely",
        body: "In Health Hub Settings (⚙️) → Pages & Nav, pick how the top bar works: Category Tabs (#) shows category pills with counts in Row 1 and the selected category's pages in Row 2; Custom Top Bar puts every Shown page directly in one row in your exact order; Slide-out Only hides the top bar so you navigate from the menu button. Navigation is URL-driven (one source of truth), so every pill click, deep link, Back/Forward step, and PIN unlock always lands on the exact requested page. In the list and Expanded preview, amber/yellow means Shown and dimmed gray (dashed in the preview) means Hidden. Hiding a page never deletes any data — every hidden page remains reachable anytime via Search pages or the Hidden Pages restore list.",
      },
      {
        heading: "Overview Sections, Quick Links & Appearance",
        body: "Show/hide and reorder Overview sections (Summary cards, Open Follow-Ups, Medical History, Meds, Vitals, Lab Results, My Doctors, Appointments, Timeline, Check-in), choose Expanded / Collapsed / Remember last per section, customize Overview Quick Links, and adjust Density, Text Size, and Helper Tooltips.",
      },
      {
        heading: "Doctor Visit Hub Settings & Sync",
        body: "Customize Before / During / After sections, phase auto-selection, recent correspondence count, Bring with me items, 1 or 2 columns, office large text, and Keep screen awake (Wake Lock). Layout settings sync across devices via your existing account settings (with Export/Import JSON and Reset to defaults), while per-page collapse states stay per-device in localStorage.",
      },
    ],
  },
  {
    id: "correspondence",
    title: "14. Correspondence Hub, My Notes & Letters from Doctors",
    subtitle: "Everything sent to and received from your doctors and their offices in one place",
    badgeColor: "cyan",
    keywords: [
      "correspondence",
      "master log",
      "follow-ups",
      "awaiting reply",
      "my notes",
      "letter to a doctor",
      "letters from doctors",
      "contact log",
      "referrals",
    ],
    steps: [
      {
        heading: "Correspondence Hub Views (Timeline, To/From Doctors, Contact Log, Follow-ups)",
        body: "Open Care Team → Correspondence (or tap Correspondence on any doctor card to filter to that doctor) to view everything sent to and received from your doctors in one read-only timeline: My Notes typed 'Letter to a doctor' (To), Letters from Doctors (From/To), Contact-log calls/portal messages/emails, and Referral events. Use '+ New' to write a letter to a doctor, log a received letter, or log a call/message, and Print / PDF to export any filtered view.",
      },
      {
        heading: "Awaiting Reply, Follow-Ups & Add to Calendar",
        body: "Mark any outgoing letter or contact entry as 'Waiting for reply' with a follow-up date; once past that date, it displays an amber 'No reply in N days' badge and appears in the Follow-ups view (also opened by Master Log on My Doctors). Tap 'Add to Calendar' on any follow-up to create a generic 'Health follow-up' reminder without duplicates.",
      },
      {
        heading: "My Notes vs Letters from Doctors",
        body: "Visit Records → My Notes stores your personal notes and letters you write to give to doctors (choose a Note type such as Letter to a doctor, Symptom summary, Visit prep, After-visit note, Private note, or + Custom; letters to a doctor include Print / PDF and Given to doctor). Care Team → Letters from Doctors stores letters, results, and records you receive from doctors and facilities.",
      },
    ],
  },
  {
    id: "social-security-app",
    title: "Social Security App Guide",
    subtitle: "Standalone Social Security benefits, COLA, ledger, notices, Medicare decision file & Help Center",
    badgeColor: "blue",
    keywords: [
      "social security",
      "COLA",
      "overpayment",
      "notice",
      "appeal",
      "ledger",
      "deduction",
      "Part B",
      "earnings test",
      "1099",
      "medicare",
      "CMS-1763",
      "SHINE",
      "exit",
      "menu",
    ],
    steps: [
      {
        heading: "Standalone Shell, Slide-Out Menu & Exit",
        body: "Open Social Security from the main SLH sidebar or Dashboard. It runs as its own standalone app with its own header, slide-out menu (button, left-edge swipe, or left edge tab), desktop 2-row category tabs, Settings sheet, optional PIN lock (re-locks on Exit), and unsaved-changes prompt on Exit.",
      },
      {
        heading: "Benefits, Change Ledger, COLA, Notices & Medicare Decision File",
        body: "Track your profile, SSA estimates (62/67/70), monthly payment changes (with Gross vs Net chart and 'Why Did My Check Change?' checker), verified COLA adjustments (2026 = 2.8%, 2027 = 3.6%), 65-day appeal deadlines, overpayment checklists, official forms (including CMS-1763 worksheet & calculator), and your Medicare Decision File (declining Part B, card return tracking, and optional spouse employer coverage 8-month SEP).",
      },
      {
        heading: "Paperwork Uploads, Phone Scan-to-PDF & Private Signed Links",
        body: "Open Paperwork → Documents and tap '+ Add document' to drag-and-drop multiple PDFs/images (PDF up to 10 MB; JPG/PNG/WebP/HEIC automatically resized in your browser to max 2000px under 600 KB) or switch to 'Scan pages' to snap multiple photos, reorder/delete pages, and combine them into ONE PDF locally. Files are stored in the private ss-paperwork bucket with 5-minute signed URLs created only when viewed, support linking to calls, Medicare checklist items, and tasks, and create generic-title Calendar reminders for Action Due dates. Paperwork is excluded from Export Vault unless you explicitly check it.",
      },
      {
        heading: "COLA Notice Reconciler & Part B Refusal Checklist",
        body: "In COLA Tracker, enter Old Monthly Gross, COLA % (pre-filled with 2027's 3.6% announced 10-14-2026), Notice amount, select Gross vs. Net, and adjust deductions (default 2027 Part B $209.40) to compare Gross and Net side by side, see the implied prior gross, review possible gap reasons (>1.5%) with an 'Ask SSA' call script, and save reconciliations by year. In Medicare, use the editable 8-step Part B Refusal Checklist to link uploaded paperwork, set due dates, and create generic Calendar reminders.",
      },
      {
        heading: "Sensitive Fields, Sorting & Built-In Help Center",
        body: "SSN last 4, Medicare numbers, tracking numbers, and SSA reference numbers are masked by default (never placed in list DOM unmasked) with 15-second auto-hide Reveal and 30-second clipboard-clear Copy, and are excluded from Export Vault unless ticked. Every list includes device-remembered Sort, Search, and Expand/Collapse all controls, plus a Back-to-top button and page-specific Help (?) routing.",
      },
    ],
  },
  {
    id: "dashboard-overview",
    title: "Dashboard: Core Apps, Quick Tools & Menus",
    subtitle: "Collapsible Core Apps & Quick Tools sections, tile Menu dropdowns, Favorites bar, quick views, and privacy",
    badgeColor: "indigo",
    keywords: [
      "dashboard",
      "tiles",
      "core apps",
      "quick tools",
      "menu",
      "dropdown",
      "merged",
      "back",
      "exit",
      "privacy",
      "favorites",
      "navigation",
    ],
    steps: [
      {
        heading: "Core Apps, Quick Tools & Tile Menu Dropdowns",
        body: "The Dashboard starts with your reorderable Favorites bar, followed by two collapsible sections: Core Apps on top (Vault, Budget Manager, Health, Calendar, Social Security & Medicare, Business, Goals, Database, Gym Day Fit Tracker, App Dev Journal, AG Account Tracker, Sticky Notes) and Quick Tools below (Financial Cards, Subscriptions, Social, Diary, Media, Travel, Auto, Contacts, ToDo). Related apps and shortcuts live inside each tile's Menu dropdown with live counts and star buttons: Financial Cards & Security Audit inside Vault, Smart Bills & Asset Ledger inside Budget Manager, Clients inside Business, Habit Stack inside Goals, Secure Notes inside Sticky Notes, Vehicles / Registration & Docs / Maintenance Logs inside Auto, and every Social Security & Medicare section (Today, My Benefits, Deposit Log, Medicare, Paperwork, Contacts & Links, Help, Tools) inside the Social Security & Medicare Menu. You can move any app between Core Apps and Quick Tools in Settings > Apps Order & Visibility.",
      },
      {
        heading: "Quick-View Tiles, Favorites for Any Page, Recents & Privacy Defaults",
        body: "Star ANY app or sub-page (such as Health > Meds, Pill Box, Appointments, Vault > Security Audit, Social Security > Medicare or Paperwork, Smart Bill Tracker, or AG Account Tracker) from the Star button in any page header, inside the Sidebar menu, inside any Dashboard tile Menu dropdown, in Health Search pages, or via Settings > Dashboard Layout & Privacy > Favorites (+ Add favorite). Favorites are stored as one unified list synced with Sidebar Quick Access (zero extra network queries). Sub-page favorites show a tiny parent-app icon badge and tooltip (e.g., 'Health > Meds') and jump directly to that page while respecting your PIN lock and Back button; removed or renamed pages show 'Unavailable' with a remove button. Each tile displays a live quick view computed strictly from already-loaded data or per-device cached summaries. By default, dollar amounts and sensitive tile details (Vault, Financial Cards, Social Security, Health) stay hidden — toggle Hide Details on the Dashboard bar or customize tiles, compact mode, and privacy in Settings > Dashboard Layout & Privacy.",
      },
    ],
  },
  {
    id: "health-archiving",
    title: "Archiving & Appointment Statuses",
    subtitle: "Declutter Health Hub lists without deleting data, and how Upcoming vs Past appointments work",
    badgeColor: "amber",
    keywords: [
      "archive",
      "unarchive",
      "hide",
      "declutter",
      "show archived",
      "archived items",
      "appointment",
      "cancelled",
      "done",
      "upcoming",
      "recents log",
    ],
    steps: [
      {
        heading: "Archiving & Unarchiving Health Records",
        body: "Use the Archive button on Health Hub items (or 'Archive all past' on Appointments) to hide old items from active lists, search, Overview, Open Follow-Ups, Visit Mode, and Dr. AI without deleting any data. Toggle 'Archived (N)' in a page header to view archived items on that page, or open Tools > Archived Items to search and bulk-unarchive across all categories. Safety prompts warn before archiving active meds, correspondence with open follow-ups, or doctors with upcoming visits.",
      },
      {
        heading: "Appointment Status Rules & Google Calendar",
        body: "Upcoming appointments include only Scheduled, Confirmed, or Rescheduled visits whose date/time is not past (all-day today counts) and that are not archived. Marking a visit Done/Completed or Cancelled moves it out of Upcoming into Past immediately across Appointments, Overview, Visit Mode, and the Health Dashboard tile. Cancelled/Done visits skip scheduling conflict warnings and hide the Add to Google Calendar checkbox (with a reminder that cancelling in SLH does not cancel with your doctor or delete your Google event).",
      },
    ],
  },
]
