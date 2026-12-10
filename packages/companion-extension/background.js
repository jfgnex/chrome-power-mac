/* eslint-env browser, webextensions */
const DEFAULT_SERVER_PORT = 49156;

async function getContextConfig() {
  const data = await chrome.storage.local.get(['windowId', 'serverPort']);
  return {
    windowId: data.windowId || null,
    serverPort: data.serverPort || DEFAULT_SERVER_PORT,
  };
}

async function applyTrafficPolicy(policy) {
  if (!policy) return;
  const rules = [];
  let nextRuleId = 1;

  if (policy.abortImage) {
    const excludedDomains = Array.isArray(policy.abortImageWhitelist)
      ? policy.abortImageWhitelist.filter(Boolean)
      : [];
    rules.push({
      id: nextRuleId++,
      priority: 10,
      action: {type: 'block'},
      condition: {
        resourceTypes: ['image'],
        excludedRequestDomains: excludedDomains.length ? excludedDomains : undefined,
        excludedInitiatorDomains: excludedDomains.length ? excludedDomains : undefined,
      },
    });
  }

  if (policy.abortMedia) {
    rules.push({
      id: nextRuleId++,
      priority: 10,
      action: {type: 'block'},
      condition: {
        resourceTypes: ['media'],
      },
    });
  }

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map(r => r.id);
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules: rules,
  });
}

async function syncPolicyFromHost() {
  const {windowId, serverPort} = await getContextConfig();
  if (!windowId) return;
  try {
    const res = await fetch(`http://127.0.0.1:${serverPort}/window/policy?windowId=${windowId}`);
    if (!res.ok) return;
    const data = await res.json();
    await chrome.storage.local.set({policy: data.policy, account: data.account});
    await applyTrafficPolicy(data.policy);
  } catch {
    // Ignore when local host is restarting
  }
}

async function pushWindowStateToHost() {
  const {windowId, serverPort} = await getContextConfig();
  if (!windowId) return;
  try {
    const tabs = await chrome.tabs.query({});
    const bookmarksTree = await chrome.bookmarks.getTree();
    await fetch(`http://127.0.0.1:${serverPort}/window/sync-state`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        windowId,
        tabs: tabs.map(t => ({url: t.url, title: t.title})).filter(t => t.url && t.url.startsWith('http')),
        bookmarks: bookmarksTree,
      }),
    });
  } catch {
    // ignore
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'SET_WINDOW_CONTEXT') {
    chrome.storage.local
      .set({windowId: message.windowId, serverPort: message.serverPort || DEFAULT_SERVER_PORT})
      .then(() => syncPolicyFromHost())
      .then(() => sendResponse({ok: true}));
    return true;
  }
  if (message?.type === 'REFRESH_POLICY') {
    syncPolicyFromHost().then(() => sendResponse({ok: true}));
    return true;
  }
  if (message?.type === 'PUSH_STATE') {
    pushWindowStateToHost().then(() => sendResponse({ok: true}));
    return true;
  }
  return false;
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    try {
      const u = new URL(tab.url);
      if (u.hash && u.hash.includes('/start')) {
        const queryStr = u.hash.split('?')[1] || '';
        const params = new URLSearchParams(queryStr);
        const wId = params.get('windowId');
        const sPort = params.get('serverPort');
        if (wId) {
          chrome.storage.local
            .set({windowId: Number(wId), serverPort: Number(sPort || DEFAULT_SERVER_PORT)})
            .then(() => syncPolicyFromHost());
        }
      }
    } catch {
      // ignore
    }
  }
});

chrome.bookmarks.onCreated.addListener(() => pushWindowStateToHost());
chrome.bookmarks.onRemoved.addListener(() => pushWindowStateToHost());
chrome.bookmarks.onChanged.addListener(() => pushWindowStateToHost());

syncPolicyFromHost();
