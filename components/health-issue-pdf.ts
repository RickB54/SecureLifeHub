"use client"

import {
  formatIsoDateFriendly,
  formatIssueSince,
  type HealthConditionWatch,
  type HealthIssue,
  type HealthIssueEntry,
} from "@/lib/health-issues-api"
import { markdownToSafeHtml } from "@/lib/health-markdown"

export interface CaseSummaryPdfOptions {
  includePatientName: boolean
  patientName?: string
  includePrivateDetails: boolean
  includeNotes: boolean
  includePhotos: boolean
  includeCuriousConditions: boolean
  historySinceDate: string // YYYY-MM-DD or ""
}

export interface CaseSummaryPdfData {
  issue: HealthIssue
  symptoms: HealthIssueEntry[]
  diary: HealthIssueEntry[]
  treatments: HealthIssueEntry[]
  tests: HealthIssueEntry[]
  familyHistory: HealthIssueEntry[]
  conditionsWatch: HealthConditionWatch[]
  visitLog: Array<{ date: string; doctor: string; specialty?: string; facility?: string; reason?: string; summary?: string; plan?: string }>
  specialists: Array<{ name: string; role: string; status: string; outcome?: string }>
  flaggedLabs: Array<{ reportDate: string; labName: string; testName: string; value: string; flag: string; ref?: string }>
  medications: Array<{ name: string; dose?: string; schedule?: string }>
  allergies: string[]
  upcomingAppointments: Array<{ date: string; title: string; doctor?: string; location?: string }>
  openQuestions: string[]
  photoUrls?: Array<{ url: string; date?: string; area?: string; note?: string }>
}

function esc(val?: string | null): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function buildSvgSeverityChart(diary: HealthIssueEntry[]): string {
  const pts = [...diary]
    .filter((d) => d.entry_date && typeof d.data?.severity === "number")
    .sort((a, b) => String(a.entry_date).localeCompare(String(b.entry_date)))
    .slice(-30)
  if (pts.length < 2) return ""

  const w = 520
  const h = 95
  const padL = 24
  const padR = 12
  const padT = 10
  const padB = 18
  const innerW = w - padL - padR
  const innerH = h - padT - padB

  const coords = pts.map((p, idx) => {
    const x = padL + (idx / Math.max(1, pts.length - 1)) * innerW
    const sev = Math.max(0, Math.min(10, Number(p.data?.severity ?? 0)))
    const y = padT + innerH - (sev / 10) * innerH
    return { x, y, flare: Boolean(p.data?.flare), date: p.entry_date || "" }
  })

  const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ")
  const dots = coords
    .map(
      (c) =>
        `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${c.flare ? 4 : 2.5}" fill="${
          c.flare ? "#dc2626" : "#2563eb"
        }" />`
    )
    .join("")

  return `
    <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;max-width:100%;margin:6px 0;">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + innerH}" stroke="#cbd5e1" stroke-width="1"/>
      <line x1="${padL}" y1="${padT + innerH}" x2="${w - padR}" y2="${padT + innerH}" stroke="#cbd5e1" stroke-width="1"/>
      <text x="4" y="${padT + 6}" font-size="9" fill="#64748b">10</text>
      <text x="8" y="${padT + innerH}" font-size="9" fill="#64748b">0</text>
      <polyline fill="none" stroke="#2563eb" stroke-width="1.8" points="${poly}"/>
      ${dots}
      <text x="${padL}" y="${h - 4}" font-size="8" fill="#64748b">${esc(formatIsoDateFriendly(coords[0].date))}</text>
      <text x="${w - padR - 55}" y="${h - 4}" font-size="8" fill="#64748b">${esc(formatIsoDateFriendly(coords[coords.length - 1].date))}</text>
    </svg>
  `
}

/**
 * Generates a clean 1-3 page Letter-size Case Summary PDF via browser print dialog.
 * Splits ISO date strings (zero timezone shift) and excludes private details/photos/curious conditions by default.
 */
export function openCaseSummaryPdf(data: CaseSummaryPdfData, opts: CaseSummaryPdfOptions): void {
  const { issue } = data
  const cutoff = opts.historySinceDate ? opts.historySinceDate.slice(0, 10) : ""
  const afterCutoff = (d?: string | null) => !cutoff || !d || String(d).slice(0, 10) >= cutoff

  const filteredDiary = data.diary.filter((d) => afterCutoff(d.entry_date))
  const filteredVisits = data.visitLog.filter((v) => afterCutoff(v.date))
  const filteredTreatments = data.treatments.filter((t) => afterCutoff(t.entry_date || t.data?.start_date))
  const filteredTests = data.tests.filter((t) => afterCutoff(t.entry_date))
  const filteredLabs = data.flaggedLabs.filter((l) => afterCutoff(l.reportDate))

  const visibleConditions = data.conditionsWatch.filter((c) => {
    if (c.status === "I am curious" && !opts.includeCuriousConditions) return false
    return true
  })

  const showBodyAreas = !issue.private || opts.includePrivateDetails
  const chartSvg = buildSvgSeverityChart(filteredDiary)

  const avgSev =
    filteredDiary.length > 0
      ? (filteredDiary.reduce((s, d) => s + Number(d.data?.severity ?? 0), 0) / filteredDiary.length).toFixed(1)
      : null
  const worstSev =
    filteredDiary.length > 0 ? Math.max(...filteredDiary.map((d) => Number(d.data?.severity ?? 0))) : null
  const flareDays = filteredDiary.filter((d) => d.data?.flare).length

  const generated = new Date().toLocaleDateString()

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(issue.title)} — Case Summary</title>
  <style>
    @page { size: letter; margin: 0.55in; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.4; margin: 0; }
    h1 { font-size: 18px; margin: 0 0 4px 0; color: #0f172a; }
    h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #1e3a8a; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; margin: 12px 0 6px 0; page-break-after: avoid; }
    .meta { font-size: 10.5px; color: #475569; margin-bottom: 8px; }
    .chip { display: inline-block; padding: 2px 7px; border-radius: 999px; background: #f1f5f9; border: 1px solid #cbd5e1; font-size: 10px; font-weight: 600; margin-right: 4px; margin-bottom: 3px; }
    .summary-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; margin: 4px 0 8px 0; font-size: 10.5px; }
    th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; color: #334155; }
    .flag { color: #b91c1c; font-weight: 700; }
    ul { margin: 4px 0 8px 16px; padding: 0; }
    li { margin-bottom: 2px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .footer { margin-top: 16px; padding-top: 6px; border-top: 1px solid #cbd5e1; font-size: 9.5px; color: #64748b; display: flex; justify-content: space-between; }
    .photos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 6px; }
    .photo-card img { width: 100%; height: 120px; object-fit: cover; border-radius: 4px; border: 1px solid #cbd5e1; }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:8px;">
    <div>
      <h1>${esc(issue.title)}</h1>
      <div class="meta">
        ${opts.includePatientName && opts.patientName ? `<strong>Patient:</strong> ${esc(opts.patientName)} &bull; ` : ""}
        <strong>Status:</strong> ${esc(issue.status)} &bull;
        <strong>${esc(formatIssueSince(issue))}</strong> &bull;
        <strong>Current Severity:</strong> ${issue.severity}/10
        ${issue.follow_up_on ? ` &bull; <strong>Next Follow-up:</strong> ${esc(formatIsoDateFriendly(issue.follow_up_on))}` : ""}
      </div>
      ${
        showBodyAreas && issue.body_areas.length > 0
          ? `<div>${issue.body_areas.map((a) => `<span class="chip">${esc(a)}</span>`).join("")}</div>`
          : issue.private
            ? `<div class="meta"><em>Private body-area details omitted.</em></div>`
            : ""
      }
    </div>
    <div style="text-align:right;font-size:10px;color:#475569;">
      <div><strong>Medical Case Summary</strong></div>
      <div>Prepared ${esc(generated)}</div>
      ${cutoff ? `<div>History since ${esc(formatIsoDateFriendly(cutoff))}</div>` : ""}
    </div>
  </div>

  ${
    issue.summary
      ? `<h2>Doctor-Ready Summary</h2><div class="summary-box">${markdownToSafeHtml(issue.summary)}</div>`
      : ""
  }

  ${
    issue.full_writeup
      ? `<h2>Full Write-Up</h2><div class="summary-box">${markdownToSafeHtml(issue.full_writeup)}</div>`
      : ""
  }

  ${
    Array.isArray(issue.custom_fields) && issue.custom_fields.filter((cf) => cf.includeInPdf !== false && cf.value !== "" && cf.value !== undefined && cf.value !== null).length > 0
      ? `<h2>Additional Details</h2>
         <table><tbody>
         ${issue.custom_fields
           .filter((cf) => cf.includeInPdf !== false && cf.value !== "" && cf.value !== undefined && cf.value !== null)
           .map((cf) => `<tr><th style="width:32%">${esc(cf.label)}</th><td>${esc(cf.type === "checkbox" ? (cf.value ? "Yes" : "No") : String(cf.value))}</td></tr>`)
           .join("")}
         </tbody></table>`
      : ""
  }

  ${
    data.symptoms.length > 0
      ? `<h2>Symptoms (${data.symptoms.length})</h2>
         <table>
           <thead><tr><th>Symptom</th><th>Severity</th><th>Frequency</th><th>First Noticed</th>${
             opts.includeNotes ? "<th>Notes</th>" : ""
           }</tr></thead>
           <tbody>
             ${data.symptoms
               .map(
                 (s) => `<tr>
                   <td><strong>${esc(s.data?.name)}</strong></td>
                   <td>${s.data?.severity ?? "—"}/10</td>
                   <td>${esc(s.data?.frequency || "—")}</td>
                   <td>${esc(s.entry_date ? formatIsoDateFriendly(s.entry_date) : s.date_text || "—")}</td>
                   ${opts.includeNotes ? `<td>${esc(s.data?.notes || "")}</td>` : ""}
                 </tr>`
               )
               .join("")}
           </tbody>
         </table>`
      : ""
  }

  ${
    chartSvg
      ? `<h2>Symptom Severity Trend</h2>
         <div class="meta">Entries: ${filteredDiary.length} &bull; Average: ${avgSev}/10 &bull; Worst: ${worstSev}/10 &bull; Flare days: ${flareDays} (red dots)</div>
         ${chartSvg}`
      : ""
  }

  ${
    filteredVisits.length > 0
      ? `<h2>Visit Log</h2>
         <table>
           <thead><tr><th>Date</th><th>Provider</th><th>Reason / Findings</th><th>Plan / Next Steps</th></tr></thead>
           <tbody>
             ${filteredVisits
               .map(
                 (v) => `<tr>
                   <td>${esc(formatIsoDateFriendly(v.date))}</td>
                   <td><strong>${esc(v.doctor)}</strong>${v.specialty ? `<br/>${esc(v.specialty)}` : ""}${v.facility ? `<br/>${esc(v.facility)}` : ""}</td>
                   <td>${esc(v.reason || "")}${v.summary ? `<br/>${esc(v.summary)}` : ""}</td>
                   <td>${esc(v.plan || "—")}</td>
                 </tr>`
               )
               .join("")}
           </tbody>
         </table>`
      : ""
  }

  ${
    filteredTreatments.length > 0
      ? `<h2>Treatments Tried</h2>
         <table>
           <thead><tr><th>Treatment</th><th>Type</th><th>Dates</th><th>Result</th>${
             opts.includeNotes ? "<th>Notes</th>" : ""
           }</tr></thead>
           <tbody>
             ${filteredTreatments
               .map(
                 (t) => `<tr>
                   <td><strong>${esc(t.data?.name)}</strong>${t.data?.how_used ? `<br/>${esc(t.data.how_used)}` : ""}</td>
                   <td>${esc(t.data?.treatment_type || "—")}</td>
                   <td>${esc(t.entry_date ? formatIsoDateFriendly(t.entry_date) : t.date_text || "—")}${
                     t.data?.end_date ? ` – ${esc(formatIsoDateFriendly(t.data.end_date))}` : ""
                   }</td>
                   <td><strong>${esc(t.data?.result || "—")}</strong></td>
                   ${opts.includeNotes ? `<td>${esc(t.data?.notes || "")}</td>` : ""}
                 </tr>`
               )
               .join("")}
           </tbody>
         </table>`
      : ""
  }

  ${
    filteredTests.length > 0 || filteredLabs.length > 0
      ? `<h2>Tests &amp; Flagged Lab Results</h2>
         ${
           filteredTests.length > 0
             ? `<table>
                  <thead><tr><th>Test</th><th>Status</th><th>Date</th><th>Result Summary</th></tr></thead>
                  <tbody>
                    ${filteredTests
                      .map(
                        (t) => `<tr>
                          <td><strong>${esc(t.data?.test_type || t.data?.name)}</strong></td>
                          <td>${esc(t.data?.status || "—")}</td>
                          <td>${esc(t.entry_date ? formatIsoDateFriendly(t.entry_date) : t.date_text || "—")}</td>
                          <td>${esc(t.data?.result_summary || "—")}</td>
                        </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>`
             : ""
         }
         ${
           filteredLabs.length > 0
             ? `<table>
                  <thead><tr><th>Date</th><th>Lab</th><th>Flagged Test</th><th>Value</th><th>Ref</th></tr></thead>
                  <tbody>
                    ${filteredLabs
                      .map(
                        (l) => `<tr>
                          <td>${esc(formatIsoDateFriendly(l.reportDate))}</td>
                          <td>${esc(l.labName)}</td>
                          <td><strong>${esc(l.testName)}</strong></td>
                          <td class="flag">${esc(l.value)} (${esc(l.flag)})</td>
                          <td>${esc(l.ref || "—")}</td>
                        </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>`
             : ""
         }`
      : ""
  }

  ${
    data.specialists.length > 0
      ? `<h2>Specialists &amp; Referrals</h2>
         <table>
           <thead><tr><th>Doctor / Role</th><th>Status</th><th>Outcome / Plan</th></tr></thead>
           <tbody>
             ${data.specialists
               .map(
                 (s) => `<tr>
                   <td><strong>${esc(s.name)}</strong> (${esc(s.role)})</td>
                   <td>${esc(s.status)}</td>
                   <td>${esc(s.outcome || "—")}</td>
                 </tr>`
               )
               .join("")}
           </tbody>
         </table>`
      : ""
  }

  <div class="grid2">
    <div>
      ${
        visibleConditions.length > 0
          ? `<h2>Conditions Under Consideration</h2>
             <ul>
               ${visibleConditions
                 .map(
                   (c) =>
                     `<li><strong>${esc(c.condition_name)}</strong> — ${esc(c.status)}${
                       opts.includeNotes && c.notes ? `: ${esc(c.notes)}` : ""
                     }</li>`
                 )
                 .join("")}
             </ul>`
          : ""
      }
      ${
        data.familyHistory.length > 0
          ? `<h2>Family History</h2>
             <ul>
               ${data.familyHistory
                 .map(
                   (f) =>
                     `<li><strong>${esc(f.data?.relative)}</strong>: ${esc(f.data?.condition)}${
                       f.data?.age_at_diagnosis ? ` (age ${esc(String(f.data.age_at_diagnosis))})` : ""
                     }</li>`
                 )
                 .join("")}
             </ul>`
          : ""
      }
    </div>
    <div>
      ${
        data.medications.length > 0
          ? `<h2>Current Medications</h2>
             <ul>${data.medications
               .map((m) => `<li><strong>${esc(m.name)}</strong> ${esc(m.dose || "")} ${esc(m.schedule || "")}</li>`)
               .join("")}</ul>`
          : ""
      }
      ${
        data.allergies.length > 0
          ? `<h2>Allergies</h2><p>${esc(data.allergies.join(", "))}</p>`
          : ""
      }
    </div>
  </div>

  ${
    data.upcomingAppointments.length > 0
      ? `<h2>Upcoming Appointments</h2>
         <ul>${data.upcomingAppointments
           .map(
             (a) =>
               `<li><strong>${esc(formatIsoDateFriendly(a.date))}</strong> — ${esc(a.title)}${
                 a.doctor ? ` (${esc(a.doctor)})` : ""
               }${a.location ? ` at ${esc(a.location)}` : ""}</li>`
           )
           .join("")}</ul>`
      : ""
  }

  ${
    data.openQuestions.length > 0
      ? `<h2>Open Questions for Doctor</h2>
         <ul>${data.openQuestions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>`
      : ""
  }

  ${
    opts.includePhotos && data.photoUrls && data.photoUrls.length > 0
      ? `<h2>Selected Photos</h2>
         <div class="photos">
           ${data.photoUrls
             .map(
               (p) =>
                 `<div class="photo-card"><img src="${esc(p.url)}" alt="${esc(p.area || "Photo")}" /><div class="meta">${esc(
                   p.date ? formatIsoDateFriendly(p.date) : ""
                 )} ${esc(p.area || "")} ${esc(p.note || "")}</div></div>`
             )
             .join("")}
         </div>`
      : ""
  }

  <div class="footer">
    <span>Generated by SecureLifeHub &bull; Patient-maintained case summary</span>
    <span>${esc(generated)}</span>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`

  const win = window.open("", "_blank", "width=900,height=1050")
  if (!win) return
  win.document.open()
  win.document.write(html)
  win.document.close()
}
