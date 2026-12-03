// Comment mode (dev only): a button in Astro's dev toolbar. Turn it on, then click any part of
// the site to pin a note to it. Notes are saved by the dev server to
// comments/comments.json. The pins, panel and note box live in the page (not the toolbar's
// shadow root) so they can sit over the elements they point at.
import './comments.css';

export default {
  init(_canvas, app) {

    const API = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}__comments`;
    const $ = (s, el = document) => el.querySelector(s);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const I = (p) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    const ICON = {
      chat: I('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
      x: I('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
      undo: I('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
      check: I('<path d="M20 6 9 17l-5-5"/>'),
      trash: I('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
    };

    const call = async (p = '', data) => {
      const r = await fetch(`${API}${p}`, data === undefined && !p ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) });
      const json = r.ok && (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
      if (!Array.isArray(json) && !json?.ok) {
        // Usually a dev server started before this plugin was added: it needs a restart
        const msg = `Couldn't reach the comments API (${r.status}). Restart the dev server, then try again.`;
        console.error(`[comments] ${msg}`);
        (box && $('.cm-err', box) || $('#cmErr')).textContent = msg;
        $('#cmErr').textContent = msg;
        throw new Error(msg);
      }
      $('#cmErr').textContent = '';
      return json;
    };
    const api = {
      list: () => call(),
      add: (n) => call('/add', n),
      update: (id, patch) => call(`/update/${encodeURIComponent(id)}`, patch),
      remove: (id) => call(`/delete/${encodeURIComponent(id)}`),
      reveal: () => call('/reveal'),
    };

    // Comments are grouped by page
    const page = location.pathname;
    const BASE = API.replace(/__comments$/, '');
    const pageName = (p) => (p.startsWith(BASE) ? p.slice(BASE.length) : p).replace(/^\/|\/$/g, '').split('/').pop().replace(/[-_]/g, ' ') || 'Home';

    let on = false, notes = [], showDone = (() => { try { return localStorage.getItem('cm-show-done') === '1'; } catch { return false; } })(), hoverEl = null, box = null, raf = 0;
    const PICK = 'button, a, input, select, textarea, label, h1, h2, h3, h4, h5, h6, p, li, img, svg, video, canvas, figure, blockquote, header, footer, nav, section';

    // ---- UI pieces
    document.body.insertAdjacentHTML('beforeend', `
      <div class="cm-ui cm-layer" id="cmLayer"></div>
      <div class="cm-ui cm-hover" id="cmHover" hidden></div>
      <aside class="cm-ui cm-panel" id="cmPanel" hidden>
        <div class="cm-head"><h4>Comments <span id="cmCount"></span></h4><button class="cm-x" data-cm="close" title="Finish commenting (Esc)">${ICON.x}</button></div>
        <p class="cm-err" id="cmErr" role="alert"></p>
        <p class="cm-hint">Click anything to leave a comment on it. Click a number to read or edit it.</p>
        <div class="cm-list" id="cmList"></div>
        <div class="cm-foot">
          <label class="cm-done-toggle"><input type="checkbox" id="cmShowDone"> Show done</label>
          <button class="cm-link" data-cm="reveal">Open comments folder</button>
        </div>
      </aside>`);
    const layer = $('#cmLayer'), hover = $('#cmHover'), panel = $('#cmPanel');

    const visible = () => notes.filter((c) => showDone || c.status !== 'done');
    const openCount = () => notes.filter((c) => c.status !== 'done').length;

    // ---- Where a note points: a selector that survives re-rendering, plus words a person can read
    function selectorOf(el) {
      const parts = [];
      for (let e = el; e && e !== document.body && e.parentElement; e = e.parentElement) {
        if (e.id) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
        if (e.dataset?.id) { parts.unshift(`${e.tagName.toLowerCase()}[data-id="${CSS.escape(e.dataset.id)}"]`); continue; }
        const i = [...e.parentElement.children].indexOf(e) + 1;
        parts.unshift(`${e.tagName.toLowerCase()}:nth-child(${i})`);
      }
      return parts.join(' > ');
    }
    const words = (s, n = 120) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
    const cls = (el) => (typeof el.className === 'string' ? el.className : el.className?.baseVal || '').trim();
    function describe(el) {
      const sec = el.closest('section, header, footer');
      return {
        element: el.tagName.toLowerCase() + (cls(el) ? `.${cls(el).split(/\s+/).join('.')}` : ''),
        text: words(el.innerText || el.textContent || el.placeholder || el.alt || el.getAttribute('aria-label') || el.value),
        section: sec ? (sec.id ? `#${sec.id}` : words(cls(sec), 60)) || undefined : undefined,
        heading: words([...document.querySelectorAll('h1, h2, h3')].filter((h) => h.offsetParent && h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).pop()?.innerText, 80) || undefined,
        scrollY: Math.round(scrollY),
      };
    }
    const find = (c) => { try { return document.querySelector(c.selector); } catch { return null; } };
    const shown = (el) => el && el.getClientRects().length > 0 && !el.closest('[hidden]');

    // ---- Pins follow their element as the page scrolls or re-renders
    function place() {
      const here = visible().filter((c) => c.page === page);
      const pins = [];
      for (const c of here) {
        const el = find(c);
        if (!shown(el)) continue;
        const r = el.getBoundingClientRect();
        const x = r.left + r.width * (c.fx ?? 0.5), y = r.top + r.height * (c.fy ?? 0.5);
        if (y < 0 || y > innerHeight + 20) continue;
        pins.push([c, x, y]);
      }
      const sig = pins.map(([c]) => `${c.id}${c.status}`).join();
      if (layer.dataset.sig !== sig) {
        layer.dataset.sig = sig;
        layer.innerHTML = pins.map(([c]) => `<button class="cm-pin ${c.status === 'done' ? 'done' : ''}" data-pin="${c.id}" title="${esc(words(c.comment, 80))}">${c.status === 'done' ? ICON.check : c.n}</button>`).join('');
      }
      pins.forEach(([, x, y], i) => { const b = layer.children[i]; b.style.left = `${x}px`; b.style.top = `${y}px`; });
    }
    const loop = () => { place(); raf = requestAnimationFrame(loop); };

    function renderPanel() {
      if (on) place();
      const done = notes.length - openCount();
      $('#cmCount').textContent = openCount() ? `${openCount()} open` : '';
      $('#cmShowDone').parentElement.lastChild.textContent = ` Show done${done ? ` (${done})` : ''}`;
      // The toolbar button shows a dot while comments are open
      app.toggleNotification(openCount() ? { state: true, level: 'info' } : { state: false });
      const list = visible();
      $('#cmList').innerHTML = list.length ? list.map((c) => {
        const el = c.page === page ? find(c) : null;
        return `<button class="cm-item ${c.status === 'done' ? 'done' : ''}" data-go="${c.id}">
          <span class="cm-n">${c.status === 'done' ? ICON.check : c.n}</span>
          <span><b>${esc(pageName(c.page))}${c.target?.heading ? ` · ${esc(words(c.target.heading, 40))}` : ''}</b>${esc(words(c.comment, 110))}
          ${c.page === page && !shown(el) ? '<i>Not on screen now</i>' : ''}</span></button>`;
      }).join('') : `<p class="cm-empty">${notes.length ? `All done. ${notes.length} done comment${notes.length > 1 ? 's are' : ' is'} hidden — tick “Show done” to see ${notes.length > 1 ? 'them' : 'it'}.` : 'No comments yet.'}</p>`;
    }

    async function refresh() { notes = await api.list(); renderPanel(); }
    addEventListener('resize', () => on && place());

    function setOn(v, fromToolbar = false) {
      if (!fromToolbar) app.toggleState({ state: v });
      if (v === on) return;
      on = v;
      document.documentElement.classList.toggle('commenting', on);
      panel.hidden = !on;
      hover.hidden = true;
      closeBox();
      cancelAnimationFrame(raf);
      if (on) { refresh(); loop(); } else { layer.innerHTML = ''; layer.dataset.sig = ''; }
    }

    // ---- Note box: new note, or read/edit an existing one
    function closeBox() { box?.remove(); box = null; hover.hidden = true; }
    function showBox(x, y, html, r) {
      closeBox();
      box = document.createElement('div');
      box.className = 'cm-ui cm-box';
      box.innerHTML = html;
      document.body.appendChild(box);
      const w = box.offsetWidth, h = box.offsetHeight;
      // Sit just below (or above) the element so it stays in view; big elements: next to the click
      let top = y + 14;
      if (r && r.height < 240) top = r.bottom + h + 28 < innerHeight ? r.bottom + 14 : r.top - h - 14 > 16 ? r.top - h - 14 : top;
      box.style.left = `${Math.min(Math.max(16, x - 24), innerWidth - w - 16)}px`;
      box.style.top = `${Math.min(Math.max(16, top), innerHeight - h - 16)}px`;
      $('textarea', box)?.focus();
      return box;
    }

    function startNote(el, e) {
      const r = el.getBoundingClientRect();
      hover.hidden = false;
      Object.assign(hover.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      hover.classList.add('picked');
      const draft = {
        page, selector: selectorOf(el), target: describe(el),
        fx: +((e.clientX - r.left) / (r.width || 1)).toFixed(3), fy: +((e.clientY - r.top) / (r.height || 1)).toFixed(3),
        window: { width: innerWidth, height: innerHeight },
      };
      const b = showBox(e.clientX, e.clientY, `
        <div class="cm-box-head">New comment${draft.target.text ? ` on <q>${esc(words(draft.target.text, 50))}</q>` : ''}</div>
        <textarea rows="4" placeholder="What should change here?"></textarea>
        <div class="cm-actions"><button class="cm-pill primary" data-cm="save">${ICON.check}Save comment</button><button class="cm-pill outline" data-cm="cancel">Cancel</button></div>
        <p class="cm-err" role="alert"></p>
        <p class="cm-keys">⌘ Return to save · Esc to cancel</p>`, r);
      hover.hidden = false;
      b.querySelector('[data-cm=save]').onclick = async () => {
        const text = $('textarea', b).value.trim();
        if (!text) return $('textarea', b).focus();
        notes = await api.add({ ...draft, comment: text });
        hover.classList.remove('picked');
        closeBox(); renderPanel();
      };
    }

    function openNote(id) {
      const c = notes.find((x) => x.id === id);
      if (!c) return;
      const el = find(c), r = shown(el) ? el.getBoundingClientRect() : null;
      const x = r ? r.left + r.width * (c.fx ?? 0.5) : innerWidth / 2, y = r ? r.top + r.height * (c.fy ?? 0.5) : 200;
      const b = showBox(x, y, `
        <div class="cm-box-head cm-row"><span class="cm-n">${c.n}</span>${esc(pageName(c.page))} · ${new Date(c.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}${c.status === 'done' ? ' · <b class="cm-ok">Done</b>' : ''}</div>
        <textarea rows="4">${esc(c.comment)}</textarea>
        ${c.reply ? `<div class="cm-reply"><b>Reply</b>${esc(c.reply)}</div>` : ''}
        <div class="cm-actions">
          <button class="cm-pill primary" data-cm="update">${ICON.check}Save</button>
          <button class="cm-pill outline" data-cm="toggle">${c.status === 'done' ? `${ICON.undo}Reopen` : `${ICON.check}Mark done`}</button>
          <button class="cm-pill outline" data-cm="delete" title="Delete this comment">${ICON.trash}</button>
        </div>`, r);
      b.querySelector('[data-cm=update]').onclick = async () => { notes = await api.update(id, { comment: $('textarea', b).value.trim() || c.comment }); closeBox(); renderPanel(); };
      b.querySelector('[data-cm=toggle]').onclick = async () => { notes = await api.update(id, { status: c.status === 'done' ? 'open' : 'done' }); closeBox(); renderPanel(); };
      b.querySelector('[data-cm=delete]').onclick = async () => { notes = await api.remove(id); closeBox(); renderPanel(); };
    }

    // ---- While commenting, clicks pick a spot instead of using the site
    // Text and images can sit under pointer-events: none (animated headings, overlays), so the click
    // lands on a container. Prefer the smallest visible content element whose box holds the cursor.
    const CONTAINER = /^(SECTION|HEADER|FOOTER|NAV|MAIN|ARTICLE|DIV|BODY|HTML)$/;
    const CONTENT = PICK.replace(/, (header|footer|nav|section)/g, '');
    const visibleEl = (c) => (c.checkVisibility ? c.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : getComputedStyle(c).visibility !== 'hidden');
    const pick = (t, x, y) => {
      const el = t.closest(PICK) || t;
      if (x == null || !CONTAINER.test(el.tagName)) return el;
      let best = null, area = Infinity;
      for (const c of document.body.querySelectorAll(CONTENT)) {
        const r = c.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom || !r.width || !r.height) continue;
        if (r.width * r.height >= area || c.closest('.cm-ui') || !visibleEl(c)) continue;
        best = c; area = r.width * r.height;
      }
      return best ? best.closest(PICK) || best : el;
    };
    // Our own UI and Astro's toolbar keep working while commenting
    const ours = (t) => t.closest?.('.cm-ui, astro-dev-toolbar');
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'submit', 'change', 'input'].forEach((type) =>
      document.addEventListener(type, (e) => { if (on && !ours(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true));
    document.addEventListener('click', (e) => {
      if (!on || ours(e.target)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (box) { hover.classList.remove('picked'); return closeBox(); }
      startNote(pick(e.target, e.clientX, e.clientY), e);
    }, true);
    document.addEventListener('mousemove', (e) => {
      if (!on || box || ours(e.target)) { if (on && !box) hover.hidden = true; return; }
      const el = pick(e.target, e.clientX, e.clientY);
      if (el === hoverEl && !hover.hidden) return;
      hoverEl = el;
      const r = el.getBoundingClientRect();
      hover.hidden = false;
      Object.assign(hover.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    }, true);
    addEventListener('scroll', () => { if (!on) return; place(); if (!box) hover.hidden = true; }, true);
    document.addEventListener('keydown', (e) => {
      if (!on) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (box) { hover.classList.remove('picked'); closeBox(); } else setOn(false); }
      if (e.key === 'Enter' && e.metaKey && box) { e.preventDefault(); box.querySelector('[data-cm=save], [data-cm=update]')?.click(); }
    }, true);

    // ---- Panel, pins, cancel
    function goTo(c) {
      if (c.page !== page) { location.href = `${c.page}?comment=${encodeURIComponent(c.id)}`; return; }
      const el = find(c);
      if (shown(el)) el.scrollIntoView({ block: 'center' });
      else if (c.target?.scrollY != null) scrollTo(0, c.target.scrollY);
      setTimeout(() => openNote(c.id), 300);
    }
    document.addEventListener('click', (e) => {
      const t = e.target.closest?.('[data-cm], [data-pin], [data-go]');
      if (!t || !ours(t)) return;
      if (t.dataset.pin) return openNote(t.dataset.pin);
      if (t.dataset.go) return goTo(notes.find((x) => x.id === t.dataset.go));
      if (t.dataset.cm === 'cancel') { hover.classList.remove('picked'); closeBox(); }
      if (t.dataset.cm === 'close') setOn(false);
      if (t.dataset.cm === 'reveal') api.reveal();
    });
    $('#cmShowDone').checked = showDone;
    $('#cmShowDone').addEventListener('change', (e) => {
      showDone = e.target.checked;
      try { localStorage.setItem('cm-show-done', showDone ? '1' : '0'); } catch {}
      renderPanel();
    });
    app.onToggled(({ state }) => setOn(state, true));

    api.list().then((l) => {
      notes = l; renderPanel();
      // Arrived from another page's comment list: open that note once the page has settled
      const id = new URLSearchParams(location.search).get('comment');
      const c = id && notes.find((x) => x.id === id);
      if (c) {
        history.replaceState(null, '', location.pathname + location.hash);
        setOn(true);
        setTimeout(() => goTo(c), 800);
      }
    }).catch(() => {});
  },
};
