// Blooket God - runs in the page's own world, before the page's scripts.
(() => {
  const isBlooket = /(^|\.)blooket\.com$/.test(location.hostname);
  const hiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
  const realHidden = () => { try { return hiddenDesc && hiddenDesc.get ? hiddenDesc.get.call(document) : false; } catch (e) { return false; } };

  const def = (obj, key, val) => { try { Object.defineProperty(obj, key, { get: () => val, configurable: true }); } catch (e) {} };
  def(Document.prototype, 'hidden', false);
  def(Document.prototype, 'webkitHidden', false);
  def(Document.prototype, 'visibilityState', 'visible');
  def(Document.prototype, 'webkitVisibilityState', 'visible');
  try { Document.prototype.hasFocus = () => true; } catch (e) {}
  const stop = e => e.stopImmediatePropagation();
  document.addEventListener('visibilitychange', stop, true);
  document.addEventListener('webkitvisibilitychange', stop, true);
  window.addEventListener('pagehide', stop, true);

  if (isBlooket) return;

  // ---- Timer bridge (AI chat sites only) ----
  // In a hidden tab Chrome slows setTimeout/rAF to ~1/sec, which freezes the chat's typing animation.
  // While hidden, short timers are routed through the extension's background worker instead.
  const nST = window.setTimeout.bind(window), nCT = window.clearTimeout.bind(window);
  const nRAF = window.requestAnimationFrame.bind(window), nCAF = window.cancelAnimationFrame.bind(window);
  const nSI = window.setInterval.bind(window), nCI = window.clearInterval.bind(window);
  let ready = false, seq = 1e9;
  const pend = new Map(), intervals = new Map();

  window.addEventListener('bg-ready', () => { ready = true; });
  window.addEventListener('bg-done', e => {
    let id; try { id = JSON.parse(e.detail).id; } catch (err) { return; }
    const f = pend.get(id);
    if (f) { pend.delete(id); f(); }
  });

  const bridge = (fn, ms) => {
    const id = seq++;
    pend.set(id, fn);
    window.dispatchEvent(new CustomEvent('bg-sleep', { detail: JSON.stringify({ id, ms }) }));
    // safety net: if the extension side never answers, still run the callback
    nST(() => { const f = pend.get(id); if (f) { pend.delete(id); f(); } }, ms + 1500);
    return id;
  };
  const use = (fn, ms) => ready && typeof fn === 'function' && realHidden() && !(ms >= 1000);

  window.setTimeout = function (fn, ms, ...a) {
    return use(fn, ms) ? bridge(() => fn(...a), ms || 0) : nST(fn, ms, ...a);
  };
  window.clearTimeout = id => { if (id >= 1e9) pend.delete(id); else nCT(id); };

  window.setInterval = function (fn, ms, ...a) {
    if (!use(fn, ms)) return nSI(fn, ms, ...a);
    const h = seq++;
    intervals.set(h, true);
    const loop = () => {
      if (!intervals.get(h)) return;
      bridge(() => { if (!intervals.get(h)) return; try { fn(...a); } finally { loop(); } }, ms || 0);
    };
    loop();
    return h;
  };
  window.clearInterval = id => { if (intervals.has(id)) intervals.delete(id); else nCI(id); };

  window.requestAnimationFrame = cb =>
    ready && realHidden() ? bridge(() => cb(performance.now()), 16) : nRAF(cb);
  window.cancelAnimationFrame = id => { if (id >= 1e9) pend.delete(id); else nCAF(id); };
})();
