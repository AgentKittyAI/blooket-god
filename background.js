// Blooket God - background service worker
const AI_SITES = [
  { id: 'chatgpt',  name: 'ChatGPT',  hosts: ['chatgpt.com', 'chat.openai.com'], url: 'https://chatgpt.com/' },
  { id: 'claude',   name: 'Claude',   hosts: ['claude.ai'],                      url: 'https://claude.ai/new' },
  { id: 'gemini',   name: 'Gemini',   hosts: ['gemini.google.com'],              url: 'https://gemini.google.com/app' },
  { id: 'deepseek', name: 'DeepSeek', hosts: ['chat.deepseek.com'],              url: 'https://chat.deepseek.com/' }
];
const TEST_PROMPT = 'Multiple-choice quiz. Pick the correct answer.\n\nQuestion: What is 2 + 2?\nA) 3\nB) 4\nC) 5';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

function siteOf(url) {
  try {
    const h = new URL(url).hostname;
    return AI_SITES.find(s => s.hosts.includes(h)) || null;
  } catch { return null; }
}

async function listAiTabs() {
  const tabs = await chrome.tabs.query({});
  return tabs
    .map(t => {
      const s = siteOf(t.url || '');
      return s ? { tabId: t.id, site: s.id, name: s.name, title: t.title || '' } : null;
    })
    .filter(Boolean);
}

async function getChosen() { return (await chrome.storage.session.get('chosen')).chosen ?? null; }
async function setChosen(tabId) { await chrome.storage.session.set({ chosen: tabId }); }

async function pickTab() {
  const tabs = await listAiTabs();
  let chosen = await getChosen();
  if (!tabs.some(t => t.tabId === chosen)) {
    chosen = tabs[0]?.tabId ?? null;
    await setChosen(chosen);
  }
  return { tabs, chosen };
}

async function tabMeta(tabId) {
  const m = { tabId };
  try {
    const t = await chrome.tabs.get(tabId);
    const s = siteOf(t.url || '');
    m.name = s ? s.name : '?';
    m.active = t.active;
    m.discarded = !!t.discarded;
    m.status = t.status;
    try {
      const w = await chrome.windows.get(t.windowId);
      m.win = { state: w.state, focused: w.focused };
    } catch {}
  } catch (e) { m.error = String(e.message || e); }
  return m;
}

// Is the helper script alive in the AI tab? Inject it if not.
async function ensureAlive(tabId) {
  const ping = () => withTimeout(chrome.tabs.sendMessage(tabId, { type: 'PING' }), 2500);
  try { return await ping(); } catch (e) {}
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content-ai.js'] });
    await sleep(300);
    return await ping();
  } catch (e) { return null; }
}

async function runPrompt(prompt) {
  const { chosen } = await pickTab();
  if (chosen == null) return { ok: false, error: 'No AI chatbot is open.', trace: [], meta: null };
  const meta = await tabMeta(chosen);
  if (meta.discarded) {
    return { ok: false, error: 'Chrome put the AI tab to sleep. Open that tab once, then try again.', trace: [], meta };
  }
  meta.ping = await ensureAlive(chosen);
  if (!meta.ping) {
    return { ok: false, error: 'The AI tab is not responding. Refresh it once, then try again.', trace: [], meta };
  }
  const t = Date.now();
  let res;
  try {
    res = await chrome.tabs.sendMessage(chosen, { type: 'PROMPT', prompt });
  } catch (e) {
    res = { ok: false, error: 'Lost contact with the AI tab: ' + e.message, trace: [] };
  }
  res = res || { ok: false, error: 'Empty reply from the AI tab.', trace: [] };
  res.meta = meta;
  res.ms = Date.now() - t;
  return res;
}

const noDiscard = new Set();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Timers in hidden tabs get throttled; the service worker's are not. Tabs "sleep" through here.
  if (msg.type === 'SLEEP') {
    setTimeout(() => sendResponse({ ok: true }), msg.ms);
    return true;
  }
  (async () => {
    try {
      if (msg.type === 'STATUS') {
        const { tabs, chosen } = await pickTab();
        for (const t of tabs) {          // stop Chrome from putting these tabs to sleep
          if (!noDiscard.has(t.tabId)) {
            noDiscard.add(t.tabId);
            chrome.tabs.update(t.tabId, { autoDiscardable: false }).catch(() => {});
          }
        }
        sendResponse({ tabs, chosen });
      } else if (msg.type === 'CHOOSE') {
        await setChosen(msg.tabId);
        sendResponse({ ok: true });
      } else if (msg.type === 'OPEN') {
        const s = AI_SITES.find(x => x.id === msg.site);
        if (s) await chrome.tabs.create({ url: s.url, active: true });
        sendResponse({ ok: true });
      } else if (msg.type === 'ASK') {
        sendResponse(await runPrompt(msg.prompt));
      } else if (msg.type === 'DIAG') {
        sendResponse(await runPrompt(TEST_PROMPT));
      } else if (msg.type === 'POPOUT') {
        const { chosen } = await pickTab();
        if (chosen == null) return sendResponse({ ok: false, error: 'No AI chatbot is open.' });
        await chrome.windows.create({ tabId: chosen, type: 'popup', width: 520, height: 820, focused: false });
        sendResponse({ ok: true });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e && e.message ? e.message : e), trace: [] });
    }
  })();
  return true;
});

// Clicking the toolbar icon shows/hides the pop-up on a Blooket page.
chrome.action.onClicked.addListener(tab => {
  chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE' }).catch(() => {});
});
