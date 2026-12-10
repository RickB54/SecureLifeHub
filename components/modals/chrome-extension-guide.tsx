"use client"

import React from "react"
import {
  Globe,
  Shield,
  Lock,
  Key,
  CreditCard,
  LayoutGrid,
  Sparkles,
  Settings,
  AlertTriangle,
  Smartphone,
  Download,
  Server,
  LogIn,
  Link2,
  ArrowUp,
} from "lucide-react"

interface GuideTocItem {
  id: string
  label: string
}

const GUIDE_TOC: GuideTocItem[] = [
  { id: "ext-what-it-is", label: "What It Is" },
  { id: "ext-install-update", label: "Install & Update" },
  { id: "ext-prod-vs-local", label: "Production vs Local Dev" },
  { id: "ext-sign-in", label: "Signing In" },
  { id: "ext-lock-unlock", label: "Locking & Unlocking" },
  { id: "ext-vault-tab", label: "Vault Tab" },
  { id: "ext-cards-tab", label: "Cards Tab" },
  { id: "ext-sections-tab", label: "Sections Tab" },
  { id: "ext-autofill", label: "Autofill on Websites" },
  { id: "ext-website-url", label: "Adding Website Addresses" },
  { id: "ext-settings", label: "Extension Settings" },
  { id: "ext-privacy", label: "Privacy & Safety" },
  { id: "ext-troubleshooting", label: "Troubleshooting" },
  { id: "ext-phone", label: "Phones (Quick Fill)" },
]

function jumpToSection(id: string) {
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" })
  }
}

function SectionHeading({
  id,
  icon: Icon,
  title,
  accent = "text-blue-400",
}: {
  id: string
  icon: React.ComponentType<{ className?: string }>
  title: string
  accent?: string
}) {
  return (
    <div id={id} className="scroll-mt-4 flex items-center justify-between gap-2 pt-2">
      <h3 className={`text-sm sm:text-base font-black uppercase tracking-wide flex items-center gap-2 ${accent}`}>
        <Icon className="h-4 w-4 shrink-0" />
        <span>{title}</span>
      </h3>
      <button
        type="button"
        onClick={() => jumpToSection("ext-guide-top")}
        className="text-[10px] font-bold text-gray-500 hover:text-gray-200 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 shrink-0 cursor-pointer"
        aria-label="Back to top of guide"
      >
        <ArrowUp className="h-3 w-3" /> Top
      </button>
    </div>
  )
}

function WhatYoullSee({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-2.5 p-3 rounded-xl bg-black/35 border border-white/10 text-xs text-gray-300 leading-relaxed">
      <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300 block mb-1">
        What you&apos;ll see
      </span>
      {children}
    </div>
  )
}

export function ChromeExtensionGuide() {
  return (
    <div id="ext-guide-top" className="space-y-5 text-xs sm:text-sm text-gray-300 leading-relaxed">
      {/* Intro Banner */}
      <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/25 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-blue-300">
            SecureLifeHub Chrome Extension
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-500/20 text-blue-200 border border-blue-400/30">
            v2.3.0
          </span>
        </div>
        <p className="text-gray-200 text-xs sm:text-sm">
          Everything you need to install, sign in, lock, autofill logins, copy Financial Cards at checkout,
          jump to SecureLifeHub sections without signing in twice, and troubleshoot common issues.
        </p>
      </div>

      {/* Mini Table of Contents */}
      <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
        <div className="text-[10px] font-black uppercase tracking-widest text-gray-400">
          Jump to a topic
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GUIDE_TOC.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpToSection(item.id)}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-blue-500/20 border border-white/10 hover:border-blue-400/40 text-[11px] font-bold text-gray-200 hover:text-white transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. What it is & who can use it */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-what-it-is" icon={Globe} title="1. What It Is & Who Can Use It" />
        <p>
          The SecureLifeHub Chrome Extension is a desktop browser companion for Chrome (and Chromium browsers like Edge or Brave).
          It connects directly to your SecureLifeHub account so you can fill saved logins, view checkout-ready Financial Cards,
          and open any SecureLifeHub app right from your toolbar.
        </p>
        <ul className="list-disc pl-5 space-y-1 text-gray-300">
          <li>
            <strong>Who can use it:</strong> Any signed-in SecureLifeHub user. Each tab respects <strong>App Access Control</strong>:
            you need <strong>Vault</strong> access to view or autofill passwords, <strong>Financial Cards</strong> access for the Cards tab,
            and app-level access for items in the Sections tab.
          </li>
          <li>
            <strong>What it can do:</strong> Search and browse your Vault &amp; Cards, click-to-fill login forms on websites,
            copy sensitive fields with automatic clipboard clearing, and open the web app already signed in.
          </li>
          <li>
            <strong>What it can&apos;t do:</strong> It never auto-submits forms, never saves your SLH password to disk,
            never runs on Android or iPhone mobile Chrome (use <strong>Quick Fill</strong> on phones instead), and never lets you access
            another user&apos;s Vault or apps you don&apos;t have permission for.
          </li>
        </ul>
      </section>

      {/* 2. Installing & updating */}
      <section className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20 space-y-3">
        <SectionHeading id="ext-install-update" icon={Download} title="2. Installing & Updating" accent="text-blue-300" />
        <div>
          <div className="font-bold text-white mb-1">First-time install on Chrome</div>
          <ol className="list-decimal pl-5 space-y-1">
            <li>In SecureLifeHub, open <strong>Settings → Chrome Extension</strong> and click <strong>Download Extension</strong> (requires sign-in).</li>
            <li>Unzip <code>SLH-Extension-v2.3.0.zip</code> into a permanent folder you won&apos;t accidentally delete (for example <code>Documents\SLH-Extension</code>).</li>
            <li>Open <code>chrome://extensions</code> in Chrome&apos;s address bar.</li>
            <li>Turn ON <strong>Developer mode</strong> (switch in the top-right corner).</li>
            <li>Click <strong>Load unpacked</strong> (top-left) and select the unzipped folder (the one containing <code>manifest.json</code>).</li>
            <li>Click Chrome&apos;s puzzle icon (🧩) in the toolbar and click the <strong>Pin</strong> icon next to SecureLifeHub.</li>
            <li>Click the pinned SLH icon and sign in with your SLH email and login password.</li>
          </ol>
        </div>
        <div>
          <div className="font-bold text-emerald-300 mb-1">Updating later</div>
          <ol className="list-decimal pl-5 space-y-1">
            <li>Download the latest zip from <strong>Settings → Chrome Extension</strong> and unzip it, replacing the files in your existing extension folder.</li>
            <li>Open <code>chrome://extensions</code> and click the <strong>Reload (↻)</strong> icon on the SecureLifeHub card.</li>
            <li>Open the extension popup and confirm the new version badge (<strong>v2.3.0</strong>) appears in the top header.</li>
          </ol>
        </div>
        <div>
          <div className="font-bold text-white mb-1">Installing on another computer</div>
          <p>
            Sign in to SecureLifeHub on the other computer, go to <strong>Settings → Chrome Extension</strong>, click <strong>Download Extension</strong>,
            and repeat the first-time install steps above. (Or copy the zip file over and load it unpacked.) No secrets or passwords are inside the zip.
          </p>
        </div>
      </section>

      {/* 3. Production vs Local Dev */}
      <section className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2.5">
        <SectionHeading id="ext-prod-vs-local" icon={Server} title="3. Production vs Local Dev" accent="text-amber-300" />
        <p>
          In Extension Settings (⚙️), the <strong>Web App Address</strong> chooses which SecureLifeHub website opens when you click
          <strong> App ↗</strong>, any item in the <strong>Sections</strong> tab, or a sign-in handoff link.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
            <div className="font-black text-emerald-300 text-xs mb-1">Production (Netlify)</div>
            <div className="text-[11px] text-gray-200 mb-1"><code>https://securelifehub.netlify.app</code></div>
            <p className="text-xs text-gray-300">
              Your live website. Works any time on any computer, with no dev server needed. Shows new features only after a deploy.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
            <div className="font-black text-amber-300 text-xs mb-1">Local Dev (localhost:3005)</div>
            <div className="text-[11px] text-gray-200 mb-1"><code>http://localhost:3005</code></div>
            <p className="text-xs text-gray-300">
              Your local test copy. Works only on the PC where <code>npm run dev</code> is currently running.
            </p>
          </div>
        </div>
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-100">
          <strong>Important:</strong> Both addresses share the <strong>same Supabase database</strong>, so adding, editing, or deleting
          records on Local Dev changes your real data. However, data stored only in the browser (such as local-only caches or AG Tracker
          browser storage) is kept separately by Chrome for each website address.
        </div>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>How to switch:</strong> Open the extension → click <strong>⚙️</strong> → under <strong>Web App Address</strong>, click either <strong>Production (Netlify)</strong> or <strong>Local Dev (localhost:3005)</strong> (or enter a custom URL and click <strong>Save</strong>).</li>
          <li><strong>What the green button &amp; header badge mean:</strong> The active preset button turns <strong>green with a check mark (✓)</strong>, and the line below always says <em>Currently using: Production (Netlify)</em>, <em>Local Dev (localhost:3005)</em>, or <em>Custom address</em>. The popup header also displays a small <strong>Production</strong> (green), <strong>Local</strong> (amber), or <strong>Custom</strong> (gray) badge so you can tell without opening Settings.</li>
          <li><strong>Which features depend on it:</strong> Clicking <strong>App ↗</strong>, clicking any app or sub-section in <strong>Sections</strong>, and the one-time sign-in handoff route all use this address. Your Vault and Cards tabs talk directly to Supabase, so they work under either setting.</li>
        </ul>
      </section>

      {/* 4. Signing In */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-sign-in" icon={LogIn} title="4. Signing In" />
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Credentials:</strong> Sign in directly inside the extension using your SecureLifeHub <strong>email</strong> and <strong>login password</strong>.</li>
          <li>
            <strong>Remember my login on this device:</strong> Checked by default on both the web app and extension sign-in screens.
            It saves <strong>only your email address</strong> on this device (never your password) so you don&apos;t have to retype it next time.
            Click <strong>Not you? Forget this device</strong> (or uncheck the box) to remove the saved email immediately.
          </li>
          <li>
            <strong>Signing in once (Extension → Web App):</strong> Once you are signed into the extension, clicking <strong>App ↗</strong> or any item
            in <strong>Sections</strong> creates a single-use, short-lived sign-in handoff link on the server so the web app opens already signed in—no second login needed.
            <em> Note:</em> Signing into the website first does <strong>not</strong> sign in the extension automatically, because the extension keeps its own isolated session for security.
          </li>
          <li>
            <strong>If the web app asks you to sign in again:</strong> Check that your extension&apos;s <strong>Web App Address</strong> matches the site you expect
            (Production vs Local Dev) and that the server has <code>SUPABASE_SERVICE_ROLE_KEY</code> configured (see Troubleshooting below).
          </li>
        </ul>
      </section>

      {/* 5. Locking & Unlocking */}
      <section className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-2.5">
        <SectionHeading id="ext-lock-unlock" icon={Lock} title="5. Locking & Unlocking" accent="text-emerald-300" />
        <p>
          Your lock state and session are stored in Chrome&apos;s <code>chrome.storage.session</code>, so normal Chrome background restarts
          (every ~30 seconds) <strong>never</strong> lock you out.
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Lock button (🔒):</strong> In the top-right of the popup header. Locks immediately without signing out.</li>
          <li><strong>Lock after idle:</strong> Set in Extension Settings (⚙️): <strong>Never while browser is open</strong>, <strong>5</strong>, <strong>15</strong>, <strong>30 (default)</strong>, or <strong>60 minutes</strong>. Active browsing keeps your session alive; it only locks after you are genuinely idle for the chosen time.</li>
          <li><strong>Lock when my computer locks:</strong> Enabled by default (uses Chrome&apos;s <code>chrome.idle</code>). Locking your PC screen locks the extension right away.</li>
          <li><strong>Browser close:</strong> Closing Chrome completely always clears the session.</li>
          <li><strong>Status indicator:</strong> The popup header shows a green <strong>● Unlocked</strong> pill when unlocked; the lock screen shows an amber <strong>● Locked</strong> badge.</li>
          <li>
            <strong>Unlocking directly from a login page:</strong> If you click the SLH icon in a website&apos;s login field while locked,
            click <strong>Unlock SecureLifeHub</strong>. A small, trusted SLH window opens (never inside the website&apos;s page).
            Type your SLH login password—once unlocked, Chrome returns to your login tab and reopens the matching logins automatically with no second click.
          </li>
        </ul>
      </section>

      {/* 6. Vault Tab */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-vault-tab" icon={Key} title="6. Vault Tab" />
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Search &amp; Current Site Matches:</strong> Search by title, username, or website. When you&apos;re on a site with saved logins, matching entries appear at the very top.</li>
          <li><strong>Recent logins:</strong> Your <strong>5 most recently used</strong> logins stay pinned right above the A–Z list (with a <strong>Clear</strong> button that only clears the recent list, never your passwords).</li>
          <li><strong>A–Z strip:</strong> Tap or drag along the vertical <code># A–Z</code> strip on the right edge to jump instantly to any letter. Active letters highlight; empty letters dim.</li>
          <li><strong>Opening a login:</strong> Passwords load only when you open an item. Click <strong>Reveal</strong> to view (auto-hides after <strong>15 seconds</strong>), <strong>Copy</strong> to copy (clipboard clears after <strong>30 seconds</strong>), <strong>Fill on Page</strong> to fill the active tab, or <strong>Open ↗</strong> to launch the website.</li>
          <li><strong>On phones:</strong> Use the <strong>Quick Fill (Mobile)</strong> button at the top of the web app&apos;s Vault (see Phones section below).</li>
        </ul>
      </section>

      {/* 7. Cards Tab */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-cards-tab" icon={CreditCard} title="7. Cards Tab" />
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>List view:</strong> Shows each card&apos;s nickname, card type badge, expiry date (for example <code>Exp 08/28</code>), and a red <strong>EXPIRED</strong> badge if past due. An A–Z strip appears automatically when you have 8 or more cards.</li>
          <li><strong>Checkout order:</strong> Tapping a card loads that card&apos;s details on demand in checkout order: <strong>Name on Card</strong>, <strong>Card Number</strong>, <strong>Expiry Date</strong>, <strong>Security Code (CVV)</strong>, and <strong>Billing ZIP / Address</strong> (if saved), each with its own <strong>Copy</strong> button.</li>
          <li><strong>Masking &amp; timers:</strong> Card Number and CVV stay masked until you click <strong>Reveal</strong> (auto-hides after <strong>15 seconds</strong>). Copying any card field clears your clipboard automatically after <strong>30 seconds</strong>.</li>
        </ul>
      </section>

      {/* 8. Sections Tab */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-sections-tab" icon={LayoutGrid} title="8. Sections Tab" />
        <p>
          Mirrors your Dashboard layout with <strong>Core Apps</strong> and <strong>Quick Tools</strong>, showing only the apps your account has access to.
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Merged apps:</strong> Click <strong>Menu (N) ▾</strong> on parent apps (such as Vault, Budget Manager, Business, Goals, Travel, Sticky Notes) to open merged apps directly.</li>
          <li><strong>Social Security &amp; Medicare sections:</strong> Expand its Menu dropdown to jump straight to Today, My Benefits, Deposit Log, Medicare, Paperwork, Correspondence Log, Contacts, Websites &amp; Links, or Tools.</li>
          <li><strong>One-click signed-in open:</strong> Clicking a section opens your configured Web App Address already signed in via a one-time handoff link.</li>
        </ul>
      </section>

      {/* 9. Autofill on Websites */}
      <section className="p-4 rounded-2xl bg-purple-500/5 border border-purple-500/20 space-y-2.5">
        <SectionHeading id="ext-autofill" icon={Sparkles} title="9. Autofill on Websites" accent="text-purple-300" />
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>Click-only icon:</strong> A small SLH icon appears inside detected username and password fields (isolated inside a Shadow DOM so the website can&apos;t read it). Nothing is filled until you click an entry.</li>
          <li><strong>Never auto-submits:</strong> After filling, you always click the site&apos;s Sign In button yourself.</li>
          <li><strong>Multi-step logins:</strong> Supported—if a site asks for your email/username first and password on the next screen, click the SLH icon on step 1 to fill your username, then click it again on step 2 to fill your password.</li>
          <li><strong>Smart domain matching:</strong> Matches by registrable domain, including subdomains (for example <code>login.shop.example</code> matches <code>shop.example</code>) and multiple saved addresses on one login.</li>
          <li><strong>Search my vault:</strong> If a site uses a different sign-on domain and nothing matches automatically, type in the inline <strong>Search my vault</strong> box inside the popover. Choosing a different-domain login shows a clear amber <strong>Domain differs</strong> warning and asks you to click <strong>Fill Anyway</strong> before filling.</li>
          <li><strong>Never show on this site:</strong> Click <em>Never show on this site</em> at the bottom of the popover (or in Settings) to hide the icon on a specific domain. You can re-enable it anytime in Settings → Ignored Sites.</li>
          <li>
            <strong>Built-in security protections:</strong>
            <ul className="list-disc pl-5 mt-1 space-y-1 text-gray-300">
              <li><strong>Non-HTTPS warning:</strong> On insecure <code>http://</code> pages (except localhost), the popover shows an amber warning and requires you to tick <em>Allow filling on this HTTP page</em> before it will fill.</li>
              <li><strong>Cross-site frames blocked:</strong> The extension refuses to inject autofill icons into cross-origin iframes so embedded third-party frames cannot trick you into filling credentials.</li>
            </ul>
          </li>
        </ul>
        <WhatYoullSee>
          You visit <code>https://retail.bank.example</code>, click the SLH icon in the User ID box, and see your matching login (or an inline Search box if it&apos;s saved under <code>shop.example</code>). Click the entry—User ID and Password fill in, and the form waits for you to click Sign On.
        </WhatYoullSee>
      </section>

      {/* 10. Adding the right website address */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-website-url" icon={Link2} title="10. Adding the Right Website Address to a Login" />
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>Open the actual page where the <strong>login form</strong> appears and copy the address from your browser&apos;s address bar (for example <code>https://shop.example</code>).</li>
          <li>If the site redirects its sign-in page to a different domain (for example a store card whose sign-on lives at <code>retail.bank.example</code>), save <strong>both</strong> addresses separated by a comma: <code>https://shop.example, retail.bank.example</code>.</li>
          <li><strong>Which address Open / Launch uses:</strong> Always put your <strong>main sign-in URL first</strong>. Clicking <strong>Open ↗</strong> in the extension launches the first address in the list, while autofill matches <em>any</em> of the comma-separated domains.</li>
        </ol>
      </section>

      {/* 11. Extension Settings */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-settings" icon={Settings} title="11. Extension Settings (⚙️)" />
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Lock &amp; Idle Security:</strong> Choose <em>Lock after idle</em> (Never while open, 5, 15, 30, 60 min) and toggle <em>Lock when my computer locks</em>.</li>
          <li><strong>Autofill Field Icon:</strong> Turn the in-field SLH icon on or off globally.</li>
          <li><strong>Web App Address:</strong> Switch between <strong>Production (Netlify)</strong>, <strong>Local Dev (localhost:3005)</strong>, or a custom URL.</li>
          <li><strong>Tabs Order &amp; Opening Tab:</strong> Reorder <em>Vault</em>, <em>Cards</em>, and <em>Sections</em> with ↑ / ↓ and pick which tab opens first.</li>
          <li><strong>Sections Order &amp; Visibility:</strong> Reorder sections or click <strong>Hide / Show</strong> on apps you don&apos;t use often.</li>
          <li><strong>Reset to Default:</strong> Restores tab order, opening tab, section order, hidden sections, web app address, and lock defaults.</li>
          <li><strong>Ignored Sites:</strong> Pause or re-enable autofill for the current site or remove any ignored domain.</li>
        </ul>
      </section>

      {/* 12. Privacy & Safety */}
      <section className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
        <SectionHeading id="ext-privacy" icon={Shield} title="12. Privacy & Safety" accent="text-emerald-300" />
        <ul className="list-disc pl-5 space-y-1.5">
          <li><strong>What&apos;s stored on disk:</strong> Only non-secret preferences (tab/section order, web address, lock timeout, ignored hosts) and—if <em>Remember my login</em> is checked—your email address.</li>
          <li><strong>Where your session lives:</strong> Strictly in <code>chrome.storage.session</code> (in-memory browser session). It disappears automatically when Chrome closes.</li>
          <li><strong>No saved or logged passwords:</strong> Your SLH password is never saved, never cached, and never printed to the console. Vault secrets are fetched on demand only when you click an item.</li>
          <li><strong>Why Chrome asks for access to all websites:</strong> So the extension can detect login fields on whichever site you visit. It does <em>not</em> send your browsing history anywhere—it only queries Supabase for the current site&apos;s domain when you click the SLH icon.</li>
          <li><strong>On a shared computer:</strong> Uncheck <em>Remember my login on this device</em> (or click <em>Forget this device</em>), click <strong>Sign Out</strong> in Extension Settings when done, and close Chrome.</li>
          <li><strong>Removing the extension:</strong> Open <code>chrome://extensions</code> and click <strong>Remove</strong> on SecureLifeHub.</li>
        </ul>
      </section>

      {/* 13. Troubleshooting */}
      <section className="p-4 rounded-2xl bg-rose-500/5 border border-rose-500/20 space-y-2.5">
        <SectionHeading id="ext-troubleshooting" icon={AlertTriangle} title="13. Troubleshooting" accent="text-rose-300" />
        <div className="space-y-2">
          <div>
            <strong className="text-white">The SLH icon doesn&apos;t appear in a login field:</strong> Check that <em>Autofill Field Icon</em> is ON in Extension Settings, the site isn&apos;t in <em>Ignored Sites</em>, and the login form isn&apos;t inside a cross-origin iframe. You can always open the extension toolbar icon, select the login, and click <strong>Fill on Page</strong>.
          </div>
          <div>
            <strong className="text-white">&quot;Extension is locked&quot; message:</strong> Click <strong>Unlock SecureLifeHub</strong> right inside the popover to open the trusted unlock window, enter your SLH login password, and your matching logins will appear automatically.
          </div>
          <div>
            <strong className="text-white">The web app asks me to sign in again:</strong> Make sure you opened the web app from the extension (via <strong>App ↗</strong> or <strong>Sections</strong>), and check that the header badge (<strong>Production</strong> vs <strong>Local</strong>) matches the site you want.
          </div>
          <div>
            <strong className="text-white">Wrong version after an update:</strong> Make sure the updated zip was extracted over your extension folder (or run <code>npm run package</code> inside <code>extension/</code>), then open <code>chrome://extensions</code> and click <strong>Reload (↻)</strong>.
          </div>
          <div>
            <strong className="text-white">localhost:3005 can&apos;t connect:</strong> Your local dev server isn&apos;t running. Either start <code>npm run dev</code> on that PC, or switch the extension back to <strong>Production (Netlify)</strong> in Settings (⚙️).
          </div>
          <div>
            <strong className="text-white">Login doesn&apos;t match the site:</strong> Use <strong>Search my vault</strong> right in the popover (confirm the domain warning), then edit that Vault record to add the sign-on domain after a comma (e.g., <code>https://shop.example, retail.bank.example</code>).
          </div>
          <div>
            <strong className="text-white">Handoff error when opening the web app:</strong> One-time sign-in handoff requires the latest web app deployment and a valid server-side <code>SUPABASE_SERVICE_ROLE_KEY</code> environment variable in Netlify (or <code>.env.local</code> for Local Dev). If handoff isn&apos;t available, the page still opens so you can sign in normally.
          </div>
        </div>
      </section>

      {/* 14. Phones */}
      <section className="p-4 rounded-2xl bg-cyan-500/5 border border-cyan-500/20 space-y-2">
        <SectionHeading id="ext-phone" icon={Smartphone} title="14. Phones (Android & iPhone)" accent="text-cyan-300" />
        <p>
          Standard Android Chrome and iPhone Safari/Chrome do not support desktop Chrome extensions. Instead, open SecureLifeHub on your phone,
          go to <strong>Vault</strong>, and tap the blue <strong>Quick Fill (Mobile)</strong> button at the top:
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Search for your login and tap it (only that one record is loaded).</li>
          <li>Use the large buttons to <strong>Copy Username</strong>, <strong>Copy Password</strong> (masked, 15s Reveal, 30s clipboard clear), and <strong>Open Site</strong>.</li>
        </ul>
        <p className="text-xs text-gray-400 pt-1">
          <em>Future option:</em> A dedicated native Android/iPhone autofill app (&quot;Fill from SLH&quot; directly at phone login screens) is a possible future project.
        </p>
      </section>
    </div>
  )
}
