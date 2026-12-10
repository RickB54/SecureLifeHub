const sp = new URLSearchParams(window.location.search);
const returnTabId = sp.get("tabId") ? parseInt(sp.get("tabId"), 10) : null;
const returnWindowId = sp.get("windowId") ? parseInt(sp.get("windowId"), 10) : null;

const titleEl = document.getElementById("u-title");
const subtitleEl = document.getElementById("u-subtitle");
const emailWrap = document.getElementById("u-email-wrap");
const emailInput = document.getElementById("u-email");
const passwordInput = document.getElementById("u-password");
const errorEl = document.getElementById("u-error");
const submitBtn = document.getElementById("u-submit");
const cancelBtn = document.getElementById("u-cancel");
const form = document.getElementById("u-form");

let mode = "unlock"; // "unlock" | "signin"

function sendBg(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (resp) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(resp || { ok: false, error: "No response" });
    });
  });
}

async function init() {
  const st = await sendBg({ type: "GET_AUTH_STATE" });
  if (st?.status === "authenticated") {
    await notifyReturnTabAndClose();
    return;
  }
  if (st?.status === "locked" && st.email) {
    mode = "unlock";
    titleEl.textContent = "Unlock SecureLifeHub";
    subtitleEl.textContent = st.email;
    emailWrap.classList.add("hidden");
    passwordInput.focus();
  } else {
    mode = "signin";
    titleEl.textContent = "Sign in to SecureLifeHub";
    subtitleEl.textContent = "Trusted SecureLifeHub extension window";
    emailWrap.classList.remove("hidden");
    emailInput.required = true;
    if (st?.rememberedEmail) {
      emailInput.value = st.rememberedEmail;
      passwordInput.focus();
    } else {
      emailInput.focus();
    }
  }
}

async function notifyReturnTabAndClose() {
  if (returnWindowId) {
    try { await chrome.windows.update(returnWindowId, { focused: true }); } catch {}
  }
  if (returnTabId) {
    try { await chrome.tabs.update(returnTabId, { active: true }); } catch {}
    try {
      chrome.tabs.sendMessage(returnTabId, { action: "SLH_UNLOCKED_REOPEN" }, () => {
        // ignore if tab navigated away
        void chrome.runtime.lastError;
      });
    } catch {}
  }
  window.close();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorEl.classList.add("hidden");
  submitBtn.disabled = true;
  submitBtn.textContent = mode === "unlock" ? "Unlocking..." : "Signing in...";

  const resp =
    mode === "unlock"
      ? await sendBg({ type: "UNLOCK", password: passwordInput.value })
      : await sendBg({ type: "SIGN_IN", email: emailInput.value, password: passwordInput.value });

  submitBtn.disabled = false;
  submitBtn.textContent = "Unlock & Return to Page";
  passwordInput.value = "";

  if (!resp?.ok) {
    errorEl.textContent = resp?.error || "Could not unlock.";
    errorEl.classList.remove("hidden");
    passwordInput.focus();
    return;
  }

  await notifyReturnTabAndClose();
});

cancelBtn.addEventListener("click", () => window.close());

init();
