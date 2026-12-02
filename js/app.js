/*
 * app.js — giao diện trang điểm danh.
 * Hai chế độ trên cùng trang:
 *   1) Kiểm link share hội viên nộp (chế độ chính, từ Phase 4 cập nhật)
 *   2) Quét khung lượt chia sẻ / Dán tay (giữ nguyên Phase 1 & 3)
 * Không gửi dữ liệu đi đâu: không fetch/XHR, không ảnh/font ngoài, không analytics.
 * Chỉ danh sách hội viên được lưu, trong localStorage của trình duyệt này.
 */
(function () {
  'use strict';
  const C = window.DiemDanhCore;
  const S = window.DiemDanhSubmit;
  const SAMPLE = window.DIEM_DANH_MAU;
  const STORE_KEY = 'diem-danh-share:hoi-vien:v1';
  const $ = (id) => document.getElementById(id);

  if (!C) {
    document.body.prepend(Object.assign(document.createElement('p'), {
      textContent: 'Không tải được js/core.js. Hãy mở trang từ đúng thư mục có đủ các file của tool.',
    }));
    return;
  }

  const isLocalDev = window.location.protocol === 'http:' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const el = {
    // Thanh chuyển chế độ
    btnModeSubmit: $('btn-mode-submit'),
    btnModeScan: $('btn-mode-scan'),
    step2Label: $('step2-label'),
    modeSubmitPanel: $('mode-submit-panel'),
    modeScanPanel: $('mode-scan-panel'),
    submitResult: $('submit-result'),
    scanResult: $('scan-result'),

    // Ô 1 — danh sách hội viên (dùng chung)
    members: $('members'),
    membersStatus: $('members-status'),
    btnSample: $('btn-sample'),
    btnClearMembers: $('btn-clear-members'),

    // Tiện ích mở rộng (dùng chung)
    extPill: $('ext-pill'),
    extGuide: $('ext-guide'),
    extGuideTitle: $('ext-guide-title'),
    extGuideLead: $('ext-guide-lead'),
    extStepsInstall: $('ext-steps-install'),
    extStepsIncognito: $('ext-steps-incognito'),
    btnDownloadZip: $('btn-download-zip'),
    linkFullGuide: $('link-full-guide'),
    btnHideGuide: $('btn-hide-guide'),
    btnShowGuide: $('btn-show-guide'),
    btnShowGuideSub: $('btn-show-guide-sub'),
    btnRecheckExt: $('btn-recheck-ext'),

    // Chế độ chính: Kiểm link share hội viên nộp
    origPostUrl: $('orig-post-url'),
    btnVerify: $('btn-verify'),
    btnVerifyCancel: $('btn-verify-cancel'),
    verifyProgress: $('verify-progress'),
    verifyStage: $('verify-stage'),
    verifyBarFill: $('verify-bar-fill'),
    verifyNote: $('verify-note'),
    verifyError: $('verify-error'),
    verifyErrorTitle: $('verify-error-title'),
    verifyErrorBody: $('verify-error-body'),
    submissions: $('submissions'),
    submissionsStatus: $('submissions-status'),
    btnClearSubmissions: $('btn-clear-submissions'),
    submitEmpty: $('submit-empty'),
    submitSummary: $('submit-summary'),
    submitGroups: $('submit-groups'),
    subTallyX: $('sub-tally-x'),
    subTallyY: $('sub-tally-y'),
    subRingFill: $('sub-ring-fill'),
    subRingPct: $('sub-ring-pct'),
    subSegs: Array.from(document.querySelectorAll('#sub-bar .seg')),
    subMeta: $('sub-meta'),
    subWarnings: $('sub-warnings'),
    btnSubCopyAll: $('btn-sub-copy-all'),
    btnSubCopyNot: $('btn-sub-copy-not'),
    subCopyMsg: $('sub-copy-msg'),
    subTabs: Array.from(document.querySelectorAll('.sub-tab')),
    subPanel: $('sub-panel'),
    subGroupDesc: $('sub-group-desc'),
    subTableWrap: $('sub-table-wrap'),
    subTable: $('sub-table'),
    subGroupEmpty: $('sub-group-empty'),

    // Chế độ cũ (Phase 1 & 3): Quét khung lượt chia sẻ / Dán tay
    shares: $('shares'),
    sharesStatus: $('shares-status'),
    btnClearShares: $('btn-clear-shares'),
    postUrl: $('post-url'),
    btnCheck: $('btn-check'),
    btnCancel: $('btn-cancel'),
    checkProgress: $('check-progress'),
    checkStage: $('check-stage'),
    checkBarFill: $('check-bar-fill'),
    checkNote: $('check-note'),
    checkError: $('check-error'),
    checkErrorTitle: $('check-error-title'),
    checkErrorBody: $('check-error-body'),
    empty: $('empty'),
    summary: $('summary'),
    groups: $('groups'),
    tallyX: $('tally-x'),
    tallyY: $('tally-y'),
    tallyK: $('tally-k'),
    tallyCheck: $('tally-check'),
    scanRingFill: $('scan-ring-fill'),
    scanRingPct: $('scan-ring-pct'),
    segs: Array.from(document.querySelectorAll('#bar .seg')),
    scan: $('scan'),
    warnings: $('warnings'),
    btnCopyAll: $('btn-copy-all'),
    btnCopyNot: $('btn-copy-not'),
    copyMsg: $('copy-msg'),
    tabs: Array.from(document.querySelectorAll('[role="tab"]')),
    panel: $('panel'),
    groupDesc: $('group-desc'),
    tableWrap: $('table-wrap'),
    table: $('table'),
    groupEmpty: $('group-empty'),
  };

  const MIN_EXT_VERSION = '1.2.0';
  const WEB_TO_EXT = 'diem-danh-share:web->ext';
  const EXT_TO_WEB = 'diem-danh-share:ext->web';

  const defaultMode = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && S
    ? 'submit'
    : 'scan';

  const state = {
    mode: defaultMode,
    members: C.parseMembers(''),
    shares: C.parseShares(''),
    result: null,
    group: 'shared',
    submissions: S ? S.parseSubmissions('', null, { allowMock: isLocalDev }) : { rows: [], columns: {} },
    verifyResults: {},
    submitSummary: null,
    subGroup: 'allLinks',
    saveNote: '',
    saveOk: true,
    pasteNote: { members: '', shares: '', submissions: '' },
    fromPaste: { members: false, shares: false, submissions: false },
    ext: { checked: false, installed: false, version: '', incognitoAllowed: false, status: 'checking' },
    scan: { active: false, jobId: '', stage: 'idle', seenCount: 0, fbCount: '', hidden: false, startedAt: 0, timer: null },
    verify: {
      active: false,
      jobId: '',
      stage: 'idle',
      current: 0,
      total: 0,
      startedAt: 0,
      timer: null,
      origUrl: '',
      origInfo: null,
      checkedAt: '',
      cancelled: false,
      subsById: {},
    },
  };

  const fmt = (n) => Number(n).toLocaleString('vi-VN');
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RING_CIRC = 245.04;

  el.subTabs.forEach((b, idx) => b.style.setProperty('--stagger', String(idx)));
  el.tabs.forEach((b, idx) => b.style.setProperty('--stagger', String(idx)));

  function setHeroBusy(busy) {
    if (window.__DIEM_DANH_HERO_3D__ && typeof window.__DIEM_DANH_HERO_3D__.setBusy === 'function') {
      window.__DIEM_DANH_HERO_3D__.setBusy(!!busy);
    }
  }

  function triggerGroupsReveal(groupsEl) {
    if (!groupsEl || reduceMotion()) return;
    groupsEl.classList.remove('is-revealing');
    void groupsEl.offsetWidth;
    groupsEl.classList.add('is-revealing');
  }

  const tallyAnim = {
    sub: { raf: 0, popTimer: 0, curX: 0, curY: 0, targetX: 0, targetY: 0 },
    scan: { raf: 0, popTimer: 0, curX: 0, curY: 0, targetX: 0, targetY: 0 },
  };

  function updateRing(ringFillEl, ringPctEl, x, y) {
    if (!ringFillEl || !ringPctEl) return;
    const ratio = y > 0 ? Math.max(0, Math.min(1, x / y)) : 0;
    ringFillEl.style.strokeDashoffset = (RING_CIRC * (1 - ratio)).toFixed(2);
    ringPctEl.textContent = Math.round(ratio * 100) + '%';
  }

  function pulseTallyEl(tState, xEl) {
    if (!xEl || reduceMotion()) return;
    clearTimeout(tState.popTimer);
    xEl.classList.add('is-popping');
    tState.popTimer = setTimeout(() => xEl.classList.remove('is-popping'), 200);
  }

  function snapTally(key, xEl, yEl, ringFillEl, ringPctEl) {
    const t = tallyAnim[key];
    if (!t) return;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }
    t.curX = t.targetX;
    t.curY = t.targetY;
    if (xEl) xEl.textContent = fmt(t.targetX);
    if (yEl) yEl.textContent = fmt(t.targetY);
    updateRing(ringFillEl, ringPctEl, t.targetX, t.targetY);
  }

  function animateTallyPair(key, xEl, yEl, ringFillEl, ringPctEl, nextX, nextY) {
    const t = tallyAnim[key];
    const startX = t.curX;
    const startY = t.curY;
    t.targetX = nextX;
    t.targetY = nextY;
    if (t.raf) { cancelAnimationFrame(t.raf); t.raf = 0; }

    updateRing(ringFillEl, ringPctEl, nextX, nextY);

    const dx = Math.abs(nextX - startX);
    const dy = Math.abs(nextY - startY);
    if (reduceMotion() || (nextX === 0 && nextY === 0) || (dx < 2 && dy < 2)) {
      t.curX = nextX;
      t.curY = nextY;
      xEl.textContent = fmt(nextX);
      yEl.textContent = fmt(nextY);
      if (dx === 1 && nextX > startX) pulseTallyEl(t, xEl);
      return;
    }

    const dur = 320;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      if (p >= 1) {
        t.raf = 0;
        t.curX = nextX;
        t.curY = nextY;
        xEl.textContent = fmt(nextX);
        yEl.textContent = fmt(nextY);
        pulseTallyEl(t, xEl);
        return;
      }
      const ease = 1 - Math.pow(1 - p, 3);
      let vx = Math.round(startX + (nextX - startX) * ease);
      let vy = Math.round(startY + (nextY - startY) * ease);
      // Không chạm đích sớm trước khung cuối để X và Y luôn khớp đồng thời ở khung kết thúc
      if (nextX > startX && vx >= nextX) vx = nextX - 1;
      if (nextY > startY && vy >= nextY) vy = nextY - 1;
      t.curX = vx;
      t.curY = vy;
      xEl.textContent = fmt(vx);
      yEl.textContent = fmt(vy);
      t.raf = requestAnimationFrame(step);
    };
    t.raf = requestAnimationFrame(step);
  }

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

  const shortUrl = (url) => String(url || '').replace(/^https?:\/\/(www\.)?/i, '');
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
    if (S) {
      state.submissions = S.parseSubmissions(el.submissions.value, state.members, { allowMock: isLocalDev });
    }
  }
  function applyShares() {
    state.shares = C.parseShares(el.shares.value);
  }
  function applySubmissions() {
    if (!S) return;
    state.submissions = S.parseSubmissions(el.submissions.value, state.members, { allowMock: isLocalDev });
    if (!state.verify.active) {
      state.verifyResults = {};
      state.verify.checkedAt = '';
      state.verify.cancelled = false;
      state.verify.origInfo = null;
    }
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

  // ---------- Chuyển đổi 2 chế độ ----------

  function setMode(mode) {
    if (mode !== 'submit' && mode !== 'scan') return;
    state.mode = mode;
    const isSub = mode === 'submit';
    if (el.btnModeSubmit) el.btnModeSubmit.setAttribute('aria-pressed', isSub ? 'true' : 'false');
    if (el.btnModeScan) el.btnModeScan.setAttribute('aria-pressed', isSub ? 'false' : 'true');
    if (el.modeSubmitPanel) el.modeSubmitPanel.hidden = !isSub;
    if (el.modeScanPanel) el.modeScanPanel.hidden = isSub;
    if (el.submitResult) el.submitResult.hidden = !isSub;
    if (el.scanResult) el.scanResult.hidden = isSub;
    if (el.step2Label) {
      el.step2Label.setAttribute('for', isSub ? 'orig-post-url' : 'post-url');
      el.step2Label.replaceChildren(
        h('span', { class: 'step', 'aria-hidden': 'true' }, '2'),
        isSub ? 'Bài gốc & link share hội viên nộp' : 'Bài viết & người đã share'
      );
    }
    refreshExtUi(true);
    render();
  }

  // ---------- Hiển thị chế độ cũ (Phase 1 & 3) ----------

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
  function renderSubmissionsStatus() {
    if (!S || !el.submissionsStatus) return;
    const sub = state.submissions;
    if (!el.submissions.value.trim()) {
      setStatus(el.submissionsStatus, ['Chưa có danh sách link nộp.']);
      return;
    }
    const autoCount = sub.rows.filter((r) => !r.hasMemberLink && r.shareParsed && r.shareParsed.ok).length;
    const explicitOutCount = sub.rows.filter((r) => r.hasMemberLink && !r.inMemberList).length;
    const badShare = sub.rows.filter((r) => !r.shareParsed || !r.shareParsed.ok).length;
    const colBits = [];
    if (sub.columns.time >= 0) colBits.push('thời gian cột ' + (sub.columns.time + 1));
    if (sub.columns.name >= 0) colBits.push('tên cột ' + (sub.columns.name + 1));
    if (sub.columns.member >= 0) colBits.push('link hội viên cột ' + (sub.columns.member + 1));
    if (sub.columns.share >= 0) colBits.push('link share cột ' + (sub.columns.share + 1));
    setStatus(el.submissionsStatus, [
      'Đọc được ' + fmt(sub.rows.length) + ' dòng link nộp' + (sub.header ? ' (đã bỏ dòng tiêu đề)' : '') + '.',
      colBits.length ? 'Nhận ' + colBits.join(', ') + '.' : '',
      autoCount ? fmt(autoCount) + ' dòng chỉ dán link bài share (tự nhận hội viên theo người đăng khi Check).' : '',
      explicitOutCount ? h('span', { class: 'warn' }, fmt(explicitOutCount) + ' dòng ngoài danh sách hội viên.') : null,
      badShare ? h('span', { class: 'warn' }, fmt(badShare) + ' dòng có link bài share lỗi.') : null,
      state.pasteNote.submissions,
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
    animateTallyPair('scan', el.tallyX, el.tallyY, el.scanRingFill, el.scanRingPct, r.X, r.Y);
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

  const lineBtn = (line) => h('button', { type: 'button', class: 'line-btn', 'data-line': line, title: 'Chọn dòng này trong ô danh sách hội viên' }, String(line));
  const subLineBtn = (line) => h('button', { type: 'button', class: 'line-btn', 'data-sub-line': line, title: 'Chọn dòng này trong ô danh sách link nộp' }, String(line));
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

  // ---------- Hiển thị chế độ chính: Kiểm link share hội viên nộp ----------

  const SUB_DESC = {
    allLinks: 'Mỗi dòng link nộp của hội viên trong danh sách kèm trạng thái kiểm tra chi tiết (Hợp lệ / Không phải share bài này / Không phải của hội viên này / Không mở được / Link lỗi).',
    validMembers: 'Hội viên có ít nhất 1 link nộp Hợp lệ. Nộp nhiều link (có cả đúng lẫn sai) chỉ tính là đã share 1 lần trong X.',
    notSubmitted: 'Hội viên hợp lệ trong danh sách (ô 1) chưa có dòng nộp link nào trong bảng Google Sheet.',
    failedMembers: 'Hội viên có nộp link nhưng chưa có link nào đạt trạng thái Hợp lệ.',
    outsiders: 'Link nộp của người có link Facebook không nằm trong danh sách hội viên (ô 1). Nhóm này tách riêng và không tính vào X/Y.',
    invalidMembers: 'Những dòng hội viên bị lỗi hoặc trùng link ở ô 1 nên không tính vào Y.',
  };

  function statusBadge(status, label) {
    return h('span', { class: 'badge badge-' + status }, label || status);
  }

  function renderSubmitMeta(sum) {
    const sc = sum.statusCounts;
    const items = [];
    if (state.verify.checkedAt) items.push(['Kiểm lúc', state.verify.checkedAt]);
    if (state.verify.origUrl) {
      const f = C.findLink(state.verify.origUrl);
      items.push(['Bài gốc', f && f.kind === 'fb' ? extLink(state.verify.origUrl) : state.verify.origUrl]);
    }
    const countsText = [
      'Hợp lệ: ' + fmt(sc.valid),
      'Không phải bài này: ' + fmt(sc.wrong_post),
      'Không phải hội viên này: ' + fmt(sc.wrong_author),
      'Không mở được: ' + fmt(sc.unavailable),
      'Link lỗi: ' + fmt(sc.invalid_link),
    ].join(' · ');
    if (sum.submissions.rows.length > 0) {
      items.push(['Thống kê link', countsText]);
    }
    if (state.verify.cancelled) {
      items.push(['Trạng thái', 'Đã huỷ giữa chừng — kết quả các link đã kiểm vẫn được giữ nguyên']);
    }
    el.subMeta.replaceChildren();
    el.subMeta.hidden = !items.length;
    if (!items.length) return;
    el.subMeta.append(h('dl', null, items.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))));
  }

  function renderSubmitWarnings(sum) {
    const items = [];
    if (!el.submissions.value.trim()) {
      items.push(h('li', { class: 'info' }, 'Chưa dán danh sách link nộp. Dán bảng từ Google Sheet vào ô 2, nhập link bài gốc rồi bấm Check.'));
    } else if (!state.verify.checkedAt && !state.verify.active) {
      items.push(h('li', { class: 'info' }, 'Đã đọc ' + fmt(sum.submissions.rows.length) + ' dòng link nộp. Dán link bài gốc và bấm Check để tiện ích kiểm tra từng link trên Facebook.'));
    }
    if (sum.duplicateMemberCount) {
      items.push(h('li', null, fmt(sum.duplicateMemberCount) + ' dòng hội viên ở ô 1 trùng link với dòng khác, mỗi người chỉ tính 1 lần vào Y.'));
    }
    const badMem = sum.groups.invalidMembers.length - sum.duplicateMemberCount;
    if (badMem > 0) {
      items.push(h('li', null, fmt(badMem) + ' dòng hội viên ở ô 1 có link lỗi hoặc không có link, không tính vào Y.'));
    }
    if (sum.groups.outsiders.length > 0) {
      items.push(h('li', null, fmt(sum.groups.outsiders.length) + ' dòng link nộp thuộc người không có trong danh sách hội viên (xem nhóm Ngoài danh sách hội viên).'));
    }
    el.subWarnings.replaceChildren(...items);
  }

  function subLinkCell(sub) {
    if (!sub.rawShareLink) return h('span', { class: 'muted' }, '(trống)');
    if (sub.shareParsed && sub.shareParsed.ok) return extLink(sub.shareParsed.openUrl, shortUrl(sub.rawShareLink), sub.rawShareLink);
    return h('span', { class: 'raw' }, sub.rawShareLink);
  }

  function subMemberNameCell(it) {
    const rm = it.resolvedMember || it.sub.matchedMember;
    if (rm && rm.name) return rm.name;
    if (it.authorName) return it.authorName;
    if (it.sub.submittedName) return it.sub.submittedName;
    return h('span', { class: 'muted' }, it.status === 'pending' && !it.sub.hasMemberLink ? '(tự nhận khi Check)' : '(không rõ tên)');
  }

  function subMemberLinkCell(it) {
    const rm = it.resolvedMember || it.sub.matchedMember;
    if (rm) return extLink(rm.url, null, rm.link);
    if (it.sub.memberCanonicalUrl) return extLink(it.sub.memberCanonicalUrl, null, it.sub.rawMemberLink);
    if (it.authorUrl) return extLink(it.authorUrl);
    if (it.sub.rawMemberLink) return h('span', { class: 'raw' }, it.sub.rawMemberLink);
    return h('span', { class: 'muted' }, it.status === 'pending' ? '(tự đọc từ bài share)' : '(không rõ)');
  }

  const SUB_COLUMNS = {
    allLinks: () => [
      { head: 'Dòng nộp', cls: 'num', cell: (it) => subLineBtn(it.sub.line) },
      { head: 'Thời gian', cls: 'num', optional: true, cell: (it) => it.sub.timestamp },
      { head: 'Hội viên', cls: 'name', cell: (it) => subMemberNameCell(it) },
      { head: 'Link hội viên', cls: 'link', cell: (it) => subMemberLinkCell(it) },
      { head: 'Link bài share', cls: 'link', cell: (it) => subLinkCell(it.sub) },
      { head: 'Trạng thái', cell: (it) => statusBadge(it.status, it.statusLabel) },
      { head: 'Ghi chú', cls: 'note', cell: (it) => it.note },
    ],
    validMembers: () => memberCols([
      { head: 'Link hội viên', cls: 'link', cell: memberLink },
      { head: 'Link share hợp lệ', cls: 'link', cell: (it) => it.bestLink ? subLinkCell(it.bestLink.sub) : '' },
      { head: 'Trạng thái', cell: (it) => statusBadge(it.status, it.statusLabel) },
      { head: 'Ghi chú', cls: 'note', cell: (it) => it.note },
    ]),
    notSubmitted: () => memberCols([
      { head: 'Link hội viên', cls: 'link', cell: memberLink },
      { head: 'Trạng thái', cell: (it) => statusBadge(it.status, it.statusLabel) },
      { head: 'Ghi chú', cls: 'note', cell: (it) => it.note },
    ]),
    failedMembers: () => memberCols([
      { head: 'Link hội viên', cls: 'link', cell: memberLink },
      { head: 'Số link nộp', cls: 'num', cell: (it) => String(it.submissions.length) },
      { head: 'Trạng thái', cell: (it) => statusBadge(it.status, it.statusLabel) },
      { head: 'Ghi chú', cls: 'note', cell: (it) => it.note },
    ]),
    outsiders: () => [
      { head: 'Dòng nộp', cls: 'num', cell: (it) => subLineBtn(it.sub.line) },
      { head: 'Thời gian', cls: 'num', optional: true, cell: (it) => it.sub.timestamp },
      { head: 'Người đăng / Tên nộp', cls: 'name', cell: (it) => subMemberNameCell(it) },
      { head: 'Link trang cá nhân', cls: 'link', cell: (it) => subMemberLinkCell(it) },
      { head: 'Link bài share', cls: 'link', cell: (it) => subLinkCell(it.sub) },
      { head: 'Trạng thái', cell: (it) => statusBadge(it.status, it.statusLabel) },
      { head: 'Ghi chú', cls: 'note', cell: (it) => it.note },
    ],
    invalidMembers: () => memberCols([
      { head: 'Link đã nhập', cls: 'raw', cell: (it) => it.member.link || h('span', { class: 'muted' }, '(trống)') },
      { head: 'Lý do', cls: 'reason', cell: (it) => it.reason },
      { head: 'Ghi chú', cls: 'note', optional: true, cell: (it) => it.note },
    ]),
  };

  function renderSubmitTable(sum) {
    const g = state.subGroup;
    const items = sum.groups[g] || [];
    const cols = SUB_COLUMNS[g]().filter((c) => !c.optional || items.some((it) => !!c.cell(it)));
    el.subGroupDesc.textContent = SUB_DESC[g] || '';
    el.subGroupEmpty.hidden = items.length > 0;
    el.subTableWrap.hidden = items.length === 0;
    const thead = el.subTable.tHead;
    const tbody = el.subTable.tBodies[0];
    thead.replaceChildren(h('tr', null, cols.map((c) => h('th', { scope: 'col' }, c.head))));
    const frag = document.createDocumentFragment();
    for (const it of items) frag.append(h('tr', null, cols.map((c) => h('td', { class: c.cls || null }, c.cell(it)))));
    tbody.replaceChildren(frag);
  }

  function renderSubmitMode() {
    if (!S) return;
    renderSubmissionsStatus();
    const sum = (state.submitSummary = S.summarizeSubmissions(state.members, state.submissions, state.verifyResults));
    el.subCopyMsg.textContent = '';
    const wasHidden = el.submitGroups.hidden;
    const has = state.members.rows.length > 0 || state.submissions.rows.length > 0;
    el.submitEmpty.hidden = has;
    el.submitSummary.hidden = !has;
    el.submitGroups.hidden = !has;
    if (!has) {
      tallyAnim.sub.targetX = 0; tallyAnim.sub.targetY = 0;
      snapTally('sub', el.subTallyX, el.subTallyY, el.subRingFill, el.subRingPct);
      return;
    }

    animateTallyPair('sub', el.subTallyX, el.subTallyY, el.subRingFill, el.subRingPct, sum.X, sum.Y);
    const pct = (n) => (sum.Y ? (n / sum.Y) * 100 : 0).toFixed(3) + '%';
    el.subSegs[0].style.width = pct(sum.X);
    el.subSegs[1].style.width = pct(sum.groups.failedMembers.length);
    el.subSegs[2].style.width = pct(sum.groups.notSubmitted.length);

    renderSubmitMeta(sum);
    renderSubmitWarnings(sum);

    for (const btn of el.subTabs) {
      const g = btn.dataset.subGroup;
      btn.querySelector('.n').textContent = fmt((sum.groups[g] || []).length);
      btn.setAttribute('aria-pressed', g === state.subGroup ? 'true' : 'false');
    }
    renderSubmitTable(sum);
    if (wasHidden) triggerGroupsReveal(el.submitGroups);
  }

  function render() {
    renderMembersStatus();
    // Luôn tính kết quả chế độ cũ để DOM #tally-x/#tally-y/#tabs luôn sẵn sàng (tương thích hồi quy Phase 1)
    const r = (state.result = C.compare(state.members, state.shares));
    renderSharesStatus();
    el.copyMsg.textContent = '';
    const wasScanHidden = el.groups.hidden;
    const hasScan = state.members.rows.length > 0;
    el.empty.hidden = hasScan;
    el.summary.hidden = !hasScan;
    el.groups.hidden = !hasScan;
    if (hasScan) {
      renderSummary(r);
      renderTabs(r);
      renderTable(r);
      if (wasScanHidden) triggerGroupsReveal(el.groups);
    } else {
      tallyAnim.scan.targetX = 0; tallyAnim.scan.targetY = 0;
      snapTally('scan', el.tallyX, el.tallyY, el.scanRingFill, el.scanRingPct);
    }
    if (S) renderSubmitMode();
  }

  function selectGroup(g) {
    state.group = g;
    renderTabs(state.result);
    renderTable(state.result);
  }

  function selectSubGroup(g) {
    state.subGroup = g;
    renderSubmitMode();
  }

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
    } catch (e) {}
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

  function showSubCopyMsg(text, warn) {
    el.subCopyMsg.textContent = text;
    el.subCopyMsg.classList.toggle('warn', !!warn);
  }
  async function copySubmitResult(which) {
    const sum = state.submitSummary;
    if (!sum || !S) return;
    if (which === 'notSubmitted' && !sum.groups.notSubmitted.length) {
      showSubCopyMsg('Không có ai trong danh sách chưa nộp link.', true);
      return;
    }
    const tsv = S.toSubmitTSV(sum, which, {
      checkedAt: state.verify.checkedAt,
      origUrl: state.verify.origUrl,
      cancelled: state.verify.cancelled,
    });
    const ok = await writeClipboard(tsv);
    if (!ok) { showSubCopyMsg('Trình duyệt không cho copy. Hãy bấm lại.', true); return; }
    showSubCopyMsg(which === 'notSubmitted'
      ? 'Đã copy ' + fmt(sum.groups.notSubmitted.length) + ' hội viên chưa nộp link. Dán vào Excel hoặc Google Sheets.'
      : 'Đã copy toàn bộ kết quả kiểm link nộp. Dán vào Excel hoặc Google Sheets.');
  }

  // ---------- Sự kiện nhập liệu ----------

  const debounce = (fn, ms) => {
    let t = 0;
    const run = () => { clearTimeout(t); t = setTimeout(fn, ms); };
    run.cancel = () => clearTimeout(t);
    return run;
  };
  const later = {
    members: debounce(() => { applyMembers(); render(); }, 120),
    shares: debounce(() => { applyShares(); render(); }, 120),
    submissions: debounce(() => { applySubmissions(); render(); }, 120),
  };
  const onInput = (which) => () => {
    if (state.fromPaste[which]) state.fromPaste[which] = false;
    else state.pasteNote[which] = '';
    later[which]();
  };
  el.members.addEventListener('input', onInput('members'));
  el.shares.addEventListener('input', onInput('shares'));
  if (el.submissions) el.submissions.addEventListener('input', onInput('submissions'));
  el.members.addEventListener('paste', (e) => onPaste(e, 'members'));
  el.shares.addEventListener('paste', (e) => onPaste(e, 'shares'));
  if (el.submissions) el.submissions.addEventListener('paste', (e) => onPaste(e, 'submissions'));

  if (el.btnModeSubmit) el.btnModeSubmit.addEventListener('click', () => setMode('submit'));
  if (el.btnModeScan) el.btnModeScan.addEventListener('click', () => setMode('scan'));

  el.btnSample.addEventListener('click', () => {
    const own = (el.members.value.trim() && el.members.value !== SAMPLE.members) ||
      (state.mode === 'scan' && el.shares.value.trim() && el.shares.value !== SAMPLE.shares);
    if (own && !window.confirm('Thay nội dung hai ô bằng dữ liệu mẫu? Danh sách hội viên đang lưu trên trình duyệt này sẽ bị thay bằng danh sách mẫu.')) return;
    el.members.value = SAMPLE.members;
    el.shares.value = SAMPLE.shares;
    later.members.cancel();
    later.shares.cancel();
    state.pasteNote = { members: '', shares: '', submissions: '' };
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
  if (el.btnClearSubmissions) {
    el.btnClearSubmissions.addEventListener('click', () => {
      el.submissions.value = '';
      later.submissions.cancel();
      state.pasteNote.submissions = '';
      applySubmissions();
      clearVerifyMessages();
      render();
      el.submissions.focus();
    });
  }

  el.btnCopyAll.addEventListener('click', () => copyResult('all'));
  el.btnCopyNot.addEventListener('click', () => copyResult('notShared'));
  if (el.btnSubCopyAll) el.btnSubCopyAll.addEventListener('click', () => copySubmitResult('all'));
  if (el.btnSubCopyNot) el.btnSubCopyNot.addEventListener('click', () => copySubmitResult('notSubmitted'));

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
  el.subTabs.forEach((btn) => {
    btn.addEventListener('click', () => selectSubGroup(btn.dataset.subGroup));
  });
  el.table.addEventListener('click', (e) => {
    const b = e.target.closest('[data-line]');
    if (b) selectLine(el.members, Number(b.getAttribute('data-line')));
  });
  if (el.subTable) {
    el.subTable.addEventListener('click', (e) => {
      const bm = e.target.closest('[data-line]');
      if (bm) { selectLine(el.members, Number(bm.getAttribute('data-line'))); return; }
      const bs = e.target.closest('[data-sub-line]');
      if (bs) selectLine(el.submissions, Number(bs.getAttribute('data-sub-line')));
    });
  }
  el.warnings.addEventListener('click', (e) => {
    const b = e.target.closest('[data-goto]');
    if (!b) return;
    selectGroup(b.getAttribute('data-goto'));
    el.tabs.find((t) => t.dataset.group === state.group).focus();
  });

  // ---------- Tiện ích mở rộng (Extension): phát hiện & giao tiếp ----------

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

  function setGuideButtons(show, text) {
    if (el.btnShowGuide) {
      el.btnShowGuide.hidden = !show;
      if (text) el.btnShowGuide.textContent = text;
    }
    if (el.btnShowGuideSub) {
      el.btnShowGuideSub.hidden = !show;
      if (text) el.btnShowGuideSub.textContent = text;
    }
  }

  function refreshExtUi(autoOpenGuide) {
    if (!state.ext.checked) return 'checking';
    const { installed, version, incognitoAllowed } = state.ext;
    let status = 'missing';
    if (installed && version) {
      if (compareSemver(version, MIN_EXT_VERSION) < 0) {
        status = 'outdated';
      } else if (state.mode === 'scan' && !incognitoAllowed) {
        status = 'no_incognito';
      } else {
        status = 'ready';
      }
    }
    state.ext.status = status;
    if (!el.extPill) return status;
    el.extPill.setAttribute('data-state', status);

    if (status === 'ready') {
      el.extPill.textContent = state.mode === 'scan'
        ? '✓ Đã bật ẩn danh · v' + version
        : '✓ Sẵn sàng · v' + version;
      el.extGuide.hidden = true;
      el.extStepsInstall.hidden = false;
      el.extStepsIncognito.hidden = true;
      el.btnDownloadZip.hidden = false;
      el.linkFullGuide.setAttribute('href', 'huong-dan-cai-dat.html');
      setGuideButtons(true, 'Hướng dẫn tiện ích');
      return status;
    }

    if (status === 'no_incognito') {
      el.extPill.textContent = 'Chưa bật chế độ ẩn danh';
      el.extGuideTitle.textContent = 'Cần bật “Cho phép ở chế độ ẩn danh” cho tiện ích (v' + version + ')';
      el.extGuideLead.textContent = 'Chế độ Quét khung lượt chia sẻ cũ chạy trong cửa sổ ẩn danh (chế độ chính Kiểm link nộp không cần bật quyền này). Để dùng chế độ quét cũ, hãy bật quyền ẩn danh theo trình duyệt bạn đang dùng:';
      el.extStepsInstall.hidden = true;
      el.extStepsIncognito.hidden = false;
      el.btnDownloadZip.hidden = true;
      el.linkFullGuide.setAttribute('href', 'huong-dan-cai-dat.html#buoc-an-danh');
      if (autoOpenGuide) el.extGuide.hidden = false;
      setGuideButtons(el.extGuide.hidden, 'Cách bật chế độ ẩn danh');
      return status;
    }

    el.extStepsInstall.hidden = false;
    el.extStepsIncognito.hidden = true;
    el.btnDownloadZip.hidden = false;
    el.linkFullGuide.setAttribute('href', 'huong-dan-cai-dat.html');

    if (status === 'outdated') {
      el.extPill.textContent = 'Tiện ích bản cũ (v' + version + ')';
      el.extGuideTitle.textContent = 'Tiện ích đang là bản cũ (v' + version + ' — cần v' + MIN_EXT_VERSION + '+)';
      el.extGuideLead.textContent = 'Hãy tải gói tiện ích mới bên dưới, giải nén đè (hoặc nạp lại trong trang quản lý tiện ích) rồi bấm Kiểm tra lại để dùng tính năng Kiểm link share hội viên nộp:';
      if (autoOpenGuide) el.extGuide.hidden = false;
      setGuideButtons(el.extGuide.hidden, 'Cách cập nhật tiện ích');
      return status;
    }

    const isFile = window.location.protocol === 'file:';
    el.extPill.textContent = isFile ? 'Đang mở bằng file://' : 'Chưa cài tiện ích';
    el.extGuideTitle.textContent = isFile
      ? 'Cần mở trang qua link web cố định (hoặc localhost) để dùng nút Check'
      : 'Máy này chưa cài tiện ích Điểm danh share';
    el.extGuideLead.textContent = isFile
      ? 'Trình duyệt không gắn tiện ích vào file mở trực tiếp từ ổ cứng (file://). Hãy mở bằng link web chính thức (hoặc http://localhost) và cài tiện ích theo các bước dưới đây; tại đây bạn vẫn dán tay được danh sách vào chế độ cũ:'
      : 'Cài một lần duy nhất trên Chrome, Edge hoặc Cốc Cốc để nút Check tự mở và kiểm tra bài share trên Facebook:';
    if (autoOpenGuide) el.extGuide.hidden = false;
    setGuideButtons(el.extGuide.hidden, 'Cách cài tiện ích');
    return status;
  }

  async function detectExtension(openGuideOnMissing) {
    const domVer = document.documentElement.getAttribute('data-diem-danh-ext') || '';
    const res = await sendExtRequest('PING', null, domVer ? 900 : 550);
    if (!res || !res.ok) {
      if (domVer) {
        document.documentElement.removeAttribute('data-diem-danh-ext');
        document.documentElement.removeAttribute('data-diem-danh-incognito');
      }
      state.ext.checked = true;
      state.ext.installed = false;
      state.ext.version = '';
      state.ext.incognitoAllowed = false;
      return refreshExtUi(!!openGuideOnMissing);
    }
    state.ext.checked = true;
    state.ext.installed = true;
    state.ext.version = res.version || domVer;
    state.ext.incognitoAllowed = !!res.incognitoAllowed;
    return refreshExtUi(true);
  }

  function fmtElapsed(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  // ---------- Luồng Kiểm link share hội viên nộp (chế độ chính) ----------

  function clearVerifyMessages() {
    el.verifyError.hidden = true;
    el.verifyErrorTitle.textContent = '';
    el.verifyErrorBody.textContent = '';
    el.verifyNote.hidden = true;
    el.verifyNote.textContent = '';
  }

  function showVerifyNote(text) {
    el.verifyError.hidden = true;
    el.verifyNote.textContent = text;
    el.verifyNote.hidden = !text;
  }

  function showVerifyError(title, body) {
    el.verifyNote.hidden = true;
    el.verifyErrorTitle.textContent = title;
    el.verifyErrorBody.textContent = body;
    el.verifyError.hidden = false;
  }

  function renderVerifyProgress() {
    if (!state.verify.active) return;
    const elapsed = fmtElapsed(Date.now() - state.verify.startedAt);
    if (state.verify.stage === 'reading_original') {
      el.verifyStage.textContent = 'Đang đọc thông tin bài viết gốc… (' + elapsed + ')';
      if (el.verifyBarFill) {
        el.verifyBarFill.classList.add('is-indeterminate');
        el.verifyBarFill.style.width = '42%';
      }
    } else {
      el.verifyStage.textContent = 'Đang kiểm link ' + fmt(state.verify.current) + '/' + fmt(state.verify.total) + '… (' + elapsed + ')';
      if (el.verifyBarFill) {
        if (state.verify.total > 0) {
          el.verifyBarFill.classList.remove('is-indeterminate');
          const ratio = Math.max(0.08, Math.min(1, state.verify.current / state.verify.total));
          el.verifyBarFill.style.width = Math.round(ratio * 100) + '%';
        } else {
          el.verifyBarFill.classList.add('is-indeterminate');
        }
      }
    }
  }

  function enterVerifyUi(jobId, total) {
    clearVerifyMessages();
    state.verify.active = true;
    state.verify.jobId = jobId || '';
    state.verify.stage = 'reading_original';
    state.verify.current = 0;
    state.verify.total = total;
    state.verify.startedAt = Date.now();
    state.verify.cancelled = false;
    el.btnVerify.disabled = true;
    el.origPostUrl.disabled = true;
    el.submissions.disabled = true;
    el.btnVerifyCancel.disabled = false;
    el.btnVerifyCancel.textContent = 'Huỷ';
    el.verifyProgress.hidden = false;
    setHeroBusy(true);
    renderVerifyProgress();
    clearInterval(state.verify.timer);
    state.verify.timer = setInterval(renderVerifyProgress, 1000);
  }

  function exitVerifyUi() {
    state.verify.active = false;
    state.verify.jobId = '';
    state.verify.stage = 'idle';
    clearInterval(state.verify.timer);
    state.verify.timer = null;
    el.verifyProgress.hidden = true;
    el.btnVerify.disabled = false;
    el.origPostUrl.disabled = false;
    el.submissions.disabled = false;
    el.btnVerifyCancel.disabled = false;
    el.btnVerifyCancel.textContent = 'Huỷ';
    setHeroBusy(false);
  }

  function markRemainingUnchecked() {
    for (const sub of state.submissions.rows) {
      if (!state.verifyResults[sub.id]) {
        state.verifyResults[sub.id] = {
          status: S.STATUS.UNCHECKED,
          note: 'Chưa kiểm tra (đã huỷ giữa chừng)',
          authorName: '',
          authorUrl: '',
          finalUrl: sub.rawShareLink || '',
        };
      }
    }
  }

  async function onVerifyClick() {
    if (!S || state.verify.active) return;
    clearVerifyMessages();

    const extStatus = await detectExtension(true);
    if (extStatus !== 'ready') {
      el.extGuide.hidden = false;
      setGuideButtons(false);
      el.extGuide.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
      return;
    }

    later.members.cancel();
    later.submissions.cancel();
    applyMembers();
    state.submissions = S.parseSubmissions(el.submissions.value, state.members, { allowMock: isLocalDev });

    const origParsed = S.parsePostUrl(el.origPostUrl.value, { allowMock: isLocalDev });
    if (!origParsed.ok) {
      showVerifyError('Link bài viết gốc không hợp lệ', origParsed.reason + '. Hãy dán đúng link bài viết gốc trên Facebook (nhận /share/…, posts/pfbid…, permalink.php, story.php, link ảnh).');
      return;
    }

    if (!state.submissions.rows.length) {
      showVerifyError('Chưa có danh sách link hội viên nộp', 'Hãy dán các dòng copy từ Google Sheet (gồm link trang cá nhân hội viên và link bài share) vào ô bên dưới trước khi bấm Check.');
      return;
    }

    // Khởi tạo kết quả: link không hợp lệ về mặt định dạng đánh dấu "Link lỗi" ngay, không cần mở tab
    state.verifyResults = {};
    state.verify.origUrl = origParsed.openUrl;
    state.verify.origInfo = null;
    state.verify.checkedAt = new Date().toLocaleString('vi-VN');
    state.verify.cancelled = false;
    state.verify.subsById = {};

    const itemsToCheck = [];
    for (const sub of state.submissions.rows) {
      state.verify.subsById[sub.id] = sub;
      if (!sub.shareParsed || !sub.shareParsed.ok) {
        state.verifyResults[sub.id] = S.evaluateVerification(sub, null, null);
      } else {
        itemsToCheck.push({ id: sub.id, url: sub.shareParsed.openUrl });
      }
    }
    render();

    if (!itemsToCheck.length) {
      showVerifyNote('Đã kiểm xong: toàn bộ ' + fmt(state.submissions.rows.length) + ' dòng nộp đều có link bài share lỗi (không phải link bài viết).');
      return;
    }

    enterVerifyUi('', itemsToCheck.length);
    const customOpts = window.__DIEM_DANH_VERIFY_OPTIONS__ || null;
    const res = await sendExtRequest('START_VERIFY_LINKS', {
      origUrl: origParsed.openUrl,
      items: itemsToCheck,
      options: customOpts,
    }, 5000);

    if (!state.verify.active) return;
    if (!res || !res.ok) {
      exitVerifyUi();
      const errInfo = describeScanError((res && res.code) || 'EXT_DISCONNECTED', res && res.subreason);
      showVerifyError(errInfo.title, (res && res.message) || errInfo.body);
      return;
    }
    state.verify.jobId = res.jobId || '';
    renderVerifyProgress();
  }

  async function onVerifyCancelClick() {
    if (!state.verify.active) return;
    el.btnVerifyCancel.disabled = true;
    el.btnVerifyCancel.textContent = 'Đang huỷ…';
    state.verify.cancelled = true;
    await sendExtRequest('CANCEL_VERIFY_LINKS', null, 4000);
    exitVerifyUi();
    markRemainingUnchecked();
    render();
    showVerifyNote('Đã huỷ kiểm tra và đóng tab đang mở. Kết quả các link đã kiểm vẫn được giữ nguyên.');
  }

  // ---------- Luồng Quét khung lượt chia sẻ cũ (giữ nguyên Phase 3 & 4) ----------

  function renderScanProgress() {
    if (!state.scan.active) return;
    const elapsed = fmtElapsed(Date.now() - state.scan.startedAt);
    const fb = state.scan.fbCount ? ' · Facebook báo: ' + state.scan.fbCount : '';
    let txt;
    if (state.scan.stage === 'opening_post') {
      txt = 'Đang mở bài viết trong cửa sổ ẩn danh… (' + elapsed + ')';
    } else if (state.scan.stage === 'opening_dialog') {
      txt = 'Đang mở khung lượt chia sẻ…' + fb + ' (' + elapsed + ')';
    } else {
      txt = 'Đang cuộn danh sách ẩn danh — đã thấy ' + fmt(state.scan.seenCount) + ' người' + fb + ' (' + elapsed + ')';
      if (state.scan.hidden) txt += ' · Hãy để cửa sổ ẩn danh hiện trên màn hình để tải tiếp';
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
      case 'INCOGNITO_NOT_ALLOWED':
        return {
          title: 'Tiện ích chưa được bật quyền chạy ở chế độ ẩn danh',
          body: 'Chế độ Quét khung lượt chia sẻ cũ chạy trong cửa sổ ẩn danh (không dùng nick Facebook), nhưng tiện ích trên máy chưa được bật quyền này. Hãy mở trang quản lý tiện ích, bấm “Chi tiết” (Details) ở tiện ích Điểm danh share bài Facebook và bật “Cho phép ở chế độ ẩn danh” (trên Edge là “Cho phép trong InPrivate”) theo hướng dẫn bên dưới, rồi bấm Check lại.'
        };
      case 'INCOGNITO_OPEN_FAILED':
        return {
          title: 'Không mở được cửa sổ ẩn danh trên trình duyệt này',
          body: 'Trình duyệt từ chối mở cửa sổ ẩn danh (có thể do chính sách máy tính tắt chế độ ẩn danh hoặc tiện ích chưa có quyền ẩn danh). Công cụ không tự chuyển sang tab thường ở chế độ quét khung cũ — hãy kiểm tra lại quyền ẩn danh của tiện ích rồi bấm Check lại.'
        };
      case 'INCOGNITO_LOGGED_IN':
        return {
          title: 'Phiên ẩn danh đang đăng nhập sẵn Facebook',
          body: 'Cửa sổ ẩn danh vừa mở đang có sẵn một tài khoản Facebook đăng nhập (do bạn còn mở cửa sổ ẩn danh khác đã đăng nhập từ trước). Hãy đóng HẾT tất cả cửa sổ ẩn danh / InPrivate đang mở trên trình duyệt này, rồi bấm Check lại.'
        };
      case 'INVALID_POST_URL':
        if (subreason === 'empty') {
          return {
            title: 'Link không phải bài viết (ô link đang để trống)',
            body: 'Bạn chưa dán địa chỉ bài viết cần điểm danh. Hãy sao chép liên kết bài viết Facebook rồi dán vào ô trên trước khi bấm Check.'
          };
        }
        if (subreason === 'group') {
          return {
            title: 'Link không phải một bài viết cụ thể (đang là trang chủ Nhóm)',
            body: 'Bạn vừa dán địa chỉ của cả Nhóm chứ không phải một bài viết cụ thể. Hãy mở đúng bài viết cần điểm danh, bấm Chia sẻ → Sao chép liên kết rồi dán lại.'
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
            body: 'Tin (Story) không hỗ trợ điểm danh lượt chia sẻ như bài viết thường. Hãy dán link bài viết rồi bấm Check lại.'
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
          body: 'Địa chỉ vừa nhập không phải link một bài viết trên Facebook. Hãy mở bài viết trên facebook.com, bấm Chia sẻ → Sao chép liên kết (hoặc copy thanh địa chỉ của bài viết) rồi dán lại vào ô trên.'
        };
      case 'POST_UNAVAILABLE':
        return {
          title: 'Bài viết không mở được hoặc không để công khai',
          body: 'Không thể mở bài viết này trên Facebook — có thể link hỏng, bài đã xoá, hoặc tài khoản hiện tại không có quyền xem bài. Hãy kiểm tra lại link bài viết rồi bấm Check lại.'
        };
      case 'NO_SHARES':
        if (subreason === 'only-author') {
          return {
            title: 'Bài viết chưa có lượt chia sẻ công khai nào từ người khác',
            body: 'Khung lượt chia sẻ hiện chỉ có chính tác giả bài gốc tự chia sẻ lại bài của mình, chưa có hội viên nào khác chia sẻ công khai.'
          };
        }
        return {
          title: 'Bài viết không có lượt chia sẻ nào hiển thị',
          body: 'Chưa có ai chia sẻ bài viết này, hoặc tất cả lượt chia sẻ đều để chế độ Bạn bè / Chỉ mình tôi nên Facebook không cho xem danh sách' +
            (fbCount ? ' (Facebook đang ghi nhận “' + fbCount + '” tính cả lượt chia sẻ riêng tư)' : '') + '.'
        };
      case 'NO_SHARE_DIALOG':
        return {
          title: 'Không thấy khung “lượt chia sẻ” của bài viết',
          body: 'Tiện ích đã mở bài viết trong cửa sổ ẩn danh nhưng không mở được khung danh sách người chia sẻ. Hãy thử lại hoặc chuyển sang chế độ chính “Kiểm link share hội viên nộp”.'
        };
      case 'UNRECOGNIZED_UI':
        return {
          title: 'Không nhận diện được người share (Facebook đổi giao diện)',
          body: 'Đã mở trang bài viết/khung chia sẻ nhưng không tách được trang cá nhân người share — nhiều khả năng Facebook đã thay đổi cấu trúc giao diện.'
        };
      case 'TIMEOUT':
        return {
          title: 'Quá thời gian chờ phản hồi từ Facebook',
          body: 'Đã hết thời gian chờ mà trang bài viết hoặc danh sách chia sẻ vẫn chưa tải xong. Cửa sổ đã được đóng tự động. Hãy kiểm tra mạng rồi bấm Check lại.'
        };
      case 'BUSY':
        return {
          title: 'Tiện ích đang bận kiểm tra ở một tab khác',
          body: 'Đang có một lượt kiểm tra khác chạy trên trình duyệt này. Hãy chờ lượt đó xong hoặc bấm Huỷ ở tab đang chạy rồi thử lại.'
        };
      case 'FORBIDDEN_ORIGIN':
        return {
          title: 'Trang hiện tại chưa được cấp quyền gọi tiện ích',
          body: 'Tiện ích chỉ nhận lệnh từ đúng link chính thức của trang Điểm danh share hoặc bản chạy local khi phát triển.'
        };
      default:
        return {
          title: 'Không liên lạc được với tiện ích Điểm danh share',
          body: 'Tiện ích vừa được tải lại hoặc tạm ngưng. Hãy bấm Check lại (hoặc nhấn F5 tải lại trang nếu vẫn chưa được).'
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
    setHeroBusy(true);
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
    setHeroBusy(false);
  }

  async function onCheckClick() {
    if (state.scan.active) return;
    clearCheckMessages();

    const extStatus = await detectExtension(true);
    if (extStatus !== 'ready') {
      if (extStatus === 'no_incognito') {
        showScanError('INCOGNITO_NOT_ALLOWED');
      }
      el.extGuide.hidden = false;
      setGuideButtons(false);
      el.extGuide.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
      return;
    }

    const rawUrl = el.postUrl.value;
    enterScanningUi('');

    const customOpts = window.__DIEM_DANH_SCAN_OPTIONS__ || null;
    const res = await sendExtRequest('START_SCAN', { postUrl: rawUrl, options: customOpts }, 5000);
    if (!state.scan.active) return;

    if (!res || !res.ok) {
      exitScanningUi();
      if (res && res.code === 'INCOGNITO_NOT_ALLOWED') {
        state.ext.incognitoAllowed = false;
        refreshExtUi(true);
        showScanError('INCOGNITO_NOT_ALLOWED');
        el.extGuide.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
        return;
      }
      if (!res || res.code === 'NO_EXT_RESPONSE' || res.code === 'EXT_DISCONNECTED') {
        const afterDetect = await detectExtension(true);
        if (afterDetect === 'no_incognito') showScanError('INCOGNITO_NOT_ALLOWED');
        if (afterDetect !== 'ready') return;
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
    showCheckNote('Đã huỷ quét và đóng cửa sổ ẩn danh. Trang đã về trạng thái chờ.');
  }

  // ---------- Nhận bản tin từ Extension ----------

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.__channel !== EXT_TO_WEB) return;
    const msg = ev.data;

    if (msg.type === 'EXT_READY') {
      const ver = msg.version || document.documentElement.getAttribute('data-diem-danh-ext') || '';
      const incog = typeof msg.incognitoAllowed === 'boolean'
        ? msg.incognitoAllowed
        : document.documentElement.getAttribute('data-diem-danh-incognito') === '1';
      if (ver) {
        state.ext.checked = true;
        state.ext.installed = true;
        state.ext.version = ver;
        state.ext.incognitoAllowed = incog;
        const st = refreshExtUi(true);
        if (st === 'ready' && !el.checkError.hidden && /ẩn danh/i.test(el.checkErrorTitle.textContent)) {
          clearCheckMessages();
        }
      }
      return;
    }

    if (msg.type === 'EXT_RESPONSE' && msg.reqId && pendingReqs.has(msg.reqId)) {
      const fn = pendingReqs.get(msg.reqId);
      pendingReqs.delete(msg.reqId);
      fn(msg);
      return;
    }

    // Bản tin của luồng Kiểm link share hội viên nộp
    if (msg.type === 'VERIFY_PROGRESS') {
      if (!state.verify.active) return;
      if (msg.jobId && state.verify.jobId && msg.jobId !== state.verify.jobId) return;
      state.verify.stage = msg.stage || state.verify.stage;
      if (typeof msg.current === 'number') state.verify.current = msg.current;
      if (typeof msg.total === 'number') state.verify.total = msg.total;
      renderVerifyProgress();
      return;
    }

    if (msg.type === 'VERIFY_ORIGINAL_INFO') {
      if (!state.verify.active) return;
      if (msg.jobId && state.verify.jobId && msg.jobId !== state.verify.jobId) return;
      state.verify.origInfo = msg.origInfo || null;
      return;
    }

    if (msg.type === 'VERIFY_ITEM_RESULT') {
      if (!state.verify.active) return;
      if (msg.jobId && state.verify.jobId && msg.jobId !== state.verify.jobId) return;
      const sub = state.verify.subsById[msg.id];
      if (sub && S) {
        state.verifyResults[msg.id] = S.evaluateVerification(sub, state.verify.origInfo, msg.data);
        renderSubmitMode();
      }
      return;
    }

    if (msg.type === 'VERIFY_DONE') {
      if (!state.verify.active) return;
      if (msg.jobId && state.verify.jobId && msg.jobId !== state.verify.jobId) return;
      const elapsed = fmtElapsed(Date.now() - state.verify.startedAt);
      exitVerifyUi();
      if (!msg.ok) {
        const info = describeScanError(msg.code || 'POST_UNAVAILABLE');
        showVerifyError(info.title, msg.note || info.body);
        renderSubmitMode();
        return;
      }
      if (msg.cancelled) {
        state.verify.cancelled = true;
        markRemainingUnchecked();
        renderSubmitMode();
        showVerifyNote('Đã huỷ kiểm tra và đóng tab đang mở. Kết quả các link đã kiểm vẫn được giữ nguyên.');
        return;
      }
      state.verify.checkedAt = new Date().toLocaleString('vi-VN');
      renderSubmitMode();
      snapTally('sub', el.subTallyX, el.subTallyY, el.subRingFill, el.subRingPct);
      triggerGroupsReveal(el.submitGroups);
      const sum = state.submitSummary;
      showVerifyNote(
        'Đã kiểm xong ' + fmt(state.submissions.rows.length) + ' dòng nộp trong ' + elapsed +
        ': ' + fmt(sum ? sum.X : 0) + '/' + fmt(sum ? sum.Y : 0) + ' hội viên đã share hợp lệ. Mọi tab kiểm tra đã tự đóng.'
      );
      if (el.submitSummary && !el.submitSummary.hidden) {
        el.submitSummary.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
      }
      return;
    }

    // Bản tin của luồng Quét khung lượt chia sẻ cũ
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
      showCheckNote('Cửa sổ ẩn danh đã đóng trước khi quét xong. Trang đã về trạng thái chờ.');
      return;
    }

    if (msg.type === 'SCAN_RESULT') {
      if (!state.scan.active) return;
      if (msg.jobId && state.scan.jobId && msg.jobId !== state.scan.jobId) return;
      exitScanningUi();
      if (!msg.ok) {
        if (msg.code === 'INCOGNITO_NOT_ALLOWED') {
          state.ext.incognitoAllowed = false;
          refreshExtUi(true);
        }
        showScanError(msg.code || 'UNRECOGNIZED_UI', msg.subreason || '', msg.fbCount || '');
        return;
      }
      el.shares.value = msg.tsv || '';
      state.pasteNote.shares = '';
      el.shares.dispatchEvent(new Event('input', { bubbles: true }));
      later.shares.cancel();
      applyShares();
      render();
      triggerGroupsReveal(el.groups);
      showCheckNote(
        'Đã quét xong trong cửa sổ ẩn danh: thấy ' + fmt(msg.count || state.shares.sharers.length) + ' người share công khai' +
        (msg.fbCount ? ' (Facebook báo: ' + msg.fbCount + ')' : '') + '. Cửa sổ ẩn danh đã tự đóng.'
      );
      if (state.members.rows.length > 0) {
        el.summary.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
      }
    }
  });

  if (el.btnVerify) el.btnVerify.addEventListener('click', onVerifyClick);
  if (el.origPostUrl) {
    el.origPostUrl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); onVerifyClick(); }
    });
  }
  if (el.btnVerifyCancel) el.btnVerifyCancel.addEventListener('click', onVerifyCancelClick);

  el.btnCheck.addEventListener('click', onCheckClick);
  el.postUrl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); onCheckClick(); }
  });
  el.btnCancel.addEventListener('click', onCancelClick);
  el.btnHideGuide.addEventListener('click', () => {
    el.extGuide.hidden = true;
    setGuideButtons(true);
  });
  const openGuide = () => {
    el.extGuide.hidden = false;
    setGuideButtons(false);
  };
  if (el.btnShowGuide) el.btnShowGuide.addEventListener('click', openGuide);
  if (el.btnShowGuideSub) el.btnShowGuideSub.addEventListener('click', openGuide);
  el.btnRecheckExt.addEventListener('click', async () => {
    const st = await detectExtension(true);
    if (st === 'ready') {
      clearCheckMessages();
      clearVerifyMessages();
      const note = 'Đã kết nối tiện ích Điểm danh share v' + state.ext.version + '. Bạn có thể bấm Check ngay.';
      if (state.mode === 'submit') showVerifyNote(note);
      else showCheckNote(note);
    } else if (st === 'no_incognito' && state.mode === 'scan') {
      showScanError('INCOGNITO_NOT_ALLOWED');
    }
  });

  // ---------- Khởi động ----------

  const saved = readSaved();
  if (saved) {
    el.members.value = saved;
    state.saveNote = 'Đã mở lại danh sách lưu trên trình duyệt này.';
  }
  state.members = C.parseMembers(el.members.value);
  state.shares = C.parseShares(el.shares.value);
  if (S) state.submissions = S.parseSubmissions(el.submissions.value, state.members, { allowMock: isLocalDev });
  setMode(state.mode);
  detectExtension(window.location.protocol === 'http:' || window.location.protocol === 'https:');
})();
