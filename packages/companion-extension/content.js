/* eslint-env browser, webextensions */
(function () {
  function detectStartContext() {
    try {
      if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
        if (location.hash && location.hash.includes('/start')) {
          const q = location.hash.split('?')[1] || '';
          const params = new URLSearchParams(q);
          const windowId = params.get('windowId');
          const serverPort = params.get('serverPort');
          if (windowId) {
            chrome.runtime.sendMessage({
              type: 'SET_WINDOW_CONTEXT',
              windowId: Number(windowId),
              serverPort: Number(serverPort || 49156),
            });
          }
        }
      }
    } catch {
      // ignore
    }
  }

  function setNativeValue(el, value) {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', {bubbles: true}));
    el.dispatchEvent(new Event('change', {bubbles: true}));
  }

  async function simulateTypeText(el, text, delayMs = 55) {
    el.focus();
    setNativeValue(el, '');
    let acc = '';
    for (const ch of text) {
      acc += ch;
      el.dispatchEvent(new KeyboardEvent('keydown', {key: ch, bubbles: true}));
      setNativeValue(el, acc);
      el.dispatchEvent(new KeyboardEvent('keyup', {key: ch, bubbles: true}));
      await new Promise(r => setTimeout(r, Math.max(15, delayMs + Math.random() * 25)));
    }
  }

  function fillCredentials(account, simulate = false) {
    if (!account) return false;
    const passInput = document.querySelector('input[type="password"]');
    const userInput =
      document.querySelector('input[autocomplete="username"]') ||
      document.querySelector('input[type="email"]') ||
      document.querySelector(
        'input[name*="user" i], input[name*="login" i], input[name*="email" i], input[name*="account" i]',
      ) ||
      document.querySelector('input[type="text"]');

    let filled = false;
    if (userInput && account.username) {
      if (simulate) simulateTypeText(userInput, account.username);
      else setNativeValue(userInput, account.username);
      filled = true;
    }
    if (passInput && account.password) {
      if (simulate) simulateTypeText(passInput, account.password);
      else setNativeValue(passInput, account.password);
      filled = true;
    }
    return filled;
  }

  function fillOtp(code) {
    if (!code) return false;
    const otpInput =
      document.querySelector('input[autocomplete="one-time-code"]') ||
      document.querySelector('input[name*="otp" i], input[name*="code" i], input[name*="totp" i], input[name*="2fa" i]') ||
      document.activeElement;
    if (otpInput && (otpInput.tagName === 'INPUT' || otpInput.tagName === 'TEXTAREA')) {
      setNativeValue(otpInput, code);
      return true;
    }
    return false;
  }

  function applyMediaPolicy(policy) {
    if (!policy) return;
    if (policy.abortMedia) {
      document.querySelectorAll('video, audio').forEach(media => {
        media.pause();
        media.autoplay = false;
        media.preload = 'none';
      });
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'FILL_CREDENTIALS') {
      const ok = fillCredentials(message.account, !!message.simulate);
      sendResponse({ok});
      return true;
    }
    if (message?.type === 'FILL_OTP') {
      const ok = fillOtp(message.code);
      sendResponse({ok});
      return true;
    }
    if (message?.type === 'SIMULATE_PASTE') {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
        simulateTypeText(el, message.text || '', message.delayMs || 55).then(() => sendResponse({ok: true}));
        return true;
      }
      sendResponse({ok: false});
      return true;
    }
    return false;
  });

  // Alt+Shift+V simulated typing from clipboard
  window.addEventListener('keydown', async e => {
    if (e.altKey && e.shiftKey && (e.key === 'V' || e.key === 'v')) {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
        try {
          const text = await navigator.clipboard.readText();
          if (text) {
            e.preventDefault();
            simulateTypeText(el, text, 55);
          }
        } catch {
          // clipboard permission denied
        }
      }
    }
  });

  detectStartContext();
  chrome.storage.local.get(['policy'], data => {
    if (data?.policy) applyMediaPolicy(data.policy);
  });
})();
