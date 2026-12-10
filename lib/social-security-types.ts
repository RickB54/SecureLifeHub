"use client"

export type SSPageId =
  | "dashboard"
  | "benefit-summary"
  | "change-ledger"
  | "cola-tracker"
  | "deposit-log"
  | "key-figures"
  | "medicare-decision"
  | "forms"
  | "notices"
  | "documents"
  | "correspondence"
  | "contacts"
  | "links"
  | "help-center"
  | "info-cards"
  | "tasks"
  | "notes"
  | "settings"

export type SSCategoryId =
  | "today"
  | "my-benefits"
  | "medicare"
  | "paperwork"
  | "contacts-links"
  | "help"
  | "tools"

export type SSRecordKind =
  | "profile"
  | "ledger"
  | "cola"
  | "cola_reconciliation"
  | "deposit"
  | "key_figure"
  | "medicare_decision"
  | "form"
  | "notice"
  | "correspondence"
  | "contact"
  | "link"
  | "document"
  | "task"
  | "note"

export interface SSProfileData {
  fullName: string
  dob: string // YYYY-MM-DD
  ssaOffice: string
  mailingAddress: string
  phone: string
  email: string
  ssnLast4: string // Only last 4 digits stored (no client-side E2E encryption in SLH)
  claimingStatus: "not_claimed" | "applied" | "receiving" | "suspended"
  plannedOrActualClaimDate: string
  firstPaymentDate: string
  paymentDay: string
  monthlyGross: string
  deductions: Array<{ id: string; label: string; amount: string }>
  netDeposit: string
  depositAccountLabel: string // Label only, NEVER account/routing numbers
  estimateAt62: string
  estimateAtFra: string
  estimateAt70: string
  yearlyRecords: Array<{
    id: string
    year: string
    earningsCheckedDate: string
    discrepancies: string
    followUp: string
    annualStatementSaved: boolean
    ssa1099Received: boolean
    colaNoticeReceived: boolean
    benefitLetterReceived: boolean
  }>
  spousalSurvivorNotes: string
  workingWhileCollectingNotes: string
}

export type SSLedgerChangeType =
  | "Initial award"
  | "COLA increase"
  | "Recalculation / earnings record update"
  | "Earnings-test withholding"
  | "Overpayment recovery / withholding"
  | "Medicare Part B premium start / change / stop"
  | "Medicare income-related surcharge (IRMAA)"
  | "Voluntary tax withholding start / change"
  | "Family / spousal / survivor change"
  | "Suspension / termination / reinstatement"
  | "Retroactive / lump-sum payment"
  | "Representative payee or direct-deposit change"
  | "Other"

export interface SSLedgerEntry {
  effectiveDate: string
  changeType: SSLedgerChangeType
  grossBefore: number
  grossAfter: number
  netBefore: number
  netAfter: number
  reason: string
  noticeDate: string
  receivedDate: string
  linkedNoticeId?: string
  linkedDocId?: string
  linkedCorrespondenceId?: string
  linkedFormId?: string
  understandWhy: "yes" | "no" | "not_sure"
  matchesSsaRecord: "yes" | "no" | "not_checked"
  matchesCheckedDate: string
  actionNeededBy: string
  status: "New" | "Reviewed" | "Question for SSA" | "Appealed" | "Resolved"
  notes: string
}

export interface SSColaEntry {
  year: number
  percent: number
  announcedDate: string
  firstPaymentMonth: string
  grossBefore?: number
  grossAfter?: number
  sourceUrl?: string
  verifiedOn?: string
  isSeeded?: boolean
}

export interface SSColaReconciliation {
  year: number
  oldGross: number
  colaPct: number
  colaSourceNote?: string
  noticeAmount: number
  noticeBasis: "gross" | "net"
  partBPremium: number
  partDOrIrmaa: number
  federalTax: number
  otherDeductions: number
  expectedNewGross: number
  impliedNoticeGross: number
  impliedOldGross: number
  gapAmount: number
  gapPercent: number
  checkedReasons: string[]
  notes: string
  savedAt: string
}

export type SSPaymentType =
  | "Monthly benefit"
  | "COLA adjustment"
  | "Back pay"
  | "Medicare premium deduction"
  | "Other"

export type SSWhereItWentType = "Paid out" | "Kept" | "Owed to me" | "I owe"

export interface SSWhereItWentLine {
  id: string
  recipient: string
  purpose: string
  amount: number
  date: string
  type: SSWhereItWentType
  note?: string
  settled?: boolean
  settledDate?: string
  linkedBankTxId?: string
}

export interface SSUsualSplitLine {
  id: string
  recipient: string
  purpose: string
  amount: number
  type: SSWhereItWentType
  note?: string
}

export interface SSDepositEntry {
  date: string
  amount: number
  paymentType?: SSPaymentType
  expectedAmount?: number
  note: string
  whereItWent?: SSWhereItWentLine[]
  bankTxId?: string
  bankAccountLabel?: string
  bankRuleId?: string
}

/**
 * Validates an ISO date (YYYY-MM-DD) or datetime (YYYY-MM-DDTHH:mm) string.
 * Rejects 2-digit or out-of-range years such as 0026-12-07.
 */
export function validateIsoDateField(val: string | null | undefined, label = "Date"): string | null {
  if (!val || !val.trim()) return null // optional unless required by caller
  const datePart = val.trim().slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart)
  if (!m) return `${label} must be a valid date (YYYY-MM-DD).`
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (year < 1900 || year > 2100) {
    return `${label} has an invalid year (${m[1]}). Please enter a 4-digit year between 1900 and 2100.`
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return `${label} is not a valid calendar date.`
  }
  return null
}

/** Extracts the first dialable US phone number for tel: links. */
export function extractDialablePhone(raw?: string | null): string | null {
  if (!raw) return null
  const match = raw.match(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/)
  if (!match) return null
  const digits = match[0].replace(/\D/g, "")
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  return digits
}

export interface SSKeyFigure {
  label: string
  year: string
  value: string
  sourceUrl: string
  lastVerified: string
  notes?: string
  isUnverifiedPlaceholder?: boolean
}

export type SSMedicareStatus =
  | "not_receiving_not_signed_up"
  | "receiving_got_card"
  | "card_returned_declining_part_b"
  | "medicare_started_ending_it"
  | "declined_confirmed"
  | "other"

export interface SSMedicareChecklistItem {
  id: string
  title: string
  status: string
  dueDate: string
  linkedDocId: string
  notes: string
  calendarReminderSet?: boolean
}

export interface SSMedicareDecision {
  status: SSMedicareStatus
  medicareNumberStatus: "not_assigned" | "assigned" | "unknown"
  medicareNumberLast4: string // Only last 4 digits stored
  cardReceivedDate: string
  partAStartDate: string
  partBStartDate: string
  cardPhotoDocId: string
  cardReturnedDate: string
  returnMethod: "mail" | "certified_mail" | "in_person" | ""
  trackingNumber: string
  copyKept: boolean
  partAOnlyCardDate: string
  ssaConfirmationRef: string
  notes: string
  afterJanNoPartBDeductionChecked: boolean
  afterJanWrittenConfirmationKept: boolean
  partBRefusalChecklist?: SSMedicareChecklistItem[]
  wifeCoverage: {
    employer: string
    insurer: string
    policyholder: string
    plan: string
    employerSizeBand: "under_20" | "20_99" | "100_plus" | ""
    coverageStart: string
    coverageEnd: string
    employmentEnd: string
    creditableDrugNoticeReceived: boolean
    proofDocId: string
    hrContact: string
  }
}

export type SSFormStatus =
  | "Not started"
  | "Gathering info"
  | "Ready to sign"
  | "Signed"
  | "Submitted"
  | "Confirmed"
  | "Needs more info"
  | "Closed"

export interface SSFormRecord {
  formNumber: string
  formName: string
  sourceUrl: string
  versionNote?: string
  status: SSFormStatus
  completedBy: string
  targetEffectiveDate: string
  submitByDate: string
  signedDate: string
  submissionMethod: "mail" | "certified_mail" | "fax" | "in_person" | "online" | ""
  submittedWhere: string
  submittedDate: string
  trackingOrFaxRef: string
  copyKeptDocId: string
  responseDueDate: string
  responseReceivedDate: string
  outcome: string
  notes: string
  supportingDocs: Array<{ id: string; label: string; checked: boolean }>
  statusHistory: Array<{ date: string; status: string; note?: string }>
  attachment?: { name: string; type: string; dataUrl?: string; storagePath?: string }
  cms1763Worksheet?: {
    firstName: string
    middleName: string
    lastName: string
    suffix: string
    medicareLast4: string
    mailingAddress: string
    city: string
    state: string
    zip: string
    phone: string
    email: string
    completerName: string
    coverageToEnd: "part_b" | "premium_part_a" | "part_b_id"
    endMonth: string // YYYY-MM
    reasons: string
    dateSigned: string
    signedByMark: boolean
    witnessName: string
    witnessDate: string
  }
}

export type SSNoticeType =
  | "Notice of Award"
  | "Notice of Change in Benefits"
  | "COLA notice"
  | "Overpayment notice"
  | "Request for information"
  | "Reconsideration decision"
  | "Benefit verification letter"
  | "SSA-1099"
  | "Medicare-related notice"
  | "Other"

export interface SSNoticeRecord {
  noticeType: SSNoticeType
  datePrinted: string
  dateReceived: string
  summary: string
  amountInvolved: string
  actionRequired: string
  responseDeadline: string
  appealOverrideDate?: string
  linkedLedgerId?: string
  linkedDocId?: string
  linkedCorrespondenceId?: string
  status: "New" | "Reviewed" | "Action needed" | "Responded" | "Resolved"
  notes: string
  attachment?: { name: string; type: string; dataUrl?: string; storagePath?: string }
}

export interface SSCorrespondenceEntry {
  dateTime: string
  agency: "SSA" | "Medicare/CMS" | "SHINE/MassHealth" | "Employer HR" | "Insurance company" | "IRS/Tax" | "Other"
  method: "Letter/mail" | "Fax" | "Phone" | "In person" | "Online portal" | "Email"
  direction: "Outgoing" | "Incoming"
  subject: string
  summary: string
  personName: string
  personRole: string
  referenceNumber: string
  trackingNumber: string
  linkedFormId?: string
  linkedDocId?: string
  linkedLedgerId?: string
  linkedNoticeId?: string
  followUpDate: string
  followUpStatus: "Open" | "Waiting on them" | "Done"
  whoOwesNextStep: "Me" | "Agency" | "Other" | ""
  noticeActionByDate: string
  tags: string[]
  starred: boolean
  threadId?: string
}

export interface SSContactRecord {
  name: string
  organization?: string
  lastContacted?: string
  category: string
  phone: string
  fax: string
  address: string
  hours: string
  website: string
  verifiedOn?: string
  notes: string
}

export interface SSLinkRecord {
  title: string
  url: string
  category: "Social Security (SSA)" | "Medicare & CMS" | "Taxes (IRS)" | "Massachusetts" | "Banking & Direct Deposit" | "Custom"
  notes: string
  verifiedOn: string
}

export interface SSDocumentRecord {
  title: string
  docType: "SSA notice" | "Award / benefit letter" | "Benefit statement" | "Medicare card / return receipt" | "SSA-1099" | "Wife's employer coverage proof" | "Other"
  date: string
  source: string
  linkedFormId?: string
  linkedCorrespondenceId?: string
  linkedLedgerId?: string
  tags: string[]
  notes: string
  reviewDate: string
  attachment?: { name: string; type: string; size?: number; dataUrl?: string; storagePath?: string }
}

export interface SSTaskRecord {
  title: string
  dueDate: string
  done: boolean
  priority?: "High" | "Medium" | "Low" | string
  status?: "To do" | "Waiting" | "Done" | string
  category: string
  checklist: Array<{ id: string; text: string; done: boolean }>
  notes: string
}

export interface SSNoteRecord {
  title: string
  body: string
  category: string
  updatedAt: string
}

// ============================================================================
// PURE DATE & CALCULATION HELPERS (Zero network calls, zero AI advice)
// ============================================================================

export function parseIsoDateLocal(iso: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export function formatIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function formatUsDate(iso?: string | null): string {
  const d = iso ? parseIsoDateLocal(iso) : null
  if (!d) return iso || "—"
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${m}-${day}-${d.getFullYear()}`
}

export function daysUntilDate(iso?: string | null): number | null {
  const target = iso ? parseIsoDateLocal(iso) : null
  if (!target) return null
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
}

/** Compute age milestone dates & Full Retirement Age (67 for birth year >= 1960) */
export function computeBenefitMilestones(dobIso: string) {
  const dob = parseIsoDateLocal(dobIso)
  if (!dob) return null
  const y = dob.getFullYear()
  const m = dob.getMonth()
  const day = dob.getDate()
  const fraYears = y >= 1960 ? 67 : y >= 1955 ? 66 : 66
  return {
    fraYears,
    age62: formatIsoDate(new Date(y + 62, m, day)),
    age65: formatIsoDate(new Date(y + 65, m, day)),
    ageFra: formatIsoDate(new Date(y + fraYears, m, day)),
    age70: formatIsoDate(new Date(y + 70, m, day)),
  }
}

/**
 * Compute Medicare 65th birthday timeline from DOB.
 * Honors the official rule for birthdays on the 1st of a month:
 * if born on the 1st, Medicare treats the 65th birthday month as the PREVIOUS month.
 */
export function computeMedicareTimeline(dobIso: string) {
  const dob = parseIsoDateLocal(dobIso)
  if (!dob) return null
  const birthYear65 = dob.getFullYear() + 65
  let refMonth = dob.getMonth() // 0-indexed
  let refYear = birthYear65
  const isFirstOfMonth = dob.getDate() === 1
  if (isFirstOfMonth) {
    refMonth -= 1
    if (refMonth < 0) {
      refMonth = 11
      refYear -= 1
    }
  }
  const iepStart = new Date(refYear, refMonth - 3, 1)
  const iepEnd = new Date(refYear, refMonth + 4, 0) // last day of 3rd month after
  const autoStart = new Date(refYear, refMonth, 1)
  const expectedCard = new Date(refYear, refMonth - 3, 1)
  return {
    isFirstOfMonth,
    iepStart: formatIsoDate(iepStart),
    iepEnd: formatIsoDate(iepEnd),
    autoStart: formatIsoDate(autoStart),
    expectedCard: formatIsoDate(expectedCard),
  }
}

/** Compute 8-month Special Enrollment Period from earliest of employment end or coverage end */
export function computeSepDeadline(employmentEndIso?: string, coverageEndIso?: string) {
  const emp = employmentEndIso ? parseIsoDateLocal(employmentEndIso) : null
  const cov = coverageEndIso ? parseIsoDateLocal(coverageEndIso) : null
  const start = emp && cov ? (emp < cov ? emp : cov) : emp || cov
  if (!start) return null
  const end = new Date(start.getFullYear(), start.getMonth() + 8, start.getDate())
  return {
    startDate: formatIsoDate(start),
    endDate: formatIsoDate(end),
    daysRemaining: daysUntilDate(formatIsoDate(end)),
  }
}

/**
 * CMS-1763 termination date calculator:
 * - Part A/B: ends last day of the month AFTER the month of submission.
 * - Part B-ID: ends last day of the month requested.
 */
export function computeCms1763EndDate(submitMonthYYYYMM: string, coverageType: "part_b" | "premium_part_a" | "part_b_id") {
  if (!/^\d{4}-\d{2}$/.test(submitMonthYYYYMM)) return null
  const [y, m] = submitMonthYYYYMM.split("-").map(Number)
  if (coverageType === "part_b_id") {
    return formatIsoDate(new Date(y, m, 0)) // last day of requested month
  }
  return formatIsoDate(new Date(y, m + 1, 0)) // last day of the month AFTER submission
}

/**
 * SSA Appeal-by calculator:
 * Notice date + 5 days (assumed mail receipt) + 60 days = +65 days.
 * If user overrides received date, receivedDate + 60 days.
 */
export function computeAppealDeadline(noticeDateIso: string, overrideReceivedIso?: string) {
  const base = overrideReceivedIso ? parseIsoDateLocal(overrideReceivedIso) : parseIsoDateLocal(noticeDateIso)
  if (!base) return null
  const addDays = overrideReceivedIso ? 60 : 65
  const deadline = new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays)
  const iso = formatIsoDate(deadline)
  return {
    deadlineIso: iso,
    daysRemaining: daysUntilDate(iso),
    usedOverride: Boolean(overrideReceivedIso),
  }
}

export function maskLast4(last4?: string, kind: "ssn" | "mbi" = "ssn"): string {
  const digits = (last4 || "").replace(/[^a-zA-Z0-9]/g, "").slice(-4)
  if (!digits) return "Not entered"
  return kind === "ssn" ? `•••-••-${digits}` : `••••-•••-${digits}`
}
