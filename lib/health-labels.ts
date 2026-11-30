/**
 * Single source of truth for Health Issues & Condition Explorer labels.
 * Renaming any label here updates tabs, sidebar menu, Snapshot, Visit Mode,
 * Help modal, tooltips, and module registry in one place.
 */

export const HEALTH_LABELS = {
  HEALTH_ISSUES: "Health Issues",
  CONDITION_EXPLORER: "Condition Explorer",
  CONDITION_EXPLORER_TAB: "Conditions",

  // Snapshot built-in section names
  SNAPSHOT_ACTIVE_ISSUES: "Active health issues",
  SNAPSHOT_FAMILY_HISTORY: "Family history",
  SNAPSHOT_CONDITIONS_WATCH: "Conditions being considered",

  // Health Issue Detail View section names
  SECTION_SUMMARY: "Summary",
  SECTION_SYMPTOMS: "Symptoms",
  SECTION_VISIT_LOG: "Visit log",
  SECTION_TIMELINE: "Timeline",
  SECTION_SYMPTOM_DIARY: "Symptom diary",
  SECTION_TREATMENTS: "Treatments tried",
  SECTION_TESTS: "Tests and results",
  SECTION_SPECIALISTS: "Specialists and referrals",
  SECTION_CONDITIONS_WATCH: "Conditions under consideration",
  SECTION_FAMILY_HISTORY: "Family history",
  SECTION_LETTERS_NOTES: "Letters and notes",
  SECTION_QUESTIONS: "Questions for doctors",
  SECTION_PHOTOS: "Photos",
  SECTION_DOCUMENTS: "Documents",
} as const

/**
 * Flip to true once the Condition Explorer module is added so the
 * "Explore conditions for these symptoms" button and link icons become active.
 */
export const CONDITION_EXPLORER_ENABLED = true
