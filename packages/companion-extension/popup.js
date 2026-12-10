/* eslint-env browser, webextensions */
async function loadPopupState() {
  const data = await chrome.storage.local.get(['windowId', 'serverPort', 'account']);
  const winBadge = document.getElementById('winBadge');
  const accUser = document.getElementById('accUser');
  const otpCode = document.getElementById('otpCode');
  const otpCountdown = document.getElementById('otpCountdown');

  if (!data.windowId) {
    winBadge.textContent = '待初始化';
    return;
  }

  winBadge.textContent = `窗口 #${data.windowId}`;
  const serverPort = data.serverPort || 49156;
  accUser.textContent = data.account?.username || '未配置';

  try {
    const res = await fetch(`http://127.0.0.1:${serverPort}/window/totp?windowId=${data.windowId}`);
    if (res.ok) {
      const totp = await res.json();
      otpCode.textContent = totp.code || '------';
      otpCountdown.textContent = totp.remainingSeconds ? `${totp.remainingSeconds}s` : '-';
      window.__currentTotp = totp.code;
    }
  } catch {
    // ignore
  }
}

document.getElementById('fillBtn').addEventListener('click', async () => {
  const {account} = await chrome.storage.local.get(['account']);
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, {type: 'FILL_CREDENTIALS', account, simulate: false});
  }
});

document.getElementById('fillOtpBtn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (tab?.id && window.__currentTotp) {
    chrome.tabs.sendMessage(tab.id, {type: 'FILL_OTP', code: window.__currentTotp});
  }
});

document.getElementById('syncBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({type: 'PUSH_STATE'});
});

document.getElementById('refreshBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({type: 'REFRESH_POLICY'}, () => loadPopupState());
});

loadPopupState();
setInterval(loadPopupState, 1000);
