import {
  GUIDE_VERSION,
  GUIDE_TITLE,
  GUIDE_INTRO,
  GUIDE_SECTIONS,
} from "../../shared/chrome-extension-guide-data.js";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatBullet(text) {
  const s = String(text || "");
  const colonIdx = s.indexOf(":");
  if (colonIdx > 0 && colonIdx < 48) {
    return `<strong>${escapeHtml(s.slice(0, colonIdx + 1))}</strong>${escapeHtml(s.slice(colonIdx + 1))}`;
  }
  return escapeHtml(s);
}

const root = document.getElementById("guide-root");
const printedDate = new Date().toLocaleDateString(undefined, {
  year: "numeric",
  month: "long",
  day: "numeric",
});

root.innerHTML = `
  <div class="print-header">
    <h1>${escapeHtml(GUIDE_TITLE)}</h1>
    <div class="meta">Version ${escapeHtml(GUIDE_VERSION)} • Printed ${escapeHtml(printedDate)} • SecureLifeHub (Offline Guide)</div>
    <p>${escapeHtml(GUIDE_INTRO)}</p>
  </div>

  <div id="guide-top" class="hero">
    <div class="hero-top">
      <div>
        <h1>${escapeHtml(GUIDE_TITLE)}<span class="badge">${escapeHtml(GUIDE_VERSION)}</span></h1>
      </div>
      <button type="button" id="btn-print-guide" class="print-btn">🖨️ Print / Save as PDF</button>
    </div>
    <p>${escapeHtml(GUIDE_INTRO)}</p>
    <p style="font-size:11px;color:#93c5fd;margin-top:6px;">Available offline directly inside the extension — no sign-in required.</p>
  </div>

  <div class="toc-box">
    <div class="toc-label">Table of Contents</div>
    <div class="toc-pills">
      ${GUIDE_SECTIONS.map(
        (s) => `<button type="button" class="toc-pill" data-jump="${escapeHtml(s.id)}">${escapeHtml(s.shortLabel)}</button>`
      ).join("")}
    </div>
    <ol class="toc-print">
      ${GUIDE_SECTIONS.map((s) => `<li>${escapeHtml(s.title)}</li>`).join("")}
    </ol>
  </div>

  ${GUIDE_SECTIONS.map((sec) => {
    const paras = (sec.paragraphs || []).map((p) => `<p>${escapeHtml(p)}</p>`).join("");
    const bullets =
      sec.bullets && sec.bullets.length > 0
        ? `<ul>${sec.bullets.map((b) => `<li>${formatBullet(b)}</li>`).join("")}</ul>`
        : "";
    const subs = (sec.subBlocks || [])
      .map((blk) => {
        const tag = blk.ordered ? "ol" : "ul";
        return `<div class="sub-h">${escapeHtml(blk.heading)}</div><${tag}>${blk.items
          .map((it) => `<li>${escapeHtml(it)}</li>`)
          .join("")}</${tag}>`;
      })
      .join("");
    const warn = sec.warning ? `<div class="warn-box">${escapeHtml(sec.warning)}</div>` : "";
    const see = sec.whatYoullSee
      ? `<div class="see-box"><span class="see-lbl">What you'll see</span>${escapeHtml(sec.whatYoullSee)}</div>`
      : "";
    return `
      <section id="${escapeHtml(sec.id)}" class="guide-sec">
        <div class="sec-head">
          <h2>${escapeHtml(sec.title)}</h2>
          <button type="button" class="top-btn" data-jump="guide-top">↑ Top</button>
        </div>
        ${paras}
        ${bullets}
        ${subs}
        ${warn}
        ${see}
      </section>
    `;
  }).join("")}
`;

document.getElementById("btn-print-guide")?.addEventListener("click", () => {
  window.print();
});

root.querySelectorAll("[data-jump]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.getAttribute("data-jump");
    const target = id ? document.getElementById(id) : null;
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});
