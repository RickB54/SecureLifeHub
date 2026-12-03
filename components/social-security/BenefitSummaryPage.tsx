"use client"

import React, { useState, useEffect, useMemo } from "react"
import { ChevronDown, ChevronRight, Eye, EyeOff, Key, Plus, Save, ShieldAlert, Trash2 } from "lucide-react"
import { HealthTooltip } from "@/components/health-ui/health-tooltip"
import { CollapseAllToggle } from "@/components/health-ui/collapse-all-toggle"
import {
  computeBenefitMilestones,
  formatUsDate,
  maskLast4,
  type SSProfileData,
} from "@/lib/social-security-types"
import { readSSCollapseState, writeSSCollapseState } from "@/lib/social-security-settings"

const DEFAULT_PROFILE: SSProfileData = {
  fullName: "",
  dob: "",
  ssaOffice: "",
  mailingAddress: "",
  phone: "",
  email: "",
  ssnLast4: "",
  claimingStatus: "not_claimed",
  plannedOrActualClaimDate: "",
  firstPaymentDate: "",
  paymentDay: "",
  monthlyGross: "",
  deductions: [],
  netDeposit: "",
  depositAccountLabel: "",
  estimateAt62: "",
  estimateAtFra: "",
  estimateAt70: "",
  yearlyRecords: [],
  spousalSurvivorNotes: "",
  workingWhileCollectingNotes: "",
}

interface BenefitSummaryPageProps {
  profileRecord: any | null
  addItem: (item: any) => Promise<any>
  updateItem: (id: string, updates: any) => Promise<any>
  onOpenVault?: () => void
  onDirtyChange?: (dirty: boolean, saveFn?: () => Promise<void>, discardFn?: () => void) => void
  rememberCollapse?: boolean
}

export function BenefitSummaryPage({
  profileRecord,
  addItem,
  updateItem,
  onOpenVault,
  onDirtyChange,
  rememberCollapse = true,
}: BenefitSummaryPageProps) {
  const initialData: SSProfileData = useMemo(() => {
    const m = profileRecord?.item_metadata?.profile
    return m ? { ...DEFAULT_PROFILE, ...m } : DEFAULT_PROFILE
  }, [profileRecord])

  const [form, setForm] = useState<SSProfileData>(initialData)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [revealSsn, setRevealSsn] = useState(false)

  const [openSec, setOpenSec] = useState<Record<string, boolean>>(() =>
    readSSCollapseState("benefit_summary", {
      profile: true,
      claiming: true,
      estimates: true,
      yearly: true,
      notes: false,
    })
  )

  useEffect(() => {
    if (!dirty) setForm(initialData)
  }, [initialData, dirty])

  const updateOpen = (updater: (p: Record<string, boolean>) => Record<string, boolean>) => {
    setOpenSec((prev) => {
      const next = updater(prev)
      if (rememberCollapse) writeSSCollapseState("benefit_summary", next)
      return next
    })
  }
  const allOpen = Object.values(openSec).every(Boolean)
  const toggleAll = () => {
    const next = !allOpen
    updateOpen(() => ({ profile: next, claiming: next, estimates: next, yearly: next, notes: next }))
  }

  const patch = (updater: (p: SSProfileData) => SSProfileData) => {
    setForm((prev) => updater(prev))
    setDirty(true)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const payload = {
        type: "social-security",
        category: "Social Security",
        title: "Social Security Profile & Benefit Summary",
        item_metadata: {
          ssKind: "profile",
          profile: {
            ...form,
            // Enforce last-4-only storage
            ssnLast4: (form.ssnLast4 || "").replace(/\D/g, "").slice(-4),
          },
        },
      }
      if (profileRecord?.id) {
        await updateItem(profileRecord.id, payload)
      } else {
        await addItem(payload)
      }
      setDirty(false)
      setSavedMsg("Saved")
      setTimeout(() => setSavedMsg(null), 2200)
    } finally {
      setSaving(false)
    }
  }

  const handleDiscard = () => {
    setForm(initialData)
    setDirty(false)
  }

  useEffect(() => {
    onDirtyChange?.(dirty, handleSave, handleDiscard)
    return () => onDirtyChange?.(false)
  }, [dirty, form])

  const milestones = useMemo(() => computeBenefitMilestones(form.dob), [form.dob])

  const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
    <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden">
      <button
        type="button"
        onClick={() => updateOpen((p) => ({ ...p, [id]: !p[id] }))}
        className="w-full min-h-[46px] px-4 py-3 flex items-center justify-between text-left hover:bg-white/[0.03] cursor-pointer"
      >
        <span className="text-sm font-bold text-white">{title}</span>
        {openSec[id] ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
      </button>
      {openSec[id] && <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 space-y-3">{children}</div>}
    </div>
  )

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white">Benefit Summary</h1>
          <p className="text-xs text-slate-400">Your Social Security profile, claiming details, SSA estimates, and yearly checks.</p>
        </div>
        <div className="flex items-center gap-2">
          {savedMsg && <span className="text-xs font-semibold text-emerald-300">{savedMsg}</span>}
          <CollapseAllToggle allExpanded={allOpen} onToggle={toggleAll} />
          <HealthTooltip content="Save Benefit Summary changes">
            <button
              type="button"
              disabled={saving || !dirty}
              onClick={handleSave}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save"}
            </button>
          </HealthTooltip>
        </div>
      </div>

      {/* Privacy banner */}
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Never enter passwords, security answers, or bank account/routing numbers here. Only the last 4 digits of SSN are stored.
          </span>
        </div>
        {onOpenVault && (
          <button
            type="button"
            onClick={onOpenVault}
            className="min-h-[36px] px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Key className="h-3.5 w-3.5" /> Open Passwords &amp; Secrets
          </button>
        )}
      </div>

      {/* 1. PROFILE */}
      <Section id="profile" title="Profile & SSA Office">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Full Name</label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => patch((p) => ({ ...p, fullName: e.target.value }))}
              placeholder="Your legal name on SSA record"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Date of Birth (computes age milestones &amp; Medicare window)</label>
            <input
              type="date"
              value={form.dob}
              onChange={(e) => patch((p) => ({ ...p, dob: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Local SSA Office</label>
            <input
              type="text"
              value={form.ssaOffice}
              onChange={(e) => patch((p) => ({ ...p, ssaOffice: e.target.value }))}
              placeholder="City / office name"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Phone</label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => patch((p) => ({ ...p, phone: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => patch((p) => ({ ...p, email: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">SSN (Last 4 digits only — masked)</label>
            <div className="flex items-center gap-2">
              <input
                type={revealSsn ? "text" : "password"}
                inputMode="numeric"
                maxLength={4}
                data-no-voice="true"
                value={form.ssnLast4}
                onChange={(e) => patch((p) => ({ ...p, ssnLast4: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                placeholder="Last 4 digits"
                className="flex-1 h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => setRevealSsn((v) => !v)}
                aria-label={revealSsn ? "Mask SSN last 4" : "Reveal SSN last 4"}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                {revealSsn ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="text-[10px] text-slate-500 mt-1">
              Display: {revealSsn ? (form.ssnLast4 || "—") : maskLast4(form.ssnLast4, "ssn")} (full SSN not stored here)
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Mailing Address</label>
            <input
              type="text"
              value={form.mailingAddress}
              onChange={(e) => patch((p) => ({ ...p, mailingAddress: e.target.value }))}
              placeholder="Street, City, State, ZIP"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
        </div>
      </Section>

      {/* 2. CLAIMING STATUS & MONTHLY BENEFIT */}
      <Section id="claiming" title="Claiming Status & Monthly Payment">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Claiming Status</label>
            <select
              value={form.claimingStatus}
              onChange={(e) => patch((p) => ({ ...p, claimingStatus: e.target.value as any }))}
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            >
              <option value="not_claimed">Not yet claimed</option>
              <option value="applied">Applied</option>
              <option value="receiving">Receiving</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Planned / Actual Claim Date</label>
            <input
              type="date"
              value={form.plannedOrActualClaimDate}
              onChange={(e) => patch((p) => ({ ...p, plannedOrActualClaimDate: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">First Payment Date</label>
            <input
              type="date"
              value={form.firstPaymentDate}
              onChange={(e) => patch((p) => ({ ...p, firstPaymentDate: e.target.value }))}
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Payment Day (e.g. 2nd Wednesday)</label>
            <input
              type="text"
              value={form.paymentDay}
              onChange={(e) => patch((p) => ({ ...p, paymentDay: e.target.value }))}
              placeholder="2nd Wednesday"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Monthly Gross Benefit ($)</label>
            <input
              type="number"
              step="0.01"
              value={form.monthlyGross}
              onChange={(e) => patch((p) => ({ ...p, monthlyGross: e.target.value }))}
              placeholder="0.00"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Net Deposit ($)</label>
            <input
              type="number"
              step="0.01"
              value={form.netDeposit}
              onChange={(e) => patch((p) => ({ ...p, netDeposit: e.target.value }))}
              placeholder="0.00"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="text-[11px] font-bold text-slate-400 block mb-1">
              Deposit Account Label ONLY (e.g. &quot;Main Checking&quot; — NEVER account or routing numbers)
            </label>
            <input
              type="text"
              value={form.depositAccountLabel}
              onChange={(e) => patch((p) => ({ ...p, depositAccountLabel: e.target.value }))}
              placeholder="e.g. Joint Checking at Local Credit Union"
              className="w-full h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
        </div>

        {/* Deductions list */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300">Monthly Deductions (one line each, e.g. Part B premium if any, tax withholding)</span>
            <button
              type="button"
              onClick={() =>
                patch((p) => ({
                  ...p,
                  deductions: [...p.deductions, { id: Date.now().toString(36), label: "", amount: "" }],
                }))
              }
              className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Deduction
            </button>
          </div>
          {form.deductions.length === 0 ? (
            <p className="text-[11px] text-slate-500">No deductions listed.</p>
          ) : (
            form.deductions.map((d) => (
              <div key={d.id} className="flex items-center gap-2">
                <input
                  type="text"
                  value={d.label}
                  onChange={(e) =>
                    patch((p) => ({
                      ...p,
                      deductions: p.deductions.map((x) => (x.id === d.id ? { ...x, label: e.target.value } : x)),
                    }))
                  }
                  placeholder="Deduction label"
                  className="flex-1 h-9 px-3 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <input
                  type="number"
                  step="0.01"
                  value={d.amount}
                  onChange={(e) =>
                    patch((p) => ({
                      ...p,
                      deductions: p.deductions.map((x) => (x.id === d.id ? { ...x, amount: e.target.value } : x)),
                    }))
                  }
                  placeholder="$0.00"
                  className="w-28 h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => patch((p) => ({ ...p, deductions: p.deductions.filter((x) => x.id !== d.id) }))}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                  aria-label="Remove deduction"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </Section>

      {/* 3. SSA STATEMENT ESTIMATES & AGE MILESTONES */}
      <Section id="estimates" title="Benefit Estimates (From Your SSA Statement)">
        <p className="text-[11px] text-slate-400">
          Enter estimates directly from your official my Social Security statement. This app does not calculate benefit amounts — always confirm on{" "}
          <a href="https://www.ssa.gov" target="_blank" rel="noreferrer" className="text-blue-400 underline">
            SSA.gov
          </a>
          .
        </p>

        {milestones ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400 font-bold">Age 62 (Earliest)</div>
              <div className="text-xs font-black text-white mt-0.5">{formatUsDate(milestones.age62)}</div>
              <input
                type="number"
                value={form.estimateAt62}
                onChange={(e) => patch((p) => ({ ...p, estimateAt62: e.target.value }))}
                placeholder="SSA est. $/mo"
                className="mt-2 w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              />
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400 font-bold">Age 65 (Medicare)</div>
              <div className="text-xs font-black text-amber-300 mt-0.5">{formatUsDate(milestones.age65)}</div>
              <div className="text-[10px] text-slate-500 mt-2">See Medicare Decision File</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-blue-500/30">
              <div className="text-[10px] uppercase text-blue-300 font-bold">Full Retirement Age ({milestones.fraYears})</div>
              <div className="text-xs font-black text-white mt-0.5">{formatUsDate(milestones.ageFra)}</div>
              <input
                type="number"
                value={form.estimateAtFra}
                onChange={(e) => patch((p) => ({ ...p, estimateAtFra: e.target.value }))}
                placeholder="SSA est. $/mo"
                className="mt-2 w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              />
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30">
              <div className="text-[10px] uppercase text-emerald-300 font-bold">Age 70 (Max Delayed)</div>
              <div className="text-xs font-black text-white mt-0.5">{formatUsDate(milestones.age70)}</div>
              <input
                type="number"
                value={form.estimateAt70}
                onChange={(e) => patch((p) => ({ ...p, estimateAt70: e.target.value }))}
                placeholder="SSA est. $/mo"
                className="mt-2 w-full h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              />
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
            Enter your Date of Birth above to see your exact age 65, Full Retirement Age (67 for 1960+), and age 70 milestone dates.
          </div>
        )}
      </Section>

      {/* 4. YEARLY RECORDS */}
      <Section id="yearly" title="Yearly Records (Earnings Check, Statements, SSA-1099, COLA Notice)">
        <button
          type="button"
          onClick={() =>
            patch((p) => ({
              ...p,
              yearlyRecords: [
                {
                  id: Date.now().toString(36),
                  year: String(new Date().getFullYear()),
                  earningsCheckedDate: "",
                  discrepancies: "",
                  followUp: "",
                  annualStatementSaved: false,
                  ssa1099Received: false,
                  colaNoticeReceived: false,
                  benefitLetterReceived: false,
                },
                ...p.yearlyRecords,
              ],
            }))
          }
          className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Add Year Record
        </button>

        {form.yearlyRecords.length === 0 ? (
          <p className="text-xs text-slate-500">No yearly records added yet.</p>
        ) : (
          <div className="space-y-3">
            {form.yearlyRecords.map((yr) => (
              <div key={yr.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={yr.year}
                      onChange={(e) =>
                        patch((p) => ({
                          ...p,
                          yearlyRecords: p.yearlyRecords.map((x) => (x.id === yr.id ? { ...x, year: e.target.value } : x)),
                        }))
                      }
                      className="w-20 h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                    />
                    <span className="text-[11px] text-slate-400">Earnings checked:</span>
                    <input
                      type="date"
                      value={yr.earningsCheckedDate}
                      onChange={(e) =>
                        patch((p) => ({
                          ...p,
                          yearlyRecords: p.yearlyRecords.map((x) =>
                            x.id === yr.id ? { ...x, earningsCheckedDate: e.target.value } : x
                          ),
                        }))
                      }
                      className="h-9 px-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => patch((p) => ({ ...p, yearlyRecords: p.yearlyRecords.filter((x) => x.id !== yr.id) }))}
                    className="min-h-[36px] min-w-[36px] rounded-lg bg-rose-500/15 text-rose-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {(
                    [
                      ["annualStatementSaved", "Annual statement saved"],
                      ["ssa1099Received", "SSA-1099 received"],
                      ["colaNoticeReceived", "COLA notice received"],
                      ["benefitLetterReceived", "Benefit letter received"],
                    ] as const
                  ).map(([field, lbl]) => (
                    <label key={field} className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={yr[field]}
                        onChange={(e) =>
                          patch((p) => ({
                            ...p,
                            yearlyRecords: p.yearlyRecords.map((x) =>
                              x.id === yr.id ? { ...x, [field]: e.target.checked } : x
                            ),
                          }))
                        }
                        className="h-4 w-4 accent-emerald-500"
                      />
                      <span>{lbl}</span>
                    </label>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={yr.discrepancies}
                    onChange={(e) =>
                      patch((p) => ({
                        ...p,
                        yearlyRecords: p.yearlyRecords.map((x) =>
                          x.id === yr.id ? { ...x, discrepancies: e.target.value } : x
                        ),
                      }))
                    }
                    placeholder="Earnings discrepancies (if any)"
                    className="h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={yr.followUp}
                    onChange={(e) =>
                      patch((p) => ({
                        ...p,
                        yearlyRecords: p.yearlyRecords.map((x) =>
                          x.id === yr.id ? { ...x, followUp: e.target.value } : x
                        ),
                      }))
                    }
                    placeholder="Follow-up action"
                    className="h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* 5. SPOUSAL & WORKING NOTES */}
      <Section id="notes" title="Spousal / Survivor & Working-While-Collecting Notes">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Spousal / Survivor Notes</label>
            <textarea
              rows={3}
              value={form.spousalSurvivorNotes}
              onChange={(e) => patch((p) => ({ ...p, spousalSurvivorNotes: e.target.value }))}
              placeholder="Notes on spousal or survivor benefits..."
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Working-While-Collecting Notes</label>
            <textarea
              rows={3}
              value={form.workingWhileCollectingNotes}
              onChange={(e) => patch((p) => ({ ...p, workingWhileCollectingNotes: e.target.value }))}
              placeholder="Notes on work plans before or after full retirement age..."
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>
        </div>
      </Section>
    </div>
  )
}
