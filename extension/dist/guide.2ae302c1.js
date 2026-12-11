// Single shared source of truth for the Chrome Extension Guide.
// Imported by BOTH the Next.js Web App (Help Modal) and the Extension's offline guide.html
// so they can never disagree. Fictional examples only (shop.example, retail.bank.example).
const $1f08b61a1471cd8e$export$73d3456805d86cb3 = "v2.4.0";
const $1f08b61a1471cd8e$export$6124b5d75f7a17dc = "SecureLifeHub Chrome Extension Guide";
const $1f08b61a1471cd8e$export$f51554dc9730e2f8 = "Everything you need to install, sign in once, lock, autofill logins, copy Financial Cards at checkout, lower egress with session caching, jump to SecureLifeHub sections, print or save as PDF, and troubleshoot common issues.";
const $1f08b61a1471cd8e$export$b25d279eb4424706 = [
    {
        id: "ext-what-it-is",
        shortLabel: "What It Is",
        title: "1. What It Is & Who Can Use It",
        accent: "blue",
        paragraphs: [
            "The SecureLifeHub Chrome Extension is a desktop browser companion for Chrome (and Chromium browsers like Edge or Brave). It connects directly to your SecureLifeHub account so you can fill saved logins, view checkout-ready Financial Cards, and open any SecureLifeHub app right from your toolbar."
        ],
        bullets: [
            "Who can use it: Any signed-in SecureLifeHub user. Each tab respects App Access Control \u2014 you need Vault access to view or autofill passwords, Financial Cards access for the Cards tab, and app-level access for items in the Sections tab.",
            "What it can do: Search and browse your Vault & Cards from a fast session cache, click-to-fill login forms on websites, copy sensitive fields with automatic clipboard clearing, and sign in once across the extension and website.",
            "What it can't do: It never auto-submits forms, never saves your SLH password to disk, never runs on Android or iPhone mobile Chrome (use Quick Fill on phones instead), and never lets you access another user's Vault or apps you don't have permission for."
        ]
    },
    {
        id: "ext-install-update",
        shortLabel: "Install & Update",
        title: "2. Installing & Updating",
        accent: "blue",
        subBlocks: [
            {
                heading: "First-time install on Chrome",
                ordered: true,
                items: [
                    "In SecureLifeHub, open Settings \u2192 Chrome Extension and click Download Extension (requires sign-in).",
                    "Unzip SLH-Extension-v2.4.0.zip into a permanent folder you won't accidentally delete (for example Documents\\SLH-Extension).",
                    "Open chrome://extensions in Chrome's address bar.",
                    "Turn ON Developer mode (switch in the top-right corner).",
                    "Click Load unpacked (top-left) and select the unzipped folder (the one containing manifest.json).",
                    "Click Chrome's puzzle icon (\uD83E\uDDE9) in the toolbar and click the Pin icon next to SecureLifeHub.",
                    "Click the pinned SLH icon and sign in with your SLH email and login password (or sign in on the website to sign in the extension automatically)."
                ]
            },
            {
                heading: "Updating later",
                ordered: true,
                items: [
                    "Download the latest zip from Settings \u2192 Chrome Extension and unzip it, replacing the files in your existing extension folder.",
                    "Open chrome://extensions and click the Reload (\u21BB) icon on the SecureLifeHub card.",
                    "Open the extension popup and confirm the new version badge (v2.4.0) appears in the top header."
                ]
            },
            {
                heading: "Installing on another computer",
                ordered: false,
                items: [
                    "Sign in to SecureLifeHub on the other computer, go to Settings \u2192 Chrome Extension, click Download Extension, and repeat the first-time install steps above. No secrets or passwords are inside the zip."
                ]
            }
        ]
    },
    {
        id: "ext-prod-vs-local",
        shortLabel: "Production vs Local Dev",
        title: "3. Production vs Local Dev",
        accent: "amber",
        paragraphs: [
            "In Extension Settings (\u2699\uFE0F), the Web App Address chooses which SecureLifeHub website opens when you click App \u2197, any item in the Sections tab, or a sign-in handoff link \u2014 and which exact website origin is trusted for automatic website-to-extension sign-in."
        ],
        bullets: [
            "Production (Netlify \u2014 https://securelifehub.netlify.app): Your live website. Works any time on any computer, with no dev server needed. Shows new features only after a deploy.",
            "Local Dev (http://localhost:3005): Your local test copy. Works only on the PC where npm run dev is currently running.",
            "How to switch: Open the extension \u2192 click \u2699\uFE0F \u2192 under Web App Address, click Production (Netlify) or Local Dev (localhost:3005), or enter a custom URL and click Save.",
            "What the green button & header badge mean: The active preset button turns green with a check mark (\u2713), and the status line always reads Currently using: Production (Netlify), Local Dev (localhost:3005), or Custom address. The popup header also displays a small Production (green), Local (amber), or Custom (gray) badge.",
            "Which features depend on it: App \u2197, Sections links, one-time sign-in handoff, and automatic website-to-extension sign-in all use this exact address. Your Vault and Cards tabs talk directly to Supabase, so they work under either setting."
        ],
        warning: "Important: Both addresses share the same Supabase database, so adding, editing, or deleting records on Local Dev changes your real data. However, data stored only in the browser (such as local-only caches or AG Tracker browser storage) is kept separately by Chrome for each website address."
    },
    {
        id: "ext-sign-in",
        shortLabel: "Signing In",
        title: "4. Signing In (Sign In Once)",
        accent: "blue",
        bullets: [
            "Email & login password: Sign in using your SecureLifeHub email and login password.",
            "Remember my login on this device: Checked by default on both the web app and extension sign-in screens. Saves ONLY your email address on this device (never your password). Click Not you? Forget this device (or uncheck the box) to clear it immediately.",
            "Extension \u2192 Website (one-time handoff): When signed into the extension, clicking App \u2197 or any section creates a single-use, short-lived server handoff link so the website opens already signed in. If handoff fails, a red banner in the popup shows the exact HTTP status and reason.",
            "Website \u2192 Extension (automatic sign-in): When you sign in on your configured SecureLifeHub website, the website requests a single-use, short-lived token from the server and passes it to the extension on that exact origin only. The extension creates its own separate session in chrome.storage.session \u2014 no refresh tokens are shared and no password is sent. If the extension is already signed in as a different user, it asks for confirmation before switching.",
            "Two new settings: 'Sign in the extension automatically when I sign in on the website' (default ON) and 'When I sign out of the website, also lock the extension' (default OFF) \u2014 configurable in both Settings \u2192 Chrome Extension and Extension Settings."
        ]
    },
    {
        id: "ext-lock-unlock",
        shortLabel: "Locking & Unlocking",
        title: "5. Locking & Unlocking",
        accent: "emerald",
        paragraphs: [
            "Your lock state and session are stored strictly in Chrome's chrome.storage.session, so normal Chrome background restarts (every ~30 seconds) never lock you out."
        ],
        bullets: [
            "Clearer header badges: The popup header shows \u25CF Ext: Unlocked (which refers to the extension only \u2014 hover for details) alongside Web: Signed in, Web: Signed out, or Web: Closed so you can see both states at a glance.",
            "Lock button (\uD83D\uDD12): In the top-right of the popup header. Locks immediately and clears the in-memory Vault/Cards session caches.",
            "Lock after idle: Set in Extension Settings (\u2699\uFE0F): Never while browser is open, 5, 15, 30 (default), or 60 minutes. Active browsing keeps your session alive; it only locks after you are genuinely idle for the chosen time.",
            "Lock when my computer locks: Enabled by default (uses chrome.idle). Locking your PC screen locks the extension right away.",
            "Website sign-out lock (optional): Off by default. Turn on 'When I sign out of the website, also lock the extension' if you want signing out of the web app to also lock the extension.",
            "Unlocking from a login page: If you click the SLH icon in a website's login field while locked, click Unlock SecureLifeHub. A small, trusted SLH window opens (never inside the website's page). Enter your SLH login password \u2014 Chrome returns to your login tab and reopens matching logins automatically with no second click."
        ]
    },
    {
        id: "ext-vault-tab",
        shortLabel: "Vault Tab & Caching",
        title: "6. Vault Tab & Low-Egress Session Cache",
        accent: "blue",
        bullets: [
            "Fast session cache (zero background polling): After unlock, the extension loads your light Vault index (id, title, username, website, folder, favorite, updated time \u2014 zero passwords or notes) ONCE into chrome.storage.session (memory only, never written to disk). Reopening the popup reads from this cache with zero network requests.",
            "Delta refresh: When you click \u21BB / Sync now \u2014 or when the cache is older than your refresh window (15 minutes by default) \u2014 the extension asks Supabase ONLY for rows changed since the last sync (updated_at) and prunes deleted or archived items.",
            "Search & Current Site Matches: Search locally with zero network requests. Matching logins for your active tab appear at the top.",
            "Recent logins & A\u2013Z strip: Your 5 most recently used logins stay pinned above the A\u2013Z list. Tap or drag along the vertical # A\u2013Z strip on the right edge to jump fast.",
            "Opening a login: Passwords are never cached \u2014 they load as a single-item request only when you open or fill a login. Reveal auto-hides after 15 seconds; Copy clears the clipboard after 30 seconds."
        ]
    },
    {
        id: "ext-cards-tab",
        shortLabel: "Cards Tab",
        title: "7. Cards Tab",
        accent: "blue",
        bullets: [
            "Cached light list: Shows each card's nickname, card type badge, expiry date (for example Exp 08/28), and a red EXPIRED badge if past due. Cached in chrome.storage.session with delta refresh \u2014 never stores card numbers or CVVs in the cache. An A\u2013Z strip appears when you have 8 or more cards.",
            "Checkout order: Tapping a card loads that card's details on demand in checkout order: Name on Card, Card Number, Expiry Date, Security Code (CVV), and Billing ZIP / Address (if saved), each with its own Copy button.",
            "Masking & timers: Card Number and CVV stay masked until Reveal (auto-hides after 15 seconds). Copying any card field clears your clipboard after 30 seconds."
        ]
    },
    {
        id: "ext-sections-tab",
        shortLabel: "Sections Tab",
        title: "8. Sections Tab",
        accent: "blue",
        paragraphs: [
            "Mirrors your Dashboard layout with Core Apps and Quick Tools, showing only the apps your account has access to."
        ],
        bullets: [
            "Merged apps: Click Menu (N) \u25BE on parent apps (Vault, Budget Manager, Business, Goals, Travel, Sticky Notes) to open merged apps directly.",
            "Social Security & Medicare sections: Expand its Menu dropdown to jump straight to Today, My Benefits, Deposit Log, Medicare, Paperwork, Correspondence Log, Contacts, Websites & Links, or Tools.",
            "One-click signed-in open: Clicking any section opens your configured Web App Address already signed in via the one-time handoff route."
        ]
    },
    {
        id: "ext-autofill",
        shortLabel: "Autofill on Websites",
        title: "9. Autofill on Websites",
        accent: "purple",
        bullets: [
            "Click-only icon: A small SLH icon appears inside detected username and password fields (isolated inside a Shadow DOM). Nothing is filled until you click an entry.",
            "Never auto-submits: After filling, you always click the site's Sign In button yourself.",
            "Local matching (zero egress per click): Clicking the SLH icon matches the site against your session-cached light list locally \u2014 no Supabase query per page or click. The password is fetched only for the single login you choose.",
            "Multi-step logins: Supported \u2014 click the SLH icon on step 1 to fill your username/email, then click it again on step 2 to fill your password.",
            "Smart domain matching: Matches by registrable domain, including subdomains (login.shop.example matches shop.example) and multiple comma-separated addresses on one login.",
            "Search my vault: If nothing matches automatically, type in the inline Search my vault box. Picking a different-domain login shows an amber Domain differs warning and requires clicking Fill Anyway.",
            "Never show on this site: Hide the icon on any specific domain from the popover footer or Extension Settings.",
            "Security warnings: Blocks cross-origin iframes automatically, and on insecure http:// pages (except localhost) displays a warning requiring you to tick Allow filling on this HTTP page before filling."
        ],
        whatYoullSee: "You visit https://retail.bank.example, click the SLH icon in the User ID box, and see your matching login instantly from the local session cache (or an inline Search box if it's saved under shop.example). Click the entry \u2014 only that single password is fetched, User ID and Password fill in, and the form waits for you to click Sign On."
    },
    {
        id: "ext-website-url",
        shortLabel: "Adding Website Addresses",
        title: "10. Adding the Right Website Address to a Login",
        accent: "blue",
        subBlocks: [
            {
                heading: "How to save single or multiple addresses",
                ordered: true,
                items: [
                    "Open the actual page where the login form appears and copy the address from your browser's address bar (for example https://shop.example).",
                    "If a site redirects sign-in to a different domain (such as a store card whose sign-on lives at retail.bank.example), enter several addresses separated by commas: https://shop.example, retail.bank.example. (A reminder 'Separate several addresses with commas.' appears right under the Website field.)",
                    "Autofill matches ANY of the comma-separated addresses.",
                    "Open / Launch uses the FIRST address by default, and shows a small chooser (\u25BE in the extension, or extra address links in the web Vault drawer) whenever there are multiple addresses so you can open any of them."
                ]
            }
        ]
    },
    {
        id: "ext-settings",
        shortLabel: "Extension Settings",
        title: "11. Extension Settings (\u2699\uFE0F)",
        accent: "blue",
        bullets: [
            "Lock & Idle Security: Lock after idle (Never while open, 5, 15, 30, 60 min), Lock when my computer locks, Sign in automatically from website (default ON), and Also lock when I sign out of website (default OFF).",
            "Vault Cache & Sync: Shows 'Last synced: X min ago \xb7 N items', a Sync now button for immediate delta refresh, and the cache refresh window (default 15 minutes).",
            "Autofill Field Icon: Turn the in-field SLH icon on or off globally.",
            "Web App Address: Switch between Production (Netlify), Local Dev (localhost:3005), or a custom URL.",
            "Tabs Order & Opening Tab: Reorder Vault, Cards, and Sections with \u2191 / \u2193 and pick which tab opens first.",
            "Sections Order & Visibility: Reorder sections or Hide / Show apps you don't use often.",
            "Reset to Default & Ignored Sites: Restore default layout/settings or manage ignored domains."
        ]
    },
    {
        id: "ext-privacy",
        shortLabel: "Privacy & Safety",
        title: "12. Privacy & Safety",
        accent: "emerald",
        bullets: [
            "What's stored on disk: Only non-secret preferences (tab/section order, web address, lock timeout, ignored hosts) and \u2014 if Remember my login is checked \u2014 your email address.",
            "Where your session & light cache live: Strictly in chrome.storage.session (in-memory browser session). Both disappear automatically when Chrome closes, and caches are explicitly wiped on Lock and Sign Out.",
            "No saved or logged passwords: Your SLH password is never saved, never cached, and never logged. Vault secrets and card numbers are never cached in session storage and are fetched only when you open or fill a single item.",
            "Why Chrome asks for access to all websites: So the extension can detect login forms on whichever site you visit. Matching happens locally against your session cache \u2014 your browsing history is never sent to Supabase.",
            "On a shared computer: Uncheck Remember my login on this device (or click Forget this device), click Sign Out in Extension Settings when done, and close Chrome.",
            "Removing the extension: Open chrome://extensions and click Remove on SecureLifeHub."
        ]
    },
    {
        id: "ext-troubleshooting",
        shortLabel: "Troubleshooting",
        title: "13. Troubleshooting",
        accent: "rose",
        bullets: [
            "The SLH icon doesn't appear: Confirm Autofill Field Icon is ON in Extension Settings, the site isn't in Ignored Sites, and the form isn't inside a cross-origin iframe. You can always open the toolbar popup, pick the login, and click Fill on Page.",
            "'Extension is locked' message: Click Unlock SecureLifeHub right inside the popover to open the trusted unlock window, type your SLH login password, and matching logins reopen automatically.",
            "Web app asks me to sign in again: Check the red Auto sign-in failed banner in the popup for the exact HTTP status and reason. On Production (Netlify), ensure SUPABASE_SERVICE_ROLE_KEY is set in Netlify's Environment Variables and the site was redeployed after adding it.",
            "Wrong version after an update: Run npm run package inside extension/ (or extract the new zip over your extension folder), then open chrome://extensions and click Reload (\u21BB).",
            "localhost:3005 can't connect: Your local dev server isn't running. Start npm run dev on that PC or switch back to Production (Netlify) in Extension Settings.",
            "Login doesn't match the site: Use Search my vault in the popover, then edit that Vault record to add the sign-on domain after a comma (e.g. https://shop.example, retail.bank.example).",
            "Offline guide & printing: Click \uD83D\uDCD6 Full Extension Guide (available even when signed out or offline) and use Print / Save as PDF to print or export a clean white-background PDF."
        ]
    },
    {
        id: "ext-phone",
        shortLabel: "Phones (Quick Fill)",
        title: "14. Phones (Android & iPhone)",
        accent: "cyan",
        paragraphs: [
            "Standard Android Chrome and iPhone Safari/Chrome do not support desktop Chrome extensions. Instead, open SecureLifeHub on your phone, go to Vault, and tap the blue Quick Fill (Mobile) button at the top:"
        ],
        bullets: [
            "Search for your login and tap it (only that one record is loaded).",
            "Use the large buttons to Copy Username, Copy Password (masked, 15s Reveal, 30s clipboard clear), and Open Site.",
            "Future option: A dedicated native Android/iPhone autofill app ('Fill from SLH' directly at phone login screens) is a possible future project."
        ]
    }
];


function $6c737ec78b635e12$var$escapeHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function $6c737ec78b635e12$var$formatBullet(text) {
    const s = String(text || "");
    const colonIdx = s.indexOf(":");
    if (colonIdx > 0 && colonIdx < 48) return `<strong>${$6c737ec78b635e12$var$escapeHtml(s.slice(0, colonIdx + 1))}</strong>${$6c737ec78b635e12$var$escapeHtml(s.slice(colonIdx + 1))}`;
    return $6c737ec78b635e12$var$escapeHtml(s);
}
const $6c737ec78b635e12$var$root = document.getElementById("guide-root");
const $6c737ec78b635e12$var$printedDate = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric"
});
$6c737ec78b635e12$var$root.innerHTML = `
  <div class="print-header">
    <h1>${$6c737ec78b635e12$var$escapeHtml((0, $1f08b61a1471cd8e$export$6124b5d75f7a17dc))}</h1>
    <div class="meta">Version ${$6c737ec78b635e12$var$escapeHtml((0, $1f08b61a1471cd8e$export$73d3456805d86cb3))} \u{2022} Printed ${$6c737ec78b635e12$var$escapeHtml($6c737ec78b635e12$var$printedDate)} \u{2022} SecureLifeHub (Offline Guide)</div>
    <p>${$6c737ec78b635e12$var$escapeHtml((0, $1f08b61a1471cd8e$export$f51554dc9730e2f8))}</p>
  </div>

  <div id="guide-top" class="hero">
    <div class="hero-top">
      <div>
        <h1>${$6c737ec78b635e12$var$escapeHtml((0, $1f08b61a1471cd8e$export$6124b5d75f7a17dc))}<span class="badge">${$6c737ec78b635e12$var$escapeHtml((0, $1f08b61a1471cd8e$export$73d3456805d86cb3))}</span></h1>
      </div>
      <button type="button" id="btn-print-guide" class="print-btn">\u{1F5A8}\u{FE0F} Print / Save as PDF</button>
    </div>
    <p>${$6c737ec78b635e12$var$escapeHtml((0, $1f08b61a1471cd8e$export$f51554dc9730e2f8))}</p>
    <p style="font-size:11px;color:#93c5fd;margin-top:6px;">Available offline directly inside the extension \u{2014} no sign-in required.</p>
  </div>

  <div class="toc-box">
    <div class="toc-label">Table of Contents</div>
    <div class="toc-pills">
      ${(0, $1f08b61a1471cd8e$export$b25d279eb4424706).map((s)=>`<button type="button" class="toc-pill" data-jump="${$6c737ec78b635e12$var$escapeHtml(s.id)}">${$6c737ec78b635e12$var$escapeHtml(s.shortLabel)}</button>`).join("")}
    </div>
    <ol class="toc-print">
      ${(0, $1f08b61a1471cd8e$export$b25d279eb4424706).map((s)=>`<li>${$6c737ec78b635e12$var$escapeHtml(s.title)}</li>`).join("")}
    </ol>
  </div>

  ${(0, $1f08b61a1471cd8e$export$b25d279eb4424706).map((sec)=>{
    const paras = (sec.paragraphs || []).map((p)=>`<p>${$6c737ec78b635e12$var$escapeHtml(p)}</p>`).join("");
    const bullets = sec.bullets && sec.bullets.length > 0 ? `<ul>${sec.bullets.map((b)=>`<li>${$6c737ec78b635e12$var$formatBullet(b)}</li>`).join("")}</ul>` : "";
    const subs = (sec.subBlocks || []).map((blk)=>{
        const tag = blk.ordered ? "ol" : "ul";
        return `<div class="sub-h">${$6c737ec78b635e12$var$escapeHtml(blk.heading)}</div><${tag}>${blk.items.map((it)=>`<li>${$6c737ec78b635e12$var$escapeHtml(it)}</li>`).join("")}</${tag}>`;
    }).join("");
    const warn = sec.warning ? `<div class="warn-box">${$6c737ec78b635e12$var$escapeHtml(sec.warning)}</div>` : "";
    const see = sec.whatYoullSee ? `<div class="see-box"><span class="see-lbl">What you'll see</span>${$6c737ec78b635e12$var$escapeHtml(sec.whatYoullSee)}</div>` : "";
    return `
      <section id="${$6c737ec78b635e12$var$escapeHtml(sec.id)}" class="guide-sec">
        <div class="sec-head">
          <h2>${$6c737ec78b635e12$var$escapeHtml(sec.title)}</h2>
          <button type="button" class="top-btn" data-jump="guide-top">\u{2191} Top</button>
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
document.getElementById("btn-print-guide")?.addEventListener("click", ()=>{
    window.print();
});
$6c737ec78b635e12$var$root.querySelectorAll("[data-jump]").forEach((btn)=>{
    btn.addEventListener("click", ()=>{
        const id = btn.getAttribute("data-jump");
        const target = id ? document.getElementById(id) : null;
        if (target) target.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    });
});


