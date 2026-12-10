var $c4811b5d36a88851$exports = {};
const $c4811b5d36a88851$var$sp = new URLSearchParams(window.location.search);
const $c4811b5d36a88851$var$returnTabId = $c4811b5d36a88851$var$sp.get("tabId") ? parseInt($c4811b5d36a88851$var$sp.get("tabId"), 10) : null;
const $c4811b5d36a88851$var$returnWindowId = $c4811b5d36a88851$var$sp.get("windowId") ? parseInt($c4811b5d36a88851$var$sp.get("windowId"), 10) : null;
const $c4811b5d36a88851$var$titleEl = document.getElementById("u-title");
const $c4811b5d36a88851$var$subtitleEl = document.getElementById("u-subtitle");
const $c4811b5d36a88851$var$emailWrap = document.getElementById("u-email-wrap");
const $c4811b5d36a88851$var$emailInput = document.getElementById("u-email");
const $c4811b5d36a88851$var$passwordInput = document.getElementById("u-password");
const $c4811b5d36a88851$var$errorEl = document.getElementById("u-error");
const $c4811b5d36a88851$var$submitBtn = document.getElementById("u-submit");
const $c4811b5d36a88851$var$cancelBtn = document.getElementById("u-cancel");
const $c4811b5d36a88851$var$form = document.getElementById("u-form");
let $c4811b5d36a88851$var$mode = "unlock"; // "unlock" | "signin"
function $c4811b5d36a88851$var$sendBg(msg) {
    return new Promise((resolve)=>{
        chrome.runtime.sendMessage(msg, (resp)=>{
            if (chrome.runtime.lastError) resolve({
                ok: false,
                error: chrome.runtime.lastError.message
            });
            else resolve(resp || {
                ok: false,
                error: "No response"
            });
        });
    });
}
async function $c4811b5d36a88851$var$init() {
    const st = await $c4811b5d36a88851$var$sendBg({
        type: "GET_AUTH_STATE"
    });
    if (st?.status === "authenticated") {
        await $c4811b5d36a88851$var$notifyReturnTabAndClose();
        return;
    }
    if (st?.status === "locked" && st.email) {
        $c4811b5d36a88851$var$mode = "unlock";
        $c4811b5d36a88851$var$titleEl.textContent = "Unlock SecureLifeHub";
        $c4811b5d36a88851$var$subtitleEl.textContent = st.email;
        $c4811b5d36a88851$var$emailWrap.classList.add("hidden");
        $c4811b5d36a88851$var$passwordInput.focus();
    } else {
        $c4811b5d36a88851$var$mode = "signin";
        $c4811b5d36a88851$var$titleEl.textContent = "Sign in to SecureLifeHub";
        $c4811b5d36a88851$var$subtitleEl.textContent = "Trusted SecureLifeHub extension window";
        $c4811b5d36a88851$var$emailWrap.classList.remove("hidden");
        $c4811b5d36a88851$var$emailInput.required = true;
        if (st?.rememberedEmail) {
            $c4811b5d36a88851$var$emailInput.value = st.rememberedEmail;
            $c4811b5d36a88851$var$passwordInput.focus();
        } else $c4811b5d36a88851$var$emailInput.focus();
    }
}
async function $c4811b5d36a88851$var$notifyReturnTabAndClose() {
    if ($c4811b5d36a88851$var$returnWindowId) try {
        await chrome.windows.update($c4811b5d36a88851$var$returnWindowId, {
            focused: true
        });
    } catch  {}
    if ($c4811b5d36a88851$var$returnTabId) {
        try {
            await chrome.tabs.update($c4811b5d36a88851$var$returnTabId, {
                active: true
            });
        } catch  {}
        try {
            chrome.tabs.sendMessage($c4811b5d36a88851$var$returnTabId, {
                action: "SLH_UNLOCKED_REOPEN"
            }, ()=>{
                // ignore if tab navigated away
                chrome.runtime.lastError;
            });
        } catch  {}
    }
    window.close();
}
$c4811b5d36a88851$var$form.addEventListener("submit", async (e)=>{
    e.preventDefault();
    $c4811b5d36a88851$var$errorEl.classList.add("hidden");
    $c4811b5d36a88851$var$submitBtn.disabled = true;
    $c4811b5d36a88851$var$submitBtn.textContent = $c4811b5d36a88851$var$mode === "unlock" ? "Unlocking..." : "Signing in...";
    const resp = $c4811b5d36a88851$var$mode === "unlock" ? await $c4811b5d36a88851$var$sendBg({
        type: "UNLOCK",
        password: $c4811b5d36a88851$var$passwordInput.value
    }) : await $c4811b5d36a88851$var$sendBg({
        type: "SIGN_IN",
        email: $c4811b5d36a88851$var$emailInput.value,
        password: $c4811b5d36a88851$var$passwordInput.value
    });
    $c4811b5d36a88851$var$submitBtn.disabled = false;
    $c4811b5d36a88851$var$submitBtn.textContent = "Unlock & Return to Page";
    $c4811b5d36a88851$var$passwordInput.value = "";
    if (!resp?.ok) {
        $c4811b5d36a88851$var$errorEl.textContent = resp?.error || "Could not unlock.";
        $c4811b5d36a88851$var$errorEl.classList.remove("hidden");
        $c4811b5d36a88851$var$passwordInput.focus();
        return;
    }
    await $c4811b5d36a88851$var$notifyReturnTabAndClose();
});
$c4811b5d36a88851$var$cancelBtn.addEventListener("click", ()=>window.close());
$c4811b5d36a88851$var$init();


