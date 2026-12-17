// Blooket God - runs inside the AI chatbot tab. Types a prompt, sends it, returns the answer letter.
(() => {
  if (window.__blooketGodAI) return;
  window.__blooketGodAI = true;

  const host = location.hostname;

  // Holding a Web Lock stops Chrome from freezing this tab while it is in the background.
  try { navigator.locks.request('blooket-god-keepalive', () => new Promise(() => {})); } catch (e) {}

  // Sleep that stays on time when this tab is in the background (runs on the background worker).
  const bgSleep = ms =>
    chrome.runtime.sendMessage({ type: 'SLEEP', ms }).catch(() => new Promise(r => setTimeout(r, ms)));

  // Bridge for the page-world timer fix (see spoof.js).
  window.addEventListener('bg-sleep', e => {
    let d; try { d = JSON.parse(e.detail); } catch (err) { return; }
    bgSleep(d.ms).then(() =>
      window.dispatchEvent(new CustomEvent('bg-done', { detail: JSON.stringify({ id: d.id }) })));
  });
  window.dispatchEvent(new CustomEvent('bg-ready'));

  // Wake instantly when the page changes, otherwise after ms.
  let waiter = null;
  new MutationObserver(() => { if (waiter) waiter(); })
    .observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  const nap = ms => new Promise(res => {
    let done = false;
    const fin = () => { if (!done) { done = true; waiter = null; res(); } };
    waiter = fin;
    bgSleep(ms).then(fin);
  });

  const ADAPTERS = {
    'chatgpt.com': {
      input: ['#prompt-textarea', 'div[contenteditable="true"]'],
      send: ['button[data-testid="send-button"]', 'button[aria-label*="Send"]']
    },
    'claude.ai': {
      input: ['div[contenteditable="true"][role="textbox"]', 'div.ProseMirror[contenteditable="true"]'],
      send: ['button[aria-label="Send message"]', 'button[aria-label*="Send"]']
    },
    'gemini.google.com': {
      input: ['div.ql-editor[contenteditable="true"]', 'rich-textarea [contenteditable="true"]'],
      send: ['button.send-button', 'button[aria-label*="Send"]']
    },
    'chat.deepseek.com': {
      input: ['textarea#chat-input', 'textarea'],
      send: ['div[role="button"][class*="send"]', 'button[aria-label*="Send"]']
    }
  };
  ADAPTERS['chat.openai.com'] = ADAPTERS['chatgpt.com'];
  const ad = ADAPTERS[host] || { input: [], send: [] };

  const visible = el => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const isDisabled = b => b.disabled || b.getAttribute('aria-disabled') === 'true';

  function findInput() {
    for (const s of ad.input) {
      for (const el of document.querySelectorAll(s)) if (visible(el)) return el;
    }
    const c = [...document.querySelectorAll('textarea,[contenteditable="true"],[contenteditable=""],[role="textbox"]')]
      .filter(visible);
    c.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
    return c[0] || null;
  }

  const inputText = el => ((el.value !== undefined ? el.value : el.innerText) || '');

  // Three ways to put text in the box. Hidden / unfocused tabs sometimes ignore the first one.
  function tryInsert(el, text, method) {
    el.focus({ preventScroll: true });
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
      setter.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const sel = getSelection();
    sel.selectAllChildren(el);
    if (method === 0) {
      document.execCommand('delete', false);
      document.execCommand('insertText', false, text);
    } else if (method === 1) {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    } else {
      el.textContent = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
  }

  function findSendButton(inputEl, attempt) {
    for (const s of ad.send) {
      for (const b of document.querySelectorAll(s)) if (!isDisabled(b) && visible(b)) return b;
    }
    let node = inputEl;
    for (let i = 0; i < 6 && node; i++) {
      node = node.parentElement;
      if (!node) break;
      const bs = [...node.querySelectorAll('button,[role="button"]')].filter(b => visible(b) && !isDisabled(b));
      const m = bs.find(b => /send|submit|发送/i.test(
        (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.title || '') + ' ' + b.className));
      if (m) return m;
      if (attempt >= 3 && i <= 3 && bs.length) return bs[bs.length - 1];
    }
    return null;
  }

  function pressEnter(el) {
    const o = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', o));
    el.dispatchEvent(new KeyboardEvent('keyup', o));
  }

  function submit(el, attempt) {
    if (attempt % 2 === 1) { pressEnter(el); return 'Enter key'; }
    const btn = findSendButton(el, attempt);
    if (btn) { btn.click(); return 'send button'; }
    pressEnter(el);
    return 'Enter key (no button found)';
  }

  const env = () => ({
    host,
    hidden: document.hidden,
    focus: document.hasFocus(),
    vis: document.visibilityState,
    inputFound: !!findInput()
  });

  async function ask(prompt) {
    const t0 = Date.now();
    const trace = [];
    const log = m => trace.push([Date.now() - t0, m]);
    const nonce = Math.random().toString(36).slice(2, 6).toUpperCase();
    const tag = 'ANS' + nonce;
    // The prompt echo contains "<letter>", so only the real answer matches this pattern.
    const re = new RegExp(tag + '\\s*[:=]\\s*\\**\\s*([A-Ha-h])(?![A-Za-z])');
    const full = `${prompt}\n\nReply with only this line and nothing else: ${tag}: <letter>`;
    const pageHasTag = () => (document.body.textContent || '').includes(tag);
    const found = () => {
      const m = re.exec(document.body.textContent || '');
      return m ? m[1].toUpperCase() : null;
    };

    let typed = false, sent = false, method = 0, attempt = 0, lastSubmit = 0, lastInsert = 0, lastCheck = 0, noInputLogged = false;
    log(`start (tab hidden=${document.hidden}, focused=${document.hasFocus()})`);

    while (Date.now() - t0 < 60000) {
      const a = found();
      if (a) {
        log('answer marker seen: ' + a);
        await bgSleep(100);
        if (found() === a) { log('answer confirmed'); return { ok: true, text: a, trace, env: env() }; }
      }

      const el = findInput();
      if (!el) {
        if (!noInputLogged) { log('chat box NOT found'); noInputLogged = true; }
      } else {
        const hasTag = inputText(el).includes(tag);
        if (!typed && hasTag) { typed = true; log('text is in the chat box'); }
        if (!typed) {
          if (Date.now() - lastInsert > 400) {
            log('typing, method ' + (method % 3));
            tryInsert(el, full, method % 3);
            method++;
            lastInsert = Date.now();
          }
        } else if (hasTag) {
          if (Date.now() - lastSubmit > 600) {
            log('pressing send via ' + submit(el, attempt++));
            lastSubmit = Date.now();
          }
        } else if (!sent) {
          sent = true;
          log('prompt left the chat box (sent)');
        }
      }

      const gap = 40 - (Date.now() - lastCheck);
      if (gap > 0) await bgSleep(gap);
      lastCheck = Date.now();
      await nap(120);
    }
    log(`TIMEOUT. typed=${typed} sent=${sent} promptOnPage=${pageHasTag()}`);
    return { ok: false, error: 'No answer detected from the AI page.', trace, env: env() };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'PING') { sendResponse({ ok: true, ...env() }); return; }
    if (msg.type !== 'PROMPT') return;
    ask(msg.prompt)
      .then(sendResponse)
      .catch(e => sendResponse({ ok: false, error: e.message, trace: [], env: env() }));
    return true;
  });
})();
