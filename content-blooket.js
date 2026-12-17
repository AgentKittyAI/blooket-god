// Blooket God - runs on Blooket pages: shows the pop-up and answers questions via the connected AI tab.
(() => {
  if (window.__blooketGod) return;
  window.__blooketGod = true;

  const LOGO = `
  <svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#4f2fd6"/>
      </linearGradient>
    </defs>
    <rect width="128" height="128" rx="30" fill="url(#bg)"/>
    <circle cx="64" cy="64" r="46" fill="none" stroke="#ffc800" stroke-width="7"/>
    <polygon points="76,12 32,70 58,70 50,116 98,54 70,54 90,12" fill="#fff"/>
  </svg>`;

  try { navigator.locks.request('blooket-god-keepalive', () => new Promise(() => {})); } catch (e) {}

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: "Nunito","DIN Next Rounded","Segoe UI",system-ui,-apple-system,sans-serif; }
    .wrap { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%);
      width: min(540px, calc(100vw - 24px)); z-index: 2147483647;
      animation: up .5s cubic-bezier(.2,.9,.3,1.15); }
    @keyframes up { from { transform: translate(-50%, 150%); opacity: 0; } to { transform: translate(-50%, 0); opacity: 1; } }
    .card { background: #fff; color: #3c3c3c; border: 2px solid #e5e5e5; border-bottom-width: 5px;
      border-radius: 22px; padding: 14px 16px 16px; box-shadow: 0 10px 40px rgba(0,0,0,.18); }
    .head { display: flex; align-items: center; gap: 12px; }
    .head svg { width: 44px; height: 44px; flex: none; }
    .t { flex: 1; min-width: 0; }
    .t b { display: block; font-size: 18px; font-weight: 900; line-height: 1.2; }
    .t span { font-size: 13px; font-weight: 700; color: #afafaf; }
    .min { width: 34px; height: 34px; border: 2px solid #e5e5e5; border-bottom-width: 4px; background: #fff;
      border-radius: 12px; color: #afafaf; font-size: 18px; font-weight: 900; cursor: pointer; line-height: 1; }
    .min:active { transform: translateY(2px); border-bottom-width: 2px; }
    .body { margin-top: 12px; }
    .collapsed .body { display: none; }
    .msg { display: flex; gap: 10px; align-items: center; background: #f7f7f7; border: 2px solid #e5e5e5;
      border-radius: 16px; padding: 12px 14px; font-weight: 700; font-size: 15px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: #afafaf; flex: none; }
    .dot.ok { background: #58cc02; } .dot.warn { background: #ff9600; } .dot.err { background: #ff4b4b; }
    .dot.pulse { animation: pulse 1s ease-in-out infinite; }
    @keyframes pulse { 50% { transform: scale(1.6); opacity: .5; } }
    .hint { margin: 10px 2px 0; font-size: 13px; font-weight: 700; color: #777; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .chip { border: 2px solid #e5e5e5; border-bottom-width: 4px; background: #fff; border-radius: 14px;
      padding: 7px 12px; font-weight: 800; font-size: 13px; color: #4b4b4b; cursor: pointer; }
    .chip:active { transform: translateY(2px); border-bottom-width: 2px; }
    .chip.on { border-color: #84d8ff; background: #ddf4ff; color: #1899d6; }
    .btn { width: 100%; margin-top: 12px; border: 0; border-radius: 16px; padding: 14px; font-size: 16px;
      font-weight: 900; letter-spacing: .8px; text-transform: uppercase; color: #fff; background: #58cc02;
      box-shadow: 0 4px 0 #58a700; cursor: pointer; }
    .btn:active { transform: translateY(4px); box-shadow: none; }
    .btn.stop { background: #ff4b4b; box-shadow: 0 4px 0 #ea2b2b; }
    .btn:disabled { background: #e5e5e5; color: #afafaf; box-shadow: 0 4px 0 #cecece; cursor: not-allowed; }
    .log { margin: 10px 0 0; padding: 10px 12px; max-height: 170px; overflow: auto; white-space: pre-wrap;
      background: #f7f7f7; border: 2px solid #e5e5e5; border-radius: 14px; font: 11px/1.45 ui-monospace,Menlo,Consolas,monospace; color: #555; }
    @media (prefers-reduced-motion: reduce) { .wrap, .dot.pulse { animation: none; } }
  `;

  const host = document.createElement('div');
  host.id = 'blooket-god-root';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>${CSS}</style>
    <div class="wrap" id="wrap">
      <div class="card" id="card">
        <div class="head">
          ${LOGO}
          <div class="t"><b>Blooket God</b><span id="sub">Ready</span></div>
          <button class="min" id="min" title="Minimize">–</button>
        </div>
        <div class="body" id="body"></div>
      </div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = id => root.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bgSleep = ms =>
    chrome.runtime.sendMessage({ type: 'SLEEP', ms }).catch(() => new Promise(r => setTimeout(r, ms)));

  const SITES = [
    { id: 'gemini', name: 'Gemini' },
    { id: 'deepseek', name: 'DeepSeek' },
    { id: 'claude', name: 'Claude' },
    { id: 'chatgpt', name: 'ChatGPT' }
  ];

  const state = {
    tabs: [], chosen: null,
    running: false, busy: false,
    note: 'Waiting for a question…', tone: 'ok', pulse: false,
    lastSig: null, retryAt: 0, lastHtml: '', mode: 'highlight', hl: null, report: ''
  };

  const send = msg => chrome.runtime.sendMessage(msg);

  // ---------- Diagnostics report ----------
  function formatReport(res) {
    const L = [];
    const m = res.meta || {};
    L.push(`Result: ${res.ok ? 'OK (' + res.text + ')' : 'FAILED - ' + (res.error || 'unknown')}${res.ms ? ' in ' + (res.ms / 1000).toFixed(1) + 's' : ''}`);
    if (m.name) L.push(`AI tab: ${m.name} (tab ${m.tabId}) active=${m.active} status=${m.status} asleep=${m.discarded}` +
      (m.win ? ` window=${m.win.state}/focused=${m.win.focused}` : ''));
    const e = res.env || m.ping;
    if (e) L.push(`AI page: hidden=${e.hidden} focused=${e.focus} visibility=${e.vis} chatBoxFound=${e.inputFound}`);
    for (const [t, msg] of res.trace || []) L.push(`  +${(t / 1000).toFixed(2)}s  ${msg}`);
    return L.join('\n');
  }
  const reportBlock = () => state.report
    ? `<pre class="log">${esc(state.report)}</pre>
       <div class="chips"><button class="chip" data-a="copy">Copy report</button><button class="chip" data-a="clear">Hide</button></div>`
    : '';

  // ---------- Highlighting ----------
  function clearHighlight() {
    if (!state.hl) return;
    const { el, prev } = state.hl;
    el.style.outline = prev.outline;
    el.style.outlineOffset = prev.outlineOffset;
    el.style.boxShadow = prev.boxShadow;
    state.hl = null;
  }
  function highlight(el) {
    clearHighlight();
    state.hl = { el, prev: { outline: el.style.outline, outlineOffset: el.style.outlineOffset, boxShadow: el.style.boxShadow } };
    el.style.outline = '5px solid #58cc02';
    el.style.outlineOffset = '3px';
    el.style.boxShadow = '0 0 0 8px rgba(88,204,2,.35), 0 0 28px 8px rgba(88,204,2,.6)';
  }

  // ---------- UI ----------
  function render() {
    const { tabs, chosen, running } = state;
    const current = tabs.find(t => t.tabId === chosen);
    let html;

    if (!tabs.length) {
      $('sub').textContent = 'No AI connected';
      html = `
        <div class="msg"><span class="dot err"></span>No AI chatbot is currently open.</div>
        <div class="hint">Open one in another tab and I'll connect to it automatically:</div>
        <div class="chips">${SITES.map(s => `<button class="chip" data-a="open" data-v="${s.id}">${s.name}</button>`).join('')}</div>
        <button class="btn" disabled>Start</button>`;
    } else if (!running) {
      $('sub').textContent = `Connected to ${current ? current.name : tabs[0].name}`;
      html = `
        <div class="msg"><span class="dot ok"></span>${esc(current ? current.name : tabs[0].name)} is open and ready.</div>
        ${tabs.length > 1 ? `<div class="chips">${tabs.map(t =>
          `<button class="chip ${t.tabId === chosen ? 'on' : ''}" data-a="pick" data-v="${t.tabId}">${esc(t.name)}</button>`).join('')}</div>` : ''}
        <div class="chips">
          <button class="chip ${state.mode === 'highlight' ? 'on' : ''}" data-a="mode" data-v="highlight">Highlight answer</button>
          <button class="chip ${state.mode === 'click' ? 'on' : ''}" data-a="mode" data-v="click">Auto-click</button>
        </div>
        <div class="chips">
          <button class="chip" data-a="popout">Pop out AI window</button>
          <button class="chip" data-a="diag">Run diagnostics</button>
        </div>
        ${reportBlock()}
        <button class="btn" data-a="start">Start</button>`;
    } else {
      $('sub').textContent = `${current ? current.name : 'AI'} · ${state.mode === 'highlight' ? 'highlight mode' : 'auto-click'}`;
      html = `
        <div class="msg"><span class="dot ${state.tone} ${state.pulse ? 'pulse' : ''}"></span>${esc(state.note)}</div>
        ${reportBlock()}
        <button class="btn stop" data-a="stop">Stop</button>`;
    }

    if (html !== state.lastHtml) {
      state.lastHtml = html;
      $('body').innerHTML = html;
    }
  }

  function setNote(note, tone = 'ok', pulse = false) {
    state.note = note; state.tone = tone; state.pulse = pulse;
    render();
  }

  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a, v = b.dataset.v;
    if (a === 'open') await send({ type: 'OPEN', site: v });
    if (a === 'pick') { await send({ type: 'CHOOSE', tabId: Number(v) }); state.chosen = Number(v); render(); }
    if (a === 'start') { state.running = true; state.lastSig = null; setNote('Waiting for a question…'); }
    if (a === 'mode') { state.mode = v; try { chrome.storage.local.set({ mode: v }); } catch (e) {} render(); }
    if (a === 'popout') { const r = await send({ type: 'POPOUT' }); if (!r || !r.ok) { state.report = 'Pop out failed: ' + ((r && r.error) || 'unknown'); render(); } }
    if (a === 'diag') {
      state.report = 'Running diagnostics… (sends a test question to the AI)'; render();
      const r = await send({ type: 'DIAG' });
      state.report = formatReport(r || { ok: false, error: 'No reply from the background worker.' }); render();
    }
    if (a === 'copy') { try { await navigator.clipboard.writeText(state.report); b.textContent = 'Copied!'; } catch (err) { b.textContent = 'Select the text and copy'; } }
    if (a === 'clear') { state.report = ''; render(); }
    if (a === 'stop') { state.running = false; state.busy = false; clearHighlight(); render(); }
  });
  $('min').addEventListener('click', () => {
    const c = $('card').classList.toggle('collapsed');
    $('min').textContent = c ? '+' : '–';
  });

  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type === 'TOGGLE') $('wrap').style.display = $('wrap').style.display === 'none' ? '' : 'none';
  });

  // ---------- AI connection status ----------
  async function refreshStatus() {
    try {
      const s = await send({ type: 'STATUS' });
      state.tabs = s.tabs || [];
      state.chosen = s.chosen;
      if (!state.tabs.length && state.running) {
        state.running = false; state.busy = false;
      }
      render();
    } catch { /* extension reloaded; ignore */ }
  }

  // ---------- Reading the Blooket question ----------
  function readQuestion() {
    const qEl = document.querySelector('#questionText, [class*="questionText"], [class*="QuestionText"]');
    const question = qEl ? qEl.innerText.trim() : '';
    if (!question) return null;

    const sets = ['[class*="answerContainer"]', '[id^="answer"]', '[class*="answerText"]'];
    let nodes = [];
    for (const sel of sets) {
      nodes = [...document.querySelectorAll(sel)];
      if (nodes.length >= 2) break;
    }
    // Drop wrappers that contain another candidate; keep the innermost clickable-looking ones.
    nodes = nodes.filter(n => !nodes.some(o => o !== n && n.contains(o)) || n.matches('[class*="answerContainer"]'));
    const answers = nodes
      .map(el => ({ el, text: el.innerText.trim() }))
      .filter(a => a.text);
    if (answers.length < 2) return null;

    const sig = question + '||' + answers.map(a => a.text).join('|');
    return { question, answers, sig };
  }

  function buildPrompt(q) {
    const letters = 'ABCDEFGH';
    return 'Multiple-choice quiz. Pick the correct answer.\n\n' +
      'Question: ' + q.question + '\n' +
      q.answers.map((a, i) => `${letters[i]}) ${a.text}`).join('\n');
  }

  function parseChoice(text, answers) {
    const t = (text || '').trim();
    const m = t.match(/^\W*([A-Ha-h])\b/);
    if (m) {
      const i = m[1].toUpperCase().charCodeAt(0) - 65;
      if (i < answers.length) return i;
    }
    const byText = answers.findIndex(a => t.toLowerCase().includes(a.text.toLowerCase()));
    if (byText >= 0) return byText;
    const m2 = t.match(/\b([A-H])\b/);
    if (m2) {
      const i = m2[1].charCodeAt(0) - 65;
      if (i < answers.length) return i;
    }
    return -1;
  }

  // ---------- Main loop ----------
  async function tick() {
    if (!state.running || state.busy) return;
    const q = readQuestion();
    if (!q) { clearHighlight(); if (state.note !== 'Waiting for a question…') setNote('Waiting for a question…'); return; }
    if (q.sig === state.lastSig || Date.now() < state.retryAt) return;
    clearHighlight();

    state.busy = true;
    state.lastSig = q.sig;
    setNote('Asking the AI…', 'warn', true);
    try {
      const res = await send({ type: 'ASK', prompt: buildPrompt(q) });
      if (!res || !res.ok) {
        state.report = formatReport(res || { ok: false, error: 'No reply from the AI.' });
        throw new Error((res && res.error) || 'No reply from the AI.');
      }
      state.report = '';
      const idx = parseChoice(res.text, q.answers);
      if (idx < 0) throw new Error('Could not understand the AI reply.');

      const now = readQuestion();
      if (!now || now.sig !== q.sig) { setNote('Question changed, waiting for the next one…'); return; }
      const letter = 'ABCDEFGH'[idx];
      const label = now.answers[idx].text.slice(0, 40);
      if (state.mode === 'click') {
        now.answers[idx].el.click();
        setNote(`Answered ${letter}: ${label} (${(res.ms / 1000).toFixed(1)}s)`, 'ok');
      } else {
        highlight(now.answers[idx].el);
        setNote(`Correct answer: ${letter}: ${label} (${(res.ms / 1000).toFixed(1)}s)`, 'ok');
      }
    } catch (e) {
      state.lastSig = null;
      state.retryAt = Date.now() + 2500;
      setNote(e.message, 'err');
    } finally {
      state.busy = false;
    }
  }

  try { chrome.storage.local.get('mode').then(r => { if (r.mode) { state.mode = r.mode; render(); } }); } catch (e) {}
  render();
  refreshStatus();

  // Throttle-proof loops (they keep running while this tab is in the background).
  (async () => { for (;;) { await bgSleep(1500); await refreshStatus(); } })();
  (async () => { for (;;) { await bgSleep(150); await tick(); } })();

  // React the instant a new question appears instead of waiting for the next loop.
  let lastRun = 0;
  new MutationObserver(() => {
    if (!state.running || state.busy) return;
    const now = Date.now();
    if (now - lastRun < 40) return;
    lastRun = now;
    queueMicrotask(tick);
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
})();
