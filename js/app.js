/*
 * app.js — giao diện trang điểm danh.
 * Không gửi dữ liệu đi đâu: không fetch/XHR, không ảnh/font ngoài, không analytics
 * (CSP trong index.html chặn mọi kết nối). Chỉ danh sách hội viên được lưu, trong localStorage của trình duyệt này.
 */
(function () {
  'use strict';
  const C = window.DiemDanhCore;
  const SAMPLE = window.DIEM_DANH_MAU;
  const STORE_KEY = 'diem-danh-share:hoi-vien:v1';
  const $ = (id) => document.getElementById(id);

  if (!C) {
    document.body.prepend(Object.assign(document.createElement('p'), {
      textContent: 'Không tải được js/core.js. Hãy mở trang từ đúng thư mục có đủ các file của tool.',
    }));
    return;
  }

  const el = {
    members: $('members'), shares: $('shares'),
    membersStatus: $('members-status'), sharesStatus: $('shares-status'),
    btnSample: $('btn-sample'), btnClearMembers: $('btn-clear-members'), btnClearShares: $('btn-clear-shares'),
    postUrl: $('post-url'), btnCheck: $('btn-check'), btnCancel: $('btn-cancel'),
    extPill: $('ext-pill'), extGuide: $('ext-guide'), extGuideTitle: $('ext-guide-title'), extGuideLead: $('ext-guide-lead'),
    btnHideGuide: $('btn-hide-guide'), btnShowGuide: $('btn-show-guide'), btnRecheckExt: $('btn-recheck-ext'),
    checkProgress: $('check-progress'), checkStage: $('check-stage'), checkNote: $('check-note'),
    checkError: $('check-error'), checkErrorTitle: $('check-error-title'), checkErrorBody: $('check-error-body'),
    empty: $('empty'), summary: $('summary'), groups: $('groups'),
    tallyX: $('tally-x'), tallyY: $('tally-y'), tallyK: $('tally-k'), tallyCheck: $('tally-check'),
    segs: Array.from(document.querySelectorAll('#bar .seg')),
    scan: $('scan'), warnings: $('warnings'),
    btnCopyAll: $('btn-copy-all'), btnCopyNot: $('btn-copy-not'), copyMsg: $('copy-msg'),
    tabs: Array.from(document.querySelectorAll('[role="tab"]')),
    panel: $('panel'), groupDesc: $('group-desc'), tableWrap: $('table-wrap'), table: $('table'), groupEmpty: $('group-empty'),
  };

  const MIN_EXT_VERSION = '1.0.0';
  const WEB_TO_EXT = 'diem-danh-share:web->ext';
  const EXT_TO_WEB = 'diem-danh-share:ext->web';

  const state = {
    members: C.parseMembers(''),
    shares: C.parseShares(''),
    result: null,
    group: 'shared',
    saveNote: '',
    saveOk: true,
    pasteNote: { members: '', shares: '' },
    fromPaste: { members: false, shares: false },
    ext: { status: 'checking', version: '' },
    scan: { active: false, jobId: '', stage: 'idle', seenCount: 0, fbCount: '', hidden: false, startedAt: 0, timer: null },
  };

  const fmt = (n) => Number(n).toLocaleString('vi-VN');
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Tạo phần tử DOM; chuỗi con luôn được chèn dưới dạng chữ (không bao giờ là HTML). */
  function h(tag, props) {
    const node = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (let i = 2; i < arguments.length; i++) appendChild(node, arguments[i]);
    return node;
  }
  function appendChild(node, c) {
    if (c == null || c === false || c === '') return;
    if (Array.isArray(c)) c.forEach((x) => appendChild(node, x));
    else node.append(c instanceof Node ? c : String(c));
  }

  const shortUrl = (url) => url.replace(/^https?:\/\/(www\.)?/i, '');
  function extLink(url, text, title) {
    return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', title: title || null },
      text || shortUrl(url));
  }

  // ---------- Lưu danh sách hội viên ----------

  function readSaved() {
    try { return window.localStorage.getItem(STORE_KEY) || ''; } catch (e) { return ''; }
  }
  function writeSaved(text) {
    try {
      if (text.trim()) window.localStorage.setItem(STORE_KEY, text);
      else window.localStorage.removeItem(STORE_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  function applyMembers() {
    const text = el.members.value;
    state.members = C.parseMembers(text);
    const ok = writeSaved(text);
    state.saveOk = ok;
    state.saveNote = !text.trim() ? '' : ok ? 'Đã lưu trên trình duyệt này.' : 'Không lưu được vào trình duyệt này (bộ nhớ bị chặn hoặc đầy). Lần sau sẽ phải dán lại.';
  }
  function applyShares() {
    state.shares = C.parseShares(el.shares.value);
  }

  // ---------- Dán từ bảng tính: lấy link từ ô có gắn hyperlink ----------

  function countFbLinks(text) {
    let n = 0;
    for (const line of String(text).split(/\r\n|\n|\r/)) {
      for (const cell of line.split('\t')) {
        const f = C.findLink(cell);
        if (f && f.kind === 'fb') n++;
      }
    }
    return n;
  }
  function cellText(cell) {
    cell.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
    let text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
    const shown = C.findLink(text);
    if (!shown || shown.kind !== 'fb') {
      for (const a of Array.from(cell.querySelectorAll('a[href]'))) {
        const href = (a.getAttribute('href') || '').trim();
        const f = C.findLink(href);
        if (f && f.kind === 'fb') { text = text ? text + ' ' + href : href; break; }
      }
    }
    return text.replace(/\t/g, ' ');
  }
  /** Bảng HTML trong clipboard -> văn bản TSV. DOMParser tạo tài liệu "chết": không chạy script, không tải ảnh. */
  function htmlTableToText(html) {
    let doc;
    try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { return ''; }
    const rows = Array.from(doc.querySelectorAll('tr'));
    return rows.map((tr) => {
      const out = [];
      for (const cell of Array.from(tr.children)) {
        if (cell.tagName !== 'TD' && cell.tagName !== 'TH') continue;
        out.push(cellText(cell));
        const span = Math.min(parseInt(cell.getAttribute('colspan') || '1', 10) || 1, 50);
        for (let i = 1; i < span; i++) out.push('');
      }
      return out.join('\t');
    }).join('\n');
  }
  function insertText(ta, text) {
    ta.focus();
    let ok = false;
    // execCommand giữ được Ctrl+Z nhưng rất chậm với văn bản lớn (~1 giây cho 1.000 dòng) -> chỉ dùng khi văn bản nhỏ
    if (text.length < 20000) {
      try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
    }
    if (!ok) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  function onPaste(e, which) {
    state.pasteNote[which] = '';
    const dt = e.clipboardData;
    if (!dt) return;
    const html = dt.getData('text/html');
    if (!html || !/<a[\s>]/i.test(html) || !/<t[dh][\s>]/i.test(html)) return;
    const tsv = htmlTableToText(html);
    if (!tsv || countFbLinks(tsv) <= countFbLinks(dt.getData('text/plain') || '')) return;
    e.preventDefault();
    state.pasteNote[which] = 'Đã lấy link từ các ô có gắn link (hyperlink) trong bảng tính.';
    state.fromPaste[which] = true;
    insertText(e.target, tsv);
    state.fromPaste[which] = false;
  }

  // ---------- Hiển thị ----------

  const DESC = {
    shared: 'Hội viên có link trùng với một người trong danh sách share.',
    nameMatched: 'Hai bên ghi link khác dạng (một bên là id, bên kia là username) nhưng trùng tên với đúng một người. Mở hai link để chắc là cùng một người. Nhóm này chưa được tính vào X.',
    notShared: 'Hội viên chưa thấy trong danh sách share công khai. Có thể họ share ở chế độ không công khai, hoặc tài khoản quét không thấy.',
    invalid: 'Những dòng này không đối chiếu được và không tính vào Y. Sửa link trong bảng tính rồi dán lại. Bấm số dòng để chọn dòng đó trong ô 1.',
    outsiders: 'Người share có link không trùng với hội viên nào.',
  };

  function lineList(items) {
    const ls = items.slice(0, 6).map((x) => x.line);
    return 'dòng ' + ls.join(', ') + (items.length > ls.length ? ', …' : '');
  }
  function setStatus(node, parts) {
    node.replaceChildren();
    parts.filter(Boolean).forEach((p, i) => { if (i) node.append(' '); appendChild(node, p); });
  }
  function describeColumns(m) {
    if (m.ncol < 2) return '';
    const bits = [];
    if (m.columns.stt >= 0) bits.push('STT ở cột ' + (m.columns.stt + 1));
    if (m.columns.name.length) bits.push('tên ở cột ' + m.columns.name.map((c) => c + 1).join(' và '));
    if (m.columns.link >= 0) bits.push('link ở cột ' + (m.columns.link + 1));
    return bits.length ? 'Nhận ' + bits.join(', ') + '.' : '';
  }

  function renderMembersStatus() {
    const m = state.members;
    const saveNode = state.saveNote ? h('span', { class: state.saveOk ? 'ok' : 'warn' }, state.saveNote) : null;
    if (!el.members.value.trim()) { setStatus(el.membersStatus, [saveNode || 'Chưa có danh sách.']); return; }
    setStatus(el.membersStatus, [
      'Đọc được ' + fmt(m.rows.length) + ' dòng hội viên' + (m.header ? ' (đã bỏ dòng tiêu đề)' : '') + '.',
      describeColumns(m),
      state.pasteNote.members,
      saveNode,
    ]);
  }
  function renderSharesStatus() {
    const s = state.shares;
    if (!el.shares.value.trim()) { setStatus(el.sharesStatus, ['Chưa có danh sách người share.']); return; }
    setStatus(el.sharesStatus, [
      'Đọc được ' + fmt(s.sharers.length) + ' người share.',
      s.duplicateCount ? 'Bỏ ' + fmt(s.duplicateCount) + ' dòng trùng người.' : '',
      s.ignored.length ? h('span', { class: 'warn' }, 'Bỏ qua ' + fmt(s.ignored.length) + ' dòng không có link trang cá nhân (' + lineList(s.ignored) + ').') : null,
      state.pasteNote.shares,
    ]);
  }

  function renderScan(r) {
    const meta = r.shares.meta;
    const items = [];
    if (meta && meta.scanTime) items.push(['Quét lúc', meta.scanTime]);
    if (el.shares.value.trim()) items.push(['Tool thấy', fmt(r.shares.sharers.length) + ' người share']);
    if (meta && meta.fbCount) items.push(['Facebook báo', meta.fbCount]);
    if (meta && meta.postUrl) {
      const f = C.findLink(meta.postUrl);
      items.push(['Bài viết', f && f.kind === 'fb' ? extLink(meta.postUrl) : meta.postUrl]);
    }
    el.scan.replaceChildren();
    el.scan.hidden = !items.length;
    if (!items.length) return;
    el.scan.append(h('dl', null, items.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))));
    if (meta && meta.fbCount) {
      el.scan.append(h('p', { class: 'scan-note' }, 'Số Facebook báo gồm cả lượt share không công khai, nên thường nhiều hơn số tool thấy.'));
    }
  }

  function renderWarnings(r) {
    const items = [];
    const seeInvalid = () => h('button', { type: 'button', class: 'btn-text', 'data-goto': 'invalid' }, 'Xem nhóm Link hội viên lỗi');
    if (!el.shares.value.trim()) items.push(h('li', { class: 'info' }, 'Chưa có danh sách người share. Dán link bài viết rồi bấm Check (hoặc dán tay vào ô 2) để đối chiếu.'));
    if (r.duplicateCount) {
      items.push(h('li', null, fmt(r.duplicateCount) + ' dòng hội viên trùng link với dòng khác, mỗi link chỉ tính 1 lần. ', seeInvalid()));
    }
    const bad = r.groups.invalid.length - r.duplicateCount;
    if (bad > 0) items.push(h('li', null, fmt(bad) + ' dòng hội viên có link lỗi hoặc không có link, không tính vào Y. ', seeInvalid()));
    if (r.shares.ignored.length) {
      items.push(h('li', null, fmt(r.shares.ignored.length) + ' dòng trong danh sách người share không có link trang cá nhân nên bị bỏ qua.'));
    }
    el.warnings.replaceChildren(...items);
  }

  function renderSummary(r) {
    el.tallyX.textContent = fmt(r.X);
    el.tallyY.textContent = fmt(r.Y);
    el.tallyK.textContent = fmt(r.K);
    el.tallyCheck.hidden = r.K === 0;
    const pct = (n) => (r.Y ? (n / r.Y) * 100 : 0).toFixed(3) + '%';
    el.segs[0].style.width = pct(r.X);
    el.segs[1].style.width = pct(r.K);
    el.segs[2].style.width = pct(r.groups.notShared.length);
    renderScan(r);
    renderWarnings(r);
  }

  function renderTabs(r) {
    for (const tab of el.tabs) {
      const g = tab.dataset.group;
      const on = g === state.group;
      tab.querySelector('.n').textContent = fmt(r.groups[g].length);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (on) el.panel.setAttribute('aria-labelledby', tab.id);
    }
  }

  // ---------- Bảng của từng nhóm ----------

  const lineBtn = (line) => h('button', { type: 'button', class: 'line-btn', 'data-line': line, title: 'Chọn dòng này trong ô danh sách hội viên' }, String(line));
  const dupText = (it) => (it.dupLines && it.dupLines.length ? 'Link này còn ở dòng ' + it.dupLines.join(', ') + ' (chỉ tính 1 lần)' : '');
  function memberName(it) {
    if (it.member.name) return it.member.name;
    if (it.sharer && it.sharer.name) return h('span', { class: 'muted' }, 'Tên trên Facebook: ' + it.sharer.name);
    return h('span', { class: 'muted' }, '(không có tên)');
  }
  function memberCols(rest) {
    const cols = [{ head: 'Dòng', cls: 'num', cell: (it) => lineBtn(it.member.line) }];
    if (state.members.columns.stt >= 0) cols.push({ head: 'STT', cls: 'num', cell: (it) => it.member.stt });
    cols.push({ head: 'Tên', cls: 'name', cell: memberName });
    return cols.concat(rest);
  }
  const memberLink = (it) => extLink(it.member.url, null, it.member.link);
  const COLUMNS = {
    shared: () => memberCols([
      { head: 'Link', cls: 'link', cell: memberLink },
      { head: 'Ghi chú', cls: 'note', optional: true, cell: dupText },
    ]),
    nameMatched: () => memberCols([
      { head: 'Link hội viên', cls: 'link', cell: memberLink },
      { head: 'Người share trùng tên', cls: 'link', cell: (it) => [it.sharer.name || '(không rõ tên)', h('span', { class: 'sub' }, extLink(it.sharer.url))] },
      { head: 'Ghi chú', cls: 'note', optional: true, cell: dupText },
    ]),
    notShared: () => memberCols([
      { head: 'Link', cls: 'link', cell: memberLink },
      { head: 'Ghi chú', cls: 'note', optional: true, cell: (it) => it.note },
    ]),
    invalid: () => memberCols([
      { head: 'Link đã nhập', cls: 'raw', cell: (it) => it.member.link || h('span', { class: 'muted' }, '(trống)') },
      { head: 'Lý do', cls: 'reason', cell: (it) => it.reason },
      { head: 'Ghi chú', cls: 'note', optional: true, cell: (it) => it.note },
    ]),
    outsiders: () => [
      { head: 'Tên trên Facebook', cls: 'name', cell: (it) => it.sharer.name || h('span', { class: 'muted' }, '(không rõ tên)') },
      { head: 'Link', cls: 'link', cell: (it) => extLink(it.sharer.url) },
      { head: 'Ghi chú', cls: 'note', optional: true, cell: (it) => it.note },
    ],
  };

  function renderTable(r) {
    const g = state.group;
    const items = r.groups[g];
    // Cột ghi chú chỉ hiện khi có ít nhất một dòng có ghi chú
    const cols = COLUMNS[g]().filter((c) => !c.optional || items.some((it) => !!c.cell(it)));
    el.groupDesc.textContent = DESC[g];
    el.groupEmpty.hidden = items.length > 0;
    el.tableWrap.hidden = items.length === 0;
    const thead = el.table.tHead;
    const tbody = el.table.tBodies[0];
    thead.replaceChildren(h('tr', null, cols.map((c) => h('th', { scope: 'col' }, c.head))));
    const frag = document.createDocumentFragment();
    for (const it of items) frag.append(h('tr', null, cols.map((c) => h('td', { class: c.cls || null }, c.cell(it)))));
    tbody.replaceChildren(frag);
    el.tableWrap.scrollTop = 0;
  }

  function render() {
    const r = (state.result = C.compare(state.members, state.shares));
    renderMembersStatus();
    renderSharesStatus();
    el.copyMsg.textContent = '';
    const has = state.members.rows.length > 0;
    el.empty.hidden = has;
    el.summary.hidden = !has;
    el.groups.hidden = !has;
    if (!has) return;
    renderSummary(r);
    renderTabs(r);
    renderTable(r);
  }

  function selectGroup(g) {
    state.group = g;
    renderTabs(state.result);
    renderTable(state.result);
  }

  /** Chọn (bôi đen) dòng số `line` trong ô danh sách hội viên để người dùng sửa. */
  function selectLine(ta, line) {
    const text = ta.value;
    let start = 0;
    for (let i = 1; i < line; i++) {
      const nl = text.indexOf('\n', start);
      if (nl < 0) { start = text.length; break; }
      start = nl + 1;
    }
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    if (text[end - 1] === '\r') end--;
    ta.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(start, end);
    const lh = parseFloat(window.getComputedStyle(ta).lineHeight) || 24;
    ta.scrollTop = Math.max(0, (line - 3) * lh);
  }

  // ---------- Copy ra Excel / Google Sheets ----------

  async function writeClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* thử cách dự phòng bên dưới */ }
    const ta = h('textarea', { readonly: true, 'aria-hidden': 'true' });
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  function showCopyMsg(text, warn) {
    el.copyMsg.textContent = text;
    el.copyMsg.classList.toggle('warn', !!warn);
  }
  async function copyResult(which) {
    const r = state.result;
    if (!r) return;
    const g = r.groups;
    if (which === 'notShared' && !g.notShared.length) { showCopyMsg('Không có ai trong danh sách chưa thấy share.', true); return; }
    const ok = await writeClipboard(C.toTSV(r, which));
    if (!ok) { showCopyMsg('Trình duyệt không cho copy. Hãy bấm lại.', true); return; }
    const total = C.GROUP_ORDER.reduce((n, k) => n + g[k].length, 0);
    showCopyMsg(which === 'notShared'
      ? 'Đã copy ' + fmt(g.notShared.length) + ' người chưa thấy share. Dán vào Excel hoặc Google Sheets.'
      : 'Đã copy toàn bộ kết quả (' + fmt(total) + ' dòng chi tiết). Dán vào Excel hoặc Google Sheets.');
  }

  // ---------- Sự kiện ----------

  const debounce = (fn, ms) => {
    let t = 0;
    const run = () => { clearTimeout(t); t = setTimeout(fn, ms); };
    run.cancel = () => clearTimeout(t);
    return run;
  };
  const later = {
    members: debounce(() => { applyMembers(); render(); }, 120),
    shares: debounce(() => { applyShares(); render(); }, 120),
  };
  // Sửa tay (không qua dán bảng có hyperlink) thì bỏ câu "Đã lấy link từ các ô có gắn link"
  const onInput = (which) => () => {
    if (state.fromPaste[which]) state.fromPaste[which] = false;
    else state.pasteNote[which] = '';
    later[which]();
  };
  el.members.addEventListener('input', onInput('members'));
  el.shares.addEventListener('input', onInput('shares'));
  el.members.addEventListener('paste', (e) => onPaste(e, 'members'));
  el.shares.addEventListener('paste', (e) => onPaste(e, 'shares'));

  el.btnSample.addEventListener('click', () => {
    const own = (el.members.value.trim() && el.members.value !== SAMPLE.members) || (el.shares.value.trim() && el.shares.value !== SAMPLE.shares);
    if (own && !window.confirm('Thay nội dung hai ô bằng dữ liệu mẫu? Danh sách hội viên đang lưu trên trình duyệt này sẽ bị thay bằng danh sách mẫu.')) return;
    el.members.value = SAMPLE.members;
    el.shares.value = SAMPLE.shares;
    later.members.cancel();
    later.shares.cancel();
    state.pasteNote = { members: '', shares: '' };
    applyMembers();
    applyShares();
    render();
  });
  el.btnClearMembers.addEventListener('click', () => {
    if (el.members.value.trim() && !window.confirm('Xoá danh sách hội viên khỏi ô này và khỏi trình duyệt này?')) return;
    el.members.value = '';
    later.members.cancel();
    state.pasteNote.members = '';
    applyMembers();
    state.saveOk = true;
    state.saveNote = 'Đã xoá danh sách khỏi trình duyệt này.';
    render();
    el.members.focus();
  });
  el.btnClearShares.addEventListener('click', () => {
    el.shares.value = '';
    later.shares.cancel();
    state.pasteNote.shares = '';
    applyShares();
    render();
    el.shares.focus();
  });
  el.btnCopyAll.addEventListener('click', () => copyResult('all'));
  el.btnCopyNot.addEventListener('click', () => copyResult('notShared'));

  el.tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectGroup(tab.dataset.group));
    tab.addEventListener('keydown', (e) => {
      const n = el.tabs.length;
      const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (j < 0) return;
      e.preventDefault();
      selectGroup(el.tabs[j].dataset.group);
      el.tabs[j].focus();
    });
  });
  el.table.addEventListener('click', (e) => {
    const b = e.target.closest('[data-line]');
    if (b) selectLine(el.members, Number(b.getAttribute('data-line')));
  });
  el.warnings.addEventListener('click', (e) => {
    const b = e.target.closest('[data-goto]');
    if (!b) return;
    selectGroup(b.getAttribute('data-goto'));
    el.tabs.find((t) => t.dataset.group === state.group).focus();
  });

  // ---------- Tiện ích Quét share (Extension): phát hiện, tiến độ, huỷ & báo lỗi ----------

  let reqCounter = 0;
  const pendingReqs = new Map();

  function compareSemver(vA, vB) {
    const pa = String(vA || '0.0.0').split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(vB || '0.0.0').split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  function postOrigin() {
    const o = window.location.origin;
    return o && o !== 'null' ? o : '*';
  }

  function sendExtRequest(type, extra, timeoutMs) {
    return new Promise((resolve) => {
      if (window.location.protocol === 'file:') {
        resolve({ ok: false, code: 'FILE_PROTOCOL' });
        return;
      }
      const reqId = 'req-' + (++reqCounter) + '-' + Date.now();
      const timer = setTimeout(() => {
        pendingReqs.delete(reqId);
        resolve({ ok: false, code: 'NO_EXT_RESPONSE' });
      }, timeoutMs || 600);
      pendingReqs.set(reqId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      window.postMessage(Object.assign({ __channel: WEB_TO_EXT, type, reqId }, extra || {}), postOrigin());
    });
  }

  function setExtState(status, version, autoOpenGuide) {
    state.ext.status = status;
    state.ext.version = version || '';
    if (!el.extPill) return;
    el.extPill.setAttribute('data-state', status);

    if (status === 'ready') {
      el.extPill.textContent = '✓ Đã cài tiện ích v' + version;
      el.extGuide.hidden = true;
      el.btnShowGuide.hidden = false;
      el.btnShowGuide.textContent = 'Hướng dẫn tiện ích';
      return;
    }

    if (status === 'outdated') {
      el.extPill.textContent = 'Tiện ích bản cũ (v' + version + ')';
      el.extGuideTitle.textContent = 'Tiện ích Quét share trên máy đang là bản cũ (v' + version + ' — cần v' + MIN_EXT_VERSION + '+)';
      el.extGuideLead.textContent = 'Hãy tải gói tiện ích mới bên dưới, giải nén đè (hoặc nạp lại trong trang quản lý tiện ích) rồi bấm Kiểm tra lại:';
      if (autoOpenGuide) el.extGuide.hidden = false;
      el.btnShowGuide.hidden = !el.extGuide.hidden;
      el.btnShowGuide.textContent = 'Cách cập nhật tiện ích';
      return;
    }

    const isFile = window.location.protocol === 'file:';
    el.extPill.textContent = isFile ? 'Đang mở bằng file://' : 'Chưa cài tiện ích';
    el.extGuideTitle.textContent = isFile
      ? 'Cần mở trang qua link web cố định (hoặc localhost) để dùng nút Check'
      : 'Máy này chưa cài tiện ích Quét share';
    el.extGuideLead.textContent = isFile
      ? 'Trình duyệt không gắn tiện ích vào file mở trực tiếp từ ổ cứng (file://). Hãy mở bằng link web chính thức (hoặc http://localhost) và cài tiện ích theo 4 bước dưới đây; tại đây bạn vẫn dán tay được danh sách vào ô 2:'
      : 'Cài một lần duy nhất trên Chrome, Edge hoặc Cốc Cốc để nút Check tự mở bài và lấy danh sách người share:';
    if (autoOpenGuide) el.extGuide.hidden = false;
    el.btnShowGuide.hidden = !el.extGuide.hidden;
    el.btnShowGuide.textContent = 'Cách cài tiện ích';
  }

  async function detectExtension(openGuideOnMissing) {
    const domVer = document.documentElement.getAttribute('data-diem-danh-ext') || '';
    const res = await sendExtRequest('PING', null, 450);
    const ver = (res && res.ok && res.version) ? res.version : domVer;
    if (ver) {
      if (compareSemver(ver, MIN_EXT_VERSION) < 0) {
        setExtState('outdated', ver, true);
        return 'outdated';
      }
      setExtState('ready', ver, false);
      return 'ready';
    }
    setExtState('missing', '', !!openGuideOnMissing);
    return 'missing';
  }

  function fmtElapsed(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function renderScanProgress() {
    if (!state.scan.active) return;
    const elapsed = fmtElapsed(Date.now() - state.scan.startedAt);
    const fb = state.scan.fbCount ? ' · Facebook báo: ' + state.scan.fbCount : '';
    let txt;
    if (state.scan.stage === 'opening_post') {
      txt = 'Đang mở bài viết trên Facebook… (' + elapsed + ')';
    } else if (state.scan.stage === 'opening_dialog') {
      txt = 'Đang mở khung lượt chia sẻ…' + fb + ' (' + elapsed + ')';
    } else {
      txt = 'Đang cuộn danh sách — đã thấy ' + fmt(state.scan.seenCount) + ' người' + fb + ' (' + elapsed + ')';
      if (state.scan.hidden) txt += ' · Hãy để cửa sổ Facebook hiện trên màn hình để tải tiếp';
    }
    el.checkStage.textContent = txt;
  }

  function clearCheckMessages() {
    el.checkError.hidden = true;
    el.checkErrorTitle.textContent = '';
    el.checkErrorBody.textContent = '';
    el.checkNote.hidden = true;
    el.checkNote.textContent = '';
  }

  function showCheckNote(text) {
    el.checkError.hidden = true;
    el.checkNote.textContent = text;
    el.checkNote.hidden = !text;
  }

  function describeScanError(code, subreason, fbCount) {
    switch (code) {
      case 'NOT_LOGGED_IN':
        return {
          title: 'Chưa đăng nhập Facebook trên trình duyệt này',
          body: 'Tiện ích mở bài viết nhưng trình duyệt hiện chưa đăng nhập Facebook (hoặc phiên đăng nhập đã hết hạn). Hãy mở facebook.com ở một tab mới trên chính trình duyệt này, đăng nhập vào tài khoản Facebook của bạn, rồi quay lại bấm Check.'
        };
      case 'INVALID_POST_URL':
        if (subreason === 'empty') {
          return {
            title: 'Link không phải bài viết (ô link đang để trống)',
            body: 'Bạn chưa dán địa chỉ bài viết cần điểm danh. Hãy mở bài viết trên trang cá nhân Facebook, sao chép liên kết bài viết rồi dán vào ô trên trước khi bấm Check.'
          };
        }
        if (subreason === 'group') {
          return {
            title: 'Link không phải bài viết trên trang cá nhân (đang là link Nhóm)',
            body: 'Địa chỉ vừa dán thuộc một Nhóm Facebook, trong khi công cụ chỉ hỗ trợ bài đăng trên trang cá nhân. Hãy lấy đúng link bài viết trên trang cá nhân rồi bấm Check lại.'
          };
        }
        if (subreason === 'profile') {
          return {
            title: 'Link không phải bài viết (đang là link trang cá nhân)',
            body: 'Bạn vừa dán link trang cá nhân chứ không phải một bài viết cụ thể. Hãy mở đúng bài viết trên Facebook, bấm vào mốc thời gian đăng bài (hoặc nút Chia sẻ → Sao chép liên kết) để lấy link bài viết rồi dán lại.'
          };
        }
        if (subreason === 'story') {
          return {
            title: 'Link không phải bài viết thường (đang là link Tin / Story)',
            body: 'Tin (Story) không có khung danh sách người chia sẻ công khai như bài viết trên trang cá nhân. Hãy dán link bài viết đăng trên trang cá nhân rồi bấm Check lại.'
          };
        }
        if (subreason === 'short-domain') {
          return {
            title: 'Link không phải địa chỉ bài viết trên facebook.com',
            body: 'Link rút gọn tên miền ngoài (fb.me / fb.watch / m.me) không đọc trực tiếp được. Hãy mở link đó trên trình duyệt để chuyển sang địa chỉ facebook.com đầy đủ, copy địa chỉ trên thanh URL rồi dán lại.'
          };
        }
        return {
          title: 'Link không phải bài viết Facebook',
          body: 'Địa chỉ vừa nhập không phải link một bài viết trên trang cá nhân Facebook. Hãy mở bài viết trên facebook.com, bấm Chia sẻ → Sao chép liên kết (hoặc copy thanh địa chỉ của bài viết) rồi dán lại vào ô trên.'
        };
      case 'POST_UNAVAILABLE':
        return {
          title: 'Bài viết không mở được hoặc không để công khai',
          body: 'Facebook báo nội dung không hiển thị với tài khoản đang dùng — có thể link bị hỏng, bài đã xoá, hoặc bài đang để chế độ Chỉ mình tôi / Bạn bè (mà tài khoản đang quét chưa kết bạn). Hãy kiểm tra bài viết trên Facebook và đảm bảo bài để chế độ Công khai rồi bấm Check lại.'
        };
      case 'NO_SHARES':
        if (subreason === 'only-author') {
          return {
            title: 'Bài viết chưa có lượt chia sẻ công khai nào từ người khác',
            body: 'Khung lượt chia sẻ hiện chỉ có chính tác giả bài gốc tự chia sẻ lại bài của mình, chưa có hội viên nào khác chia sẻ công khai. Hãy nhắc hội viên chia sẻ ở chế độ Công khai rồi bấm Check lại.'
          };
        }
        return {
          title: 'Bài viết không có lượt chia sẻ nào hiển thị',
          body: 'Chưa có ai chia sẻ bài viết này, hoặc tất cả lượt chia sẻ đều để chế độ Bạn bè / Chỉ mình tôi nên Facebook không cho xem danh sách' +
            (fbCount ? ' (Facebook đang ghi nhận “' + fbCount + '” tính cả lượt chia sẻ riêng tư)' : '') +
            '. Hãy nhắc hội viên chuyển bài share sang chế độ Công khai rồi bấm Check lại.'
        };
      case 'NO_SHARE_DIALOG':
        return {
          title: 'Không thấy khung “lượt chia sẻ” của bài viết',
          body: 'Tiện ích đã mở bài viết nhưng không mở được khung danh sách người chia sẻ (nút lượt chia sẻ không phản hồi hoặc khung bị đóng giữa chừng). Hãy kiểm tra trên Facebook xem dòng “… lượt chia sẻ” của bài có mở được không rồi bấm Check lại; nếu cần gấp vẫn có thể dán tay danh sách vào ô dự phòng bên dưới.'
        };
      case 'UNRECOGNIZED_UI':
        return {
          title: 'Không nhận diện được người share (Facebook đổi giao diện)',
          body: 'Đã mở trang bài viết/khung chia sẻ nhưng không tách được trang cá nhân người share — nhiều khả năng Facebook đã thay đổi cấu trúc giao diện. Hãy báo cho người phụ trách kỹ thuật cập nhật tiện ích; trong lúc chờ sửa, bạn vẫn có thể dán tay danh sách Tên và Link vào ô dự phòng bên dưới.'
        };
      case 'TIMEOUT':
        return {
          title: 'Quá thời gian chờ phản hồi từ Facebook',
          body: 'Đã hết thời gian chờ mà trang bài viết hoặc danh sách chia sẻ vẫn chưa tải xong (do mạng chậm, cửa sổ Facebook bị che khuất/thu nhỏ làm ngừng tải, hoặc bài quá lớn). Tab Facebook đã được đóng tự động. Hãy kiểm tra mạng, giữ cửa sổ Facebook hiện trên màn hình rồi bấm Check lại.'
        };
      case 'BUSY':
        return {
          title: 'Tiện ích đang bận quét một bài khác',
          body: 'Đang có một lượt quét khác chạy trên trình duyệt này. Hãy chờ lượt đó xong hoặc bấm Huỷ ở tab đang quét rồi thử lại.'
        };
      case 'FORBIDDEN_ORIGIN':
        return {
          title: 'Trang hiện tại chưa được cấp quyền gọi tiện ích',
          body: 'Tiện ích chỉ nhận lệnh từ đúng link chính thức của trang Điểm danh share hoặc bản chạy local khi phát triển. Hãy mở đúng link chính thức rồi bấm Check.'
        };
      default:
        return {
          title: 'Không liên lạc được với tiện ích Quét share',
          body: 'Tiện ích vừa được cài lại hoặc tạm ngưng. Hãy nhấn F5 tải lại trang web này rồi bấm Check lại.'
        };
    }
  }

  function showScanError(code, subreason, fbCount) {
    const info = describeScanError(code, subreason, fbCount);
    el.checkNote.hidden = true;
    el.checkErrorTitle.textContent = info.title;
    el.checkErrorBody.textContent = info.body;
    el.checkError.hidden = false;
  }

  function enterScanningUi(jobId) {
    clearCheckMessages();
    state.scan.active = true;
    state.scan.jobId = jobId || '';
    state.scan.stage = 'opening_post';
    state.scan.seenCount = 0;
    state.scan.fbCount = '';
    state.scan.hidden = false;
    state.scan.startedAt = Date.now();
    el.btnCheck.disabled = true;
    el.postUrl.disabled = true;
    el.btnCancel.disabled = false;
    el.btnCancel.textContent = 'Huỷ';
    el.checkProgress.hidden = false;
    renderScanProgress();
    clearInterval(state.scan.timer);
    state.scan.timer = setInterval(renderScanProgress, 1000);
  }

  function exitScanningUi() {
    state.scan.active = false;
    state.scan.jobId = '';
    state.scan.stage = 'idle';
    clearInterval(state.scan.timer);
    state.scan.timer = null;
    el.checkProgress.hidden = true;
    el.btnCheck.disabled = false;
    el.postUrl.disabled = false;
    el.btnCancel.disabled = false;
    el.btnCancel.textContent = 'Huỷ';
  }

  async function onCheckClick() {
    if (state.scan.active) return;
    clearCheckMessages();

    const extStatus = await detectExtension(true);
    if (extStatus !== 'ready') {
      el.extGuide.hidden = false;
      el.btnShowGuide.hidden = true;
      el.extGuide.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
      return;
    }

    const rawUrl = el.postUrl.value;
    enterScanningUi('');

    const customOpts = window.__DIEM_DANH_SCAN_OPTIONS__ || null;
    const res = await sendExtRequest('START_SCAN', { postUrl: rawUrl, options: customOpts }, 5000);
    if (!state.scan.active) return; // Người dùng đã bấm Huỷ ngay lập tức

    if (!res || !res.ok) {
      exitScanningUi();
      if (!res || res.code === 'NO_EXT_RESPONSE' || res.code === 'EXT_DISCONNECTED') {
        await detectExtension(true);
        if (state.ext.status !== 'ready') return;
      }
      showScanError((res && res.code) || 'EXT_DISCONNECTED', res && res.subreason, res && res.fbCount);
      return;
    }

    state.scan.jobId = res.jobId || '';
    state.scan.stage = res.stage || 'opening_post';
    renderScanProgress();
  }

  async function onCancelClick() {
    if (!state.scan.active) return;
    el.btnCancel.disabled = true;
    el.btnCancel.textContent = 'Đang huỷ…';
    await sendExtRequest('CANCEL_SCAN', null, 3000);
    exitScanningUi();
    showCheckNote('Đã huỷ quét và đóng tab Facebook. Trang đã về trạng thái chờ.');
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.__channel !== EXT_TO_WEB) return;
    const msg = ev.data;

    if (msg.type === 'EXT_READY') {
      const ver = msg.version || document.documentElement.getAttribute('data-diem-danh-ext') || '';
      if (ver) {
        setExtState(compareSemver(ver, MIN_EXT_VERSION) < 0 ? 'outdated' : 'ready', ver, compareSemver(ver, MIN_EXT_VERSION) < 0);
      }
      return;
    }

    if (msg.type === 'EXT_RESPONSE' && msg.reqId && pendingReqs.has(msg.reqId)) {
      const fn = pendingReqs.get(msg.reqId);
      pendingReqs.delete(msg.reqId);
      fn(msg);
      return;
    }

    if (msg.type === 'SCAN_PROGRESS') {
      if (!state.scan.active) return;
      if (msg.jobId && state.scan.jobId && msg.jobId !== state.scan.jobId) return;
      state.scan.stage = msg.stage || state.scan.stage;
      if (typeof msg.seenCount === 'number') state.scan.seenCount = msg.seenCount;
      if (msg.fbCount) state.scan.fbCount = msg.fbCount;
      state.scan.hidden = !!msg.hidden;
      renderScanProgress();
      return;
    }

    if (msg.type === 'SCAN_TAB_CLOSED') {
      if (!state.scan.active) return;
      exitScanningUi();
      showCheckNote('Cửa sổ bài viết Facebook đã đóng trước khi quét xong. Trang đã về trạng thái chờ.');
      return;
    }

    if (msg.type === 'SCAN_RESULT') {
      if (!state.scan.active) return;
      if (msg.jobId && state.scan.jobId && msg.jobId !== state.scan.jobId) return;
      exitScanningUi();
      if (!msg.ok) {
        showScanError(msg.code || 'UNRECOGNIZED_UI', msg.subreason || '', msg.fbCount || '');
        return;
      }
      // Đưa dữ liệu người share vào đúng ô #shares và phát sự kiện input theo hợp đồng Phase 1.
      el.shares.value = msg.tsv || '';
      state.pasteNote.shares = '';
      el.shares.dispatchEvent(new Event('input', { bubbles: true }));
      later.shares.cancel();
      applyShares();
      render();
      showCheckNote(
        'Đã quét xong: thấy ' + fmt(msg.count || state.shares.sharers.length) + ' người share công khai' +
        (msg.fbCount ? ' (Facebook báo: ' + msg.fbCount + ')' : '') + '. Tab Facebook đã tự đóng.'
      );
      if (state.members.rows.length > 0) {
        el.summary.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
      }
    }
  });

  el.btnCheck.addEventListener('click', onCheckClick);
  el.postUrl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onCheckClick();
    }
  });
  el.btnCancel.addEventListener('click', onCancelClick);
  el.btnHideGuide.addEventListener('click', () => {
    el.extGuide.hidden = true;
    el.btnShowGuide.hidden = false;
  });
  el.btnShowGuide.addEventListener('click', () => {
    el.extGuide.hidden = false;
    el.btnShowGuide.hidden = true;
  });
  el.btnRecheckExt.addEventListener('click', async () => {
    const st = await detectExtension(true);
    if (st === 'ready') showCheckNote('Đã kết nối tiện ích Quét share v' + state.ext.version + '. Bạn có thể bấm Check ngay.');
  });

  // ---------- Khởi động ----------

  const saved = readSaved();
  if (saved) {
    el.members.value = saved;
    state.saveNote = 'Đã mở lại danh sách lưu trên trình duyệt này.';
  }
  state.members = C.parseMembers(el.members.value);
  state.shares = C.parseShares(el.shares.value);
  render();
  detectExtension(window.location.protocol === 'http:' || window.location.protocol === 'https:');
})();
