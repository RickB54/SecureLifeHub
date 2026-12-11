(() => {

      var $parcel$global = globalThis;
    
var $parcel$modules = {};
var $parcel$inits = {};

var parcelRequire = $parcel$global["parcelRequirecf85"];

if (parcelRequire == null) {
  parcelRequire = function(id) {
    if (id in $parcel$modules) {
      return $parcel$modules[id].exports;
    }
    if (id in $parcel$inits) {
      var init = $parcel$inits[id];
      delete $parcel$inits[id];
      var module = {id: id, exports: {}};
      $parcel$modules[id] = module;
      init.call(module.exports, module, module.exports);
      return module.exports;
    }
    var err = new Error("Cannot find module '" + id + "'");
    err.code = 'MODULE_NOT_FOUND';
    throw err;
  };

  parcelRequire.register = function register(id, init) {
    $parcel$inits[id] = init;
  };

  $parcel$global["parcelRequirecf85"] = parcelRequire;
}

var parcelRegister = parcelRequire.register;
parcelRegister("4YzMb", function(module, exports) {
// SecureLifeHub Content Script v2.0.0
// - Shadow DOM isolated icon & popover (immune to site CSS)
// - Click-only fill (never auto-fills, never auto-submits)
// - On-demand domain query only when clicked (minimal egress)
// - Blocks cross-origin iframes; warns clearly on non-HTTPS pages
// - Zero credential logging, zero web-app session sync
(function() {
    "use strict";
    const SETTINGS_LOCAL_KEY = "slh_ext_settings_v2";
    const HOSTNAME = (window.location.hostname || "").replace(/^www\./, "").toLowerCase();
    // 1. Never run on SLH's own web app
    if (!HOSTNAME || HOSTNAME.includes("securelifehub.netlify.app") || HOSTNAME === "localhost" && window.location.port === "3005") return;
    // 2. Block cross-origin iframes (allow top window and same-origin iframes only)
    function isCrossOriginFrame() {
        if (window.top === window) return false;
        try {
            return window.top.location.origin !== window.location.origin;
        } catch  {
            return true;
        }
    }
    if (isCrossOriginFrame()) return;
    let autofillEnabled = true;
    let siteIgnored = false;
    const decoratedInputs = new Map(); // input -> { hostEl, shadow, btn, fieldType, cleanup }
    let activePopover = null; // { hostEl, targetInput }
    let lastClickedInput = null;
    let scanScheduled = false;
    function sendBg(message) {
        return new Promise((resolve)=>{
            try {
                chrome.runtime.sendMessage(message, (resp)=>{
                    if (chrome.runtime.lastError) resolve({
                        ok: false,
                        status: "error",
                        error: chrome.runtime.lastError.message
                    });
                    else resolve(resp || {
                        ok: false,
                        status: "error"
                    });
                });
            } catch  {
                resolve({
                    ok: false,
                    status: "error"
                });
            }
        });
    }
    function isVisible(el) {
        if (!el || !el.isConnected) return false;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
        const rect = el.getBoundingClientRect();
        return rect.width >= 40 && rect.height >= 16;
    }
    function isCandidateUsername(el) {
        if (!el || el.disabled || el.readOnly) return false;
        const type = (el.type || "text").toLowerCase();
        if (![
            "text",
            "email",
            "tel",
            ""
        ].includes(type)) return false;
        if (!isVisible(el)) return false;
        const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
        if (ac.includes("username") || ac === "email") return true;
        if (type === "email") return true;
        const meta = [
            el.name || "",
            el.id || "",
            el.placeholder || "",
            el.getAttribute("aria-label") || "",
            el.getAttribute("data-testid") || ""
        ].join(" ").toLowerCase();
        return /\b(user|username|email|e-mail|login|userid|account|identifier)\b/.test(meta);
    }
    function findFormPairs() {
        const allInputs = Array.from(document.querySelectorAll("input"));
        const passwords = allInputs.filter((i)=>(i.type || "").toLowerCase() === "password" && !i.disabled && !i.readOnly && isVisible(i));
        const targets = new Map(); // input -> 'password' | 'username'
        for (const pw of passwords){
            targets.set(pw, "password");
            // Find paired username input in the same form first, otherwise preceding visible text/email input
            const scope = pw.form ? Array.from(pw.form.querySelectorAll("input")) : allInputs;
            const idx = scope.indexOf(pw);
            let pairedUser = null;
            for(let i = idx - 1; i >= 0; i--){
                const cand = scope[i];
                const t = (cand.type || "text").toLowerCase();
                if ([
                    "text",
                    "email",
                    "tel",
                    ""
                ].includes(t) && !cand.disabled && !cand.readOnly && isVisible(cand)) {
                    pairedUser = cand;
                    break;
                }
            }
            if (pairedUser && !targets.has(pairedUser)) targets.set(pairedUser, "username");
        }
        // Multi-step login (step 1: username/email field without a password field on screen yet)
        if (passwords.length === 0) {
            for (const inp of allInputs)if (isCandidateUsername(inp) && !targets.has(inp)) {
                // Only decorate if inside a form or explicitly marked autocomplete="username" / email login
                const ac = (inp.getAttribute("autocomplete") || "").toLowerCase();
                if (inp.form || ac.includes("username") || inp.type === "email") targets.set(inp, "username");
            }
        }
        return targets;
    }
    function positionHostOverInput(input, hostEl) {
        if (!input.isConnected || !isVisible(input)) {
            hostEl.style.display = "none";
            return;
        }
        const rect = input.getBoundingClientRect();
        const size = Math.min(22, Math.max(16, Math.round(rect.height - 8)));
        hostEl.style.display = "block";
        hostEl.style.position = "fixed";
        hostEl.style.top = `${Math.round(rect.top + (rect.height - size) / 2)}px`;
        hostEl.style.left = `${Math.round(rect.right - size - 8)}px`;
        hostEl.style.width = `${size}px`;
        hostEl.style.height = `${size}px`;
        hostEl.style.zIndex = "2147483645";
    }
    function repositionAll() {
        for (const [input, entry] of decoratedInputs.entries())if (!input.isConnected) {
            entry.cleanup();
            decoratedInputs.delete(input);
        } else positionHostOverInput(input, entry.hostEl);
        if (activePopover && !activePopover.targetInput.isConnected) closePopover();
    }
    function attachIcon(input, fieldType) {
        if (decoratedInputs.has(input)) return;
        const hostEl = document.createElement("div");
        hostEl.setAttribute("data-slh-shadow-host", "icon");
        hostEl.style.cssText = "position:fixed;z-index:2147483645;pointer-events:auto;";
        const shadow = hostEl.attachShadow({
            mode: "closed"
        });
        const iconUrl = chrome.runtime.getURL("icons/icon.png");
        const style = document.createElement("style");
        style.textContent = `
      button {
        all: unset;
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 5px;
        cursor: pointer;
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(96, 165, 250, 0.65);
        box-shadow: 0 1px 4px rgba(0,0,0,0.4);
        transition: transform 0.12s ease, border-color 0.12s ease;
      }
      button:hover {
        transform: scale(1.08);
        border-color: #93c5fd;
      }
      img {
        width: 80%;
        height: 80%;
        object-fit: contain;
        border-radius: 3px;
        display: block;
      }
    `;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.title = "SecureLifeHub: Click to choose login";
        btn.setAttribute("aria-label", "SecureLifeHub autofill");
        const img = document.createElement("img");
        img.src = iconUrl;
        img.alt = "SLH";
        btn.appendChild(img);
        shadow.appendChild(style);
        shadow.appendChild(btn);
        document.documentElement.appendChild(hostEl);
        positionHostOverInput(input, hostEl);
        const onClick = (e)=>{
            e.preventDefault();
            e.stopPropagation();
            openPopoverForInput(input);
        };
        btn.addEventListener("click", onClick);
        const cleanup = ()=>{
            btn.removeEventListener("click", onClick);
            hostEl.remove();
        };
        decoratedInputs.set(input, {
            hostEl: hostEl,
            shadow: shadow,
            btn: btn,
            fieldType: fieldType,
            cleanup: cleanup
        });
    }
    function removeAllIcons() {
        closePopover();
        for (const entry of decoratedInputs.values())entry.cleanup();
        decoratedInputs.clear();
    }
    function closePopover() {
        if (activePopover) {
            activePopover.hostEl.remove();
            activePopover = null;
        }
    }
    function escapeHtml(str) {
        return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    // Framework-safe input filler (React, Angular, Vue, vanilla). NEVER submits form.
    function setNativeValue(el, value) {
        if (!el || value === undefined || value === null) return;
        el.focus();
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
        if (setter) setter.call(el, value);
        else el.value = value;
        el.dispatchEvent(new Event("input", {
            bubbles: true
        }));
        el.dispatchEvent(new Event("change", {
            bubbles: true
        }));
        el.dispatchEvent(new Event("blur", {
            bubbles: true
        }));
        el.focus();
    }
    function fillFormAround(targetInput, username, password) {
        const scope = targetInput?.form ? Array.from(targetInput.form.querySelectorAll("input")) : Array.from(document.querySelectorAll("input"));
        const pwInput = (targetInput?.type || "").toLowerCase() === "password" ? targetInput : scope.find((i)=>(i.type || "").toLowerCase() === "password" && !i.disabled && !i.readOnly && isVisible(i));
        let userInput = null;
        if (targetInput && (targetInput.type || "").toLowerCase() !== "password" && isVisible(targetInput)) userInput = targetInput;
        else if (pwInput) {
            const idx = scope.indexOf(pwInput);
            for(let i = idx - 1; i >= 0; i--){
                const cand = scope[i];
                const t = (cand.type || "text").toLowerCase();
                if ([
                    "text",
                    "email",
                    "tel",
                    ""
                ].includes(t) && !cand.disabled && !cand.readOnly && isVisible(cand)) {
                    userInput = cand;
                    break;
                }
            }
        } else userInput = scope.find((i)=>isCandidateUsername(i));
        let filled = false;
        if (userInput && username) {
            setNativeValue(userInput, username);
            filled = true;
        }
        if (pwInput && password) {
            setNativeValue(pwInput, password);
            filled = true;
        }
        return filled;
    }
    async function openPopoverForInput(targetInput) {
        if (activePopover && activePopover.targetInput === targetInput) {
            closePopover();
            return;
        }
        closePopover();
        lastClickedInput = targetInput;
        const rect = targetInput.getBoundingClientRect();
        const hostEl = document.createElement("div");
        hostEl.setAttribute("data-slh-shadow-host", "popover");
        const popWidth = 280;
        const left = Math.max(8, Math.min(window.innerWidth - popWidth - 8, rect.right - popWidth));
        const top = Math.min(window.innerHeight - 240, rect.bottom + 6);
        hostEl.style.cssText = `position:fixed;left:${Math.round(left)}px;top:${Math.round(top)}px;width:${popWidth}px;z-index:2147483647;`;
        const shadow = hostEl.attachShadow({
            mode: "closed"
        });
        const style = document.createElement("style");
        style.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
      .card {
        background: #0f172a;
        color: #f1f5f9;
        border: 1px solid #334155;
        border-radius: 12px;
        box-shadow: 0 12px 32px rgba(0,0,0,0.55);
        overflow: hidden;
      }
      .hdr {
        padding: 8px 10px;
        background: #020617;
        border-bottom: 1px solid #1e293b;
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        font-weight: 800;
        color: #93c5fd;
      }
      .close {
        all: unset;
        cursor: pointer;
        color: #94a3b8;
        font-size: 13px;
        padding: 0 4px;
      }
      .close:hover { color: #fff; }
      .body { padding: 8px; max-height: 220px; overflow-y: auto; }
      .item {
        all: unset;
        box-sizing: border-box;
        width: 100%;
        display: block;
        padding: 7px 9px;
        margin-bottom: 4px;
        border-radius: 8px;
        background: #1e293b;
        border: 1px solid transparent;
        cursor: pointer;
      }
      .item:hover { border-color: #3b82f6; background: #1e3a5f; }
      .title { font-size: 12px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sub { font-size: 11px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .msg { font-size: 12px; color: #cbd5e1; line-height: 1.4; padding: 4px 2px; }
      .warn {
        padding: 7px 9px;
        margin-bottom: 8px;
        border-radius: 8px;
        background: rgba(245,158,11,0.16);
        border: 1px solid rgba(245,158,11,0.45);
        color: #fde68a;
        font-size: 11px;
        line-height: 1.35;
      }
      .btn {
        all: unset;
        box-sizing: border-box;
        display: inline-block;
        padding: 6px 10px;
        border-radius: 7px;
        background: #2563eb;
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        margin-top: 6px;
      }
      .ftr {
        padding: 6px 10px;
        border-top: 1px solid #1e293b;
        background: #020617;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .link {
        all: unset;
        font-size: 10px;
        color: #94a3b8;
        cursor: pointer;
      }
      .link:hover { color: #fda4af; }
    `;
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML = `
      <div class="hdr">
        <span>SecureLifeHub \xb7 ${escapeHtml(HOSTNAME)}</span>
        <button type="button" class="close" aria-label="Close">\u{2715}</button>
      </div>
      <div class="body"><div class="msg">Checking matching logins...</div></div>
      <div class="ftr">
        <button type="button" class="link" id="slh-never">Never show on this site</button>
        <button type="button" class="link" id="slh-open-app" style="color:#93c5fd;">Open SLH \u{2197}</button>
      </div>
    `;
        shadow.appendChild(style);
        shadow.appendChild(card);
        document.documentElement.appendChild(hostEl);
        activePopover = {
            hostEl: hostEl,
            targetInput: targetInput
        };
        card.querySelector(".close").addEventListener("click", closePopover);
        card.querySelector("#slh-open-app").addEventListener("click", ()=>{
            sendBg({
                type: "OPEN_WEB_APP"
            });
            closePopover();
        });
        card.querySelector("#slh-never").addEventListener("click", async ()=>{
            await sendBg({
                type: "IGNORE_HOST",
                hostname: HOSTNAME
            });
            siteIgnored = true;
            removeAllIcons();
        });
        const body = card.querySelector(".body");
        const isInsecureHttp = window.location.protocol !== "https:" && HOSTNAME !== "localhost" && HOSTNAME !== "127.0.0.1";
        const resp = await sendBg({
            type: "GET_SITE_LOGINS",
            hostname: HOSTNAME
        });
        if (!resp?.ok) {
            if (resp?.status === "signed_out") {
                body.innerHTML = `<div class="msg">You are signed out of SecureLifeHub.</div>
          <button type="button" class="btn" id="slh-unlock-btn" style="width:100%;text-align:center;">Sign In (Trusted SLH Window)</button>`;
                body.querySelector("#slh-unlock-btn")?.addEventListener("click", ()=>{
                    sendBg({
                        type: "OPEN_UNLOCK_WINDOW"
                    });
                });
            } else if (resp?.status === "locked") {
                body.innerHTML = `<div class="msg">SecureLifeHub is locked. Unlock in a trusted SLH window to see matching logins.</div>
          <button type="button" class="btn" id="slh-unlock-btn" style="width:100%;text-align:center;">\u{1F512} Unlock SecureLifeHub</button>`;
                body.querySelector("#slh-unlock-btn")?.addEventListener("click", ()=>{
                    sendBg({
                        type: "OPEN_UNLOCK_WINDOW"
                    });
                });
            } else if (resp?.status === "must_change_password") body.innerHTML = `<div class="msg">You must set a new password in the SecureLifeHub web app first.</div>`;
            else if (resp?.status === "no_access") body.innerHTML = `<div class="msg">Your account does not have access to Password Vault.</div>`;
            else body.innerHTML = `<div class="msg">Could not load logins (${escapeHtml(resp?.error || "offline")}).</div>`;
            return;
        }
        const items = resp.items || [];
        if (items.length === 0) {
            body.innerHTML = `
        <div class="msg" style="margin-bottom:6px;">No saved logins match <strong>${escapeHtml(HOSTNAME)}</strong>.</div>
        <input id="slh-vault-q" type="search" placeholder="Search my vault (e.g. Best Buy)..."
          style="width:100%;padding:6px 8px;border-radius:7px;border:1px solid #334155;background:#020617;color:#fff;font-size:11px;outline:none;margin-bottom:6px;" />
        <div id="slh-search-results"></div>
      `;
            const qInput = body.querySelector("#slh-vault-q");
            const resBox = body.querySelector("#slh-search-results");
            let searchTimer = null;
            const renderSearchResults = (found)=>{
                resBox.innerHTML = "";
                if (!found || found.length === 0) {
                    resBox.innerHTML = `<div class="msg" style="color:#64748b;">No matching logins found.</div>`;
                    return;
                }
                for (const item of found){
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "item";
                    btn.innerHTML = `<div class="title">${escapeHtml(item.title)}</div><div class="sub">${escapeHtml(item.username || item.website || "")}</div>`;
                    btn.addEventListener("click", ()=>{
                        // Clear warning that domain differs before filling
                        resBox.innerHTML = `
              <div class="warn">
                \u{26A0}\u{FE0F} <strong>Domain differs:</strong> This login is saved for <strong>${escapeHtml(item.website || "(no website)")}</strong>, not <strong>${escapeHtml(HOSTNAME)}</strong>. Only fill if you trust this sign-on page.
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn" id="slh-confirm-mismatch" style="flex:1;text-align:center;">Fill Anyway</button>
                <button type="button" class="btn" id="slh-cancel-mismatch" style="background:#334155;">Back</button>
              </div>
            `;
                        resBox.querySelector("#slh-confirm-mismatch")?.addEventListener("click", async ()=>{
                            const secretResp = await sendBg({
                                type: "GET_LOGIN_SECRET",
                                id: item.id
                            });
                            if (secretResp?.ok && secretResp.item) fillFormAround(targetInput, secretResp.item.username || "", secretResp.item.password || "");
                            closePopover();
                        });
                        resBox.querySelector("#slh-cancel-mismatch")?.addEventListener("click", ()=>{
                            renderSearchResults(found);
                        });
                    });
                    resBox.appendChild(btn);
                }
            };
            qInput?.addEventListener("input", ()=>{
                const val = qInput.value.trim();
                if (searchTimer) clearTimeout(searchTimer);
                if (val.length < 2) {
                    resBox.innerHTML = "";
                    return;
                }
                resBox.innerHTML = `<div class="msg" style="color:#94a3b8;">Searching vault...</div>`;
                searchTimer = setTimeout(async ()=>{
                    const sr = await sendBg({
                        type: "SEARCH_VAULT_LOGINS",
                        query: val
                    });
                    if (sr?.ok) renderSearchResults(sr.items || []);
                    else resBox.innerHTML = `<div class="msg" style="color:#fda4af;">Search unavailable.</div>`;
                }, 250);
            });
            setTimeout(()=>qInput?.focus(), 30);
            return;
        }
        body.innerHTML = "";
        let httpConfirmed = !isInsecureHttp;
        if (isInsecureHttp) {
            const warn = document.createElement("div");
            warn.className = "warn";
            warn.innerHTML = `\u{26A0}\u{FE0F} <strong>Insecure HTTP page.</strong> Filling passwords on non-HTTPS sites is risky.
        <label style="display:flex;align-items:center;gap:5px;margin-top:5px;cursor:pointer;">
          <input type="checkbox" id="slh-http-ok" /> Allow filling on this HTTP page
        </label>`;
            warn.querySelector("#slh-http-ok").addEventListener("change", (e)=>{
                httpConfirmed = e.target.checked;
            });
            body.appendChild(warn);
        }
        for (const item of items){
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "item";
            btn.innerHTML = `<div class="title">${escapeHtml(item.title)}</div><div class="sub">${escapeHtml(item.username || item.website)}</div>`;
            btn.addEventListener("click", async ()=>{
                if (!httpConfirmed) {
                    body.querySelector(".warn")?.scrollIntoView();
                    return;
                }
                btn.disabled = true;
                const secretResp = await sendBg({
                    type: "GET_LOGIN_SECRET",
                    id: item.id
                });
                if (secretResp?.ok && secretResp.item) {
                    const { username: username, password: password } = secretResp.item;
                    fillFormAround(targetInput, username || "", password || "");
                }
                closePopover();
            });
            body.appendChild(btn);
        }
    }
    function scanPage() {
        scanScheduled = false;
        if (!autofillEnabled || siteIgnored) {
            removeAllIcons();
            return;
        }
        const targets = findFormPairs();
        // Remove icons for inputs no longer in DOM
        for (const [inp, entry] of decoratedInputs.entries())if (!inp.isConnected || !targets.has(inp)) {
            entry.cleanup();
            decoratedInputs.delete(inp);
        }
        for (const [inp, fieldType] of targets.entries())attachIcon(inp, fieldType);
        repositionAll();
    }
    function scheduleScan() {
        if (scanScheduled) return;
        scanScheduled = true;
        requestAnimationFrame(scanPage);
    }
    // Close popover on outside click or Escape
    document.addEventListener("mousedown", (e)=>{
        if (!activePopover) return;
        const path = e.composedPath ? e.composedPath() : [];
        if (path.includes(activePopover.hostEl)) return;
        for (const entry of decoratedInputs.values()){
            if (path.includes(entry.hostEl)) return;
        }
        closePopover();
    });
    document.addEventListener("keydown", (e)=>{
        if (e.key === "Escape") closePopover();
    });
    window.addEventListener("scroll", repositionAll, true);
    window.addEventListener("resize", repositionAll);
    // Listen for manual fill from Popup & auto-reopen after trusted Unlock window completes
    chrome.runtime.onMessage.addListener((req, _sender, sendResponse)=>{
        if (req?.action === "SLH_FILL_CREDENTIALS") {
            const ok = fillFormAround(null, req.username || "", req.password || "");
            sendResponse({
                ok: ok
            });
            return true;
        }
        if (req?.action === "SLH_UNLOCKED_REOPEN") {
            const target = (lastClickedInput && lastClickedInput.isConnected ? lastClickedInput : null) || Array.from(decoratedInputs.keys()).find((i)=>i.isConnected) || null;
            if (target) {
                closePopover();
                openPopoverForInput(target);
            }
            sendResponse({
                ok: Boolean(target)
            });
            return true;
        }
        if (req?.action === "SLH_QUERY_WEB_AUTH_STATUS") {
            // Ask the page (only if this tab is the configured SLH web app origin) for its lightweight signed-in status
            let done = false;
            const onResp = (ev)=>{
                if (ev.source !== window || ev.origin !== window.location.origin) return;
                if (ev.data?.type === "SLH_WEB_STATUS_RESPONSE") {
                    done = true;
                    window.removeEventListener("message", onResp);
                    sendResponse({
                        signedIn: Boolean(ev.data.signedIn),
                        uid: ev.data.uid || null,
                        email: ev.data.email || null
                    });
                }
            };
            window.addEventListener("message", onResp);
            window.postMessage({
                type: "SLH_EXT_CHECK_WEB_STATUS"
            }, window.location.origin);
            setTimeout(()=>{
                if (!done) {
                    done = true;
                    window.removeEventListener("message", onResp);
                    sendResponse(null);
                }
            }, 650);
            return true;
        }
    });
    // Exact-origin Website -> Extension one-time sign-in bridge (top-level window only)
    if (window.top === window) chrome.runtime.sendMessage({
        type: "IS_CONFIGURED_WEB_APP_ORIGIN"
    }, (originResp)=>{
        if (chrome.runtime.lastError || !originResp?.ok || !originResp.match) return;
        // If extension is signed out (or different user) and auto-sign-in is enabled, notify web app
        if (originResp.autoSignInFromWeb && originResp.status !== "authenticated") window.postMessage({
            type: "SLH_EXT_NEEDS_SIGNIN"
        }, window.location.origin);
        window.addEventListener("message", (event)=>{
            if (event.source !== window || event.origin !== window.location.origin) return;
            const data = event.data;
            if (!data || typeof data !== "object") return;
            if (data.type === "SLH_WEB_AUTH_PING") chrome.runtime.sendMessage({
                type: "IS_CONFIGURED_WEB_APP_ORIGIN"
            }, (st)=>{
                if (chrome.runtime.lastError || !st?.ok || !st.match) return;
                if (!st.autoSignInFromWeb) return;
                if (st.status !== "authenticated" || data.uid && st.currentUserId && st.currentUserId !== data.uid) window.postMessage({
                    type: "SLH_EXT_NEEDS_SIGNIN"
                }, window.location.origin);
            });
            else if (data.type === "SLH_WEB_TO_EXT_TOKEN" && data.tokenHash && data.uid) chrome.runtime.sendMessage({
                type: "WEB_TO_EXT_SIGN_IN",
                tokenHash: data.tokenHash,
                uid: data.uid,
                email: data.email || ""
            });
            else if (data.type === "SLH_WEB_SIGNED_OUT") chrome.runtime.sendMessage({
                type: "WEB_SIGNED_OUT_LOCK"
            });
            else if (data.type === "SLH_WEB_EXT_PREFS_UPDATE") chrome.runtime.sendMessage({
                type: "WEB_EXT_PREFS_UPDATE",
                autoSignInFromWeb: data.autoSignInFromWeb,
                lockOnWebSignOut: data.lockOnWebSignOut
            });
        });
    });
    // Load extension's own settings (ON by default) and watch for live changes
    function applySettings(raw) {
        const cfg = raw || {};
        autofillEnabled = cfg.autofillEnabled !== false;
        const ignored = Array.isArray(cfg.ignoredHosts) ? cfg.ignoredHosts : [];
        siteIgnored = ignored.includes(HOSTNAME);
        if (!autofillEnabled || siteIgnored) removeAllIcons();
        else scheduleScan();
    }
    chrome.storage.local.get([
        SETTINGS_LOCAL_KEY
    ], (res)=>{
        applySettings(res?.[SETTINGS_LOCAL_KEY]);
    });
    chrome.storage.onChanged.addListener((changes, area)=>{
        if (area === "local" && changes[SETTINGS_LOCAL_KEY]) applySettings(changes[SETTINGS_LOCAL_KEY].newValue);
    });
    // SPA / dynamic form observer
    const observer = new MutationObserver(()=>{
        if (autofillEnabled && !siteIgnored) scheduleScan();
    });
    if (document.body) observer.observe(document.body, {
        childList: true,
        subtree: true
    });
})();

});


parcelRequire("4YzMb");
})();
