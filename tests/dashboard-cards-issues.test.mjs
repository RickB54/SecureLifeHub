import test from "node:test"
import assert from "node:assert/strict"

import {
  extractFinancialCardDetails,
  formatCardFieldDisplay,
  formatCardNumberDisplay,
} from "../lib/financial-card-helpers.ts"
import {
  computeSubscriptionCancelDays,
  formatCancelCountdown,
  getRenewingSoonSubscriptions,
} from "../lib/subscription-countdown.ts"
import {
  computeMedsDueToday,
  findLinkedAlternativeConflict,
  findPillBoxSlotLinkedPairs,
} from "../lib/meds-due.ts"

test("Financial card reveal displays grouped number, holder, expiry, CVV, bank & network", () => {
  const syntheticCard = {
    id: "card-1",
    title: "Test Rewards Visa",
    type: "financial-card",
    _detailsLoaded: true,
    item_metadata: {
      cardNumber: "4111222233334444",
      name: "Alex Example",
      expiry: "08/29",
      cvv: "987",
      bank: "Example Bank",
      network: "Visa",
      cardType: "credit",
    },
  }

  const d = extractFinancialCardDetails(syntheticCard)
  assert.equal(d.loaded, true)
  assert.equal(d.unreadable, false)
  assert.equal(d.cardHolder, "Alex Example")
  assert.equal(d.expiry, "08/29")
  assert.equal(d.cvv, "987")
  assert.equal(d.bank, "Example Bank")
  assert.equal(d.network, "Visa")

  // Masked vs revealed
  assert.equal(formatCardNumberDisplay(d.cardNumber, false, d.loaded).text, "•••• •••• •••• 4444")
  assert.equal(formatCardNumberDisplay(d.cardNumber, true, d.loaded).text, "4111 2222 3333 4444")
  assert.equal(formatCardFieldDisplay(d.cardHolder, true, d.loaded).text, "Alex Example")
  assert.equal(formatCardFieldDisplay(d.expiry, true, d.loaded).text, "08/29")
  assert.equal(formatCardFieldDisplay(d.cvv, true, d.loaded).text, "987")
})

test("Financial card with genuinely missing fields shows 'Not saved' when revealed", () => {
  const emptyCard = {
    id: "card-2",
    title: "Sparse Card",
    type: "financial-card",
    _detailsLoaded: true,
    item_metadata: { cardType: "debit" },
  }

  const d = extractFinancialCardDetails(emptyCard)
  assert.equal(d.loaded, true)
  assert.equal(d.unreadable, false)
  assert.equal(formatCardNumberDisplay(d.cardNumber, true, d.loaded).text, "Not saved")
  assert.equal(formatCardNumberDisplay(d.cardNumber, true, d.loaded).isMissing, true)
  assert.equal(formatCardFieldDisplay(d.cardHolder, true, d.loaded).text, "Not saved")
  assert.equal(formatCardFieldDisplay(d.expiry, true, d.loaded).text, "Not saved")
  assert.equal(formatCardFieldDisplay(d.cvv, true, d.loaded).text, "Not saved")
})

test("Financial card with unreadable ciphertext flags unreadable instead of silent dots", () => {
  const brokenCard = {
    id: "card-3",
    title: "Locked Card",
    type: "financial-card",
    _detailsLoaded: true,
    item_metadata: { cardNumber: "enc:abc123def456" },
  }
  const d = extractFinancialCardDetails(brokenCard)
  assert.equal(d.unreadable, true)
})

test("Subscription 5 days out shows '5d left to cancel' and sorts/colors renewing-soon items", () => {
  const now = new Date(2026, 11, 16) // 2026-12-16
  assert.equal(computeSubscriptionCancelDays("2026-12-21", 0, now), 5)
  assert.equal(formatCancelCountdown(5), "5d left to cancel")
  assert.equal(formatCancelCountdown(0), "Renews today")

  // Cancel-before offset (e.g. must cancel 2 days before Dec 21 -> 3d left)
  assert.equal(computeSubscriptionCancelDays("2026-12-21", 2, now), 3)

  const list = getRenewingSoonSubscriptions(
    [
      { id: "s1", title: "Google Pro", item_metadata: { renewal_date: "2026-12-21", status: "Active" } },
      { id: "s2", title: "Cloud Box", item_metadata: { renewal_date: "2026-12-18", status: "Active" } },
      { id: "s3", title: "Music Plus", item_metadata: { renewal_date: "2026-12-27", status: "Active" } },
      { id: "s4", title: "Old Cancelled", item_metadata: { renewal_date: "2026-12-17", status: "Cancelled" } },
      { id: "s5", title: "Far Out", item_metadata: { renewal_date: "2027-01-20", status: "Active" } },
    ],
    14,
    now
  )

  assert.equal(list.length, 3)
  assert.equal(list[0].name, "Cloud Box")
  assert.equal(list[0].label, "Cloud Box: 2d left to cancel")
  assert.equal(list[0].urgency, "red")

  assert.equal(list[1].name, "Google Pro")
  assert.equal(list[1].label, "Google Pro: 5d left to cancel")
  assert.equal(list[1].urgency, "amber")

  assert.equal(list[2].name, "Music Plus")
  assert.equal(list[2].label, "Music Plus: 11d left to cancel")
  assert.equal(list[2].urgency, "normal")
})

test("Meds due excludes PRN & inactive meds, counts doses (2x/day = 2), and drops when taken/skipped", () => {
  const now = new Date(2026, 11, 16, 10, 0, 0) // 2026-12-16 (Wednesday)
  const meds = [
    {
      id: "m-bid",
      category: "Medications",
      item_metadata: {
        status: "active",
        frequency: "Twice daily",
        reminders: ["08:00", "20:00"],
        adherenceLogs: [],
      },
    },
    {
      id: "m-prn",
      category: "Medications",
      item_metadata: {
        status: "active",
        asNeeded: true,
        frequency: "As needed",
        adherenceLogs: [],
      },
    },
    {
      id: "m-ended",
      category: "Medications",
      item_metadata: {
        status: "ended",
        frequency: "Once daily",
        adherenceLogs: [],
      },
    },
    {
      id: "m-archived",
      category: "Medications",
      item_metadata: {
        status: "active",
        archived: true,
        frequency: "Once daily",
        adherenceLogs: [],
      },
    },
  ]

  const before = computeMedsDueToday(meds, now)
  assert.equal(before.hasDetailedData, true)
  assert.equal(before.dosesDue, 2)
  assert.equal(before.medsDue, 1)
  assert.equal(before.totalScheduledDosesToday, 2)

  // Take 1 dose today -> drops from 2 to 1
  meds[0].item_metadata.adherenceLogs.push({ status: "taken", dateStr: "2026-12-16", timestamp: "2026-12-16T08:05:00" })
  const afterOne = computeMedsDueToday(meds, now)
  assert.equal(afterOne.dosesDue, 1)
  assert.equal(afterOne.medsDue, 1)

  // Skip 2nd dose today -> drops to 0 ("Meds done for today")
  meds[0].item_metadata.adherenceLogs.push({ status: "skipped", dateStr: "2026-12-16", timestamp: "2026-12-16T20:00:00" })
  const afterTwo = computeMedsDueToday(meds, now)
  assert.equal(afterTwo.dosesDue, 0)
  assert.equal(afterTwo.medsDue, 0)
  assert.equal(afterTwo.totalScheduledDosesToday, 2)
})

test("Linked 'Used instead of' pair counts 1 dose, taking alternative clears it, and taking second triggers 12h warning", () => {
  const now = new Date(2026, 11, 16, 21, 30, 0) // 2026-12-16 9:30 PM
  const scheduled = {
    id: "med-sched-1",
    title: "SleepMed A",
    category: "Medications",
    item_metadata: {
      status: "active",
      frequency: "Once daily",
      reminders: ["21:00"],
      takenLog: [],
      skippedLog: [],
    },
  }
  const linkedAlt = {
    id: "med-alt-1",
    title: "AltMed B",
    category: "Medications",
    item_metadata: {
      status: "active",
      frequency: "As needed",
      replacesMedId: "med-sched-1",
      replacesMedName: "SleepMed A",
      takenLog: [],
      skippedLog: [],
    },
  }
  const unlinkedPrn = {
    id: "med-prn-2",
    title: "PainMed C",
    category: "Medications",
    item_metadata: {
      status: "active",
      frequency: "As needed",
      takenLog: [],
      skippedLog: [],
    },
  }

  const all = [scheduled, linkedAlt, unlinkedPrn]

  // Before taking either: only 1 scheduled dose due (linked alt and unlinked PRN are never counted extra)
  const before = computeMedsDueToday(all, now)
  assert.equal(before.dosesDue, 1)
  assert.equal(before.totalScheduledDosesToday, 1)
  assert.equal(findLinkedAlternativeConflict(scheduled, all, now), null)

  // Take the linked alternative -> clears scheduled med from Due
  linkedAlt.item_metadata.takenLog.push({ timestamp: "2026-12-16T21:05:00" })
  const afterAlt = computeMedsDueToday(all, now)
  assert.equal(afterAlt.dosesDue, 0)
  assert.equal(afterAlt.totalScheduledDosesToday, 1)

  // Attempting to take the scheduled med within 12h triggers the exact safety warning
  const conflict = findLinkedAlternativeConflict(scheduled, all, now)
  assert.ok(conflict)
  assert.equal(conflict.otherMedName, "AltMed B")
  assert.ok(conflict.message.includes("You already took AltMed B at"))
  assert.ok(conflict.message.includes("These are marked as used instead of each other."))
  assert.ok(conflict.message.includes("Check with your doctor or pharmacist before taking both."))

  // Pill Box same-slot detection
  const slotWarns = findPillBoxSlotLinkedPairs(["med-sched-1", "med-alt-1"], all)
  assert.equal(slotWarns.length, 1)
  assert.ok(slotWarns[0].message.includes("used instead of each other"))
})
