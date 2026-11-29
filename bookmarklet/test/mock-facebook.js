// Trang Facebook GIẢ LẬP (không phải Facebook) để kiểm thử nút Quét share trên máy.
// Mở qua server: node bookmarklet/test/serve.mjs  ->  http://127.0.0.1:5179/test/mock-facebook.html?variant=...
// Tham số URL:
//   variant = plain (mặc định) | article | feed | batches | virtual | english | authorshare | seemore | slow
//             | stacked | postdialog | none | empty | many | page (dùng đường dẫn /shares/view?variant=page)
//   n = số lượt share, batch = số lượt mỗi lần tải thêm, delay = ms chờ khi tải thêm, open=0 để không tự mở khung
// Đáp án: window.__MOCK__ (expected, unknownNames, excludedAuthor, fbCountText) và nút "So kết quả" ở góc trái dưới.
// Trang chỉ dùng DOM API (CSP của trang bật Trusted Types, chặn style nội tuyến).
(function () {
  'use strict';

  var P = new URLSearchParams(location.search);
  var V = P.get('variant') || (location.pathname.indexOf('/shares/') === 0 ? 'page' : 'plain');
  var MANY = V === 'many';
  var N = P.has('n') ? Number(P.get('n')) : MANY ? 2000 : V === 'empty' ? 0 : 37;
  var BATCH = Number(P.get('batch') || (MANY ? 25 : 10));
  var DELAY = Number(P.get('delay') || (V === 'slow' ? 4000 : MANY ? 250 : 600));
  var OPEN = P.get('open') !== '0' && V !== 'none';
  // Cách trang nhận biết "đã cuộn tới cuối": io = chỉ IntersectionObserver (giống web thật, cần trang được vẽ),
  // poll = hẹn giờ kiểm tra vị trí (chạy cả khi khung xem trước bị ẩn), both = cả hai (mặc định).
  var LOADER = P.get('loader') || 'both';
  // nolink=0,3 : các lượt share (đếm từ 0) bị đổi thành tài khoản không có link trang cá nhân.
  var NOLINK = (P.get('nolink') || '').split(',').filter(Boolean).map(Number);
  var EN = V === 'english';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var CFT = '__cft__[0]=AZWq1x2y3z4AbCdEfGhIj&__tn__=-UC%2CP-R';
  var S = EN ? {
    title: 'People who shared this', shared: ' shared a post.', withWord: ' is with ', ago: '2h', like: 'Like', comment: 'Comment', share: 'Share',
    more: 'See more', loading: 'Loading…', empty: 'No one has shared this yet.', close: 'Close', count: function (n) { return n + ' shares'; },
    cmt: function (n) { return 'Comment by ' + n + ' 1 hour ago'; }, postTitle: function (n) { return n + "'s Post"; }
  } : {
    title: 'Những người đã chia sẻ nội dung này', shared: ' đã chia sẻ một bài viết.', withWord: ' cùng với ', ago: '2 giờ', like: 'Thích', comment: 'Bình luận', share: 'Chia sẻ',
    more: 'Xem thêm', loading: 'Đang tải…', empty: 'Chưa có ai chia sẻ bài viết này.', close: 'Đóng', count: function (n) { return n + ' lượt chia sẻ'; },
    cmt: function (n) { return 'Bình luận của ' + n + ' 1 giờ trước'; }, postTitle: function (n) { return 'Bài viết của ' + n; }
  };

  var M = window.__MOCK__ = { variant: V, n: N, expected: [], unknownNames: [], excludedAuthor: null, fbCountText: S.count(N + 3), clicks: 0, clickLog: [], loads: 0 };

  // ---------- Dữ liệu giả ----------
  var HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
  var DEM = ['Văn', 'Thị', 'Minh', 'Thu', 'Ngọc', 'Hữu', 'Đức', 'Thanh', 'Quốc', 'Kim', 'Gia', 'Bảo', 'Xuân'];
  var TEN = ['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Hải', 'Hạnh', 'Hùng', 'Khoa', 'Lan', 'Linh', 'Long', 'Mai', 'Nam', 'Nga', 'Phúc', 'Quân', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến', 'Khánh', 'Duy', 'Nhi', 'Đạt'];
  function fold(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase(); }
  function person(i, prefix) {
    var name = HO[i % HO.length] + ' ' + DEM[(i * 5 + 3) % DEM.length] + ' ' + TEN[(i * 7 + 1) % TEN.length];
    return { name: name, user: (prefix || '') + fold(name).replace(/[^a-z0-9]+/g, '.') + '.' + i, id: String(100010000000000 + i * 7919), form: i % 7 };
  }
  var author = { name: 'Tác Giả Bài Gốc', user: 'tacgia.baigoc', id: '100000000000001', form: 0 };
  var shopPage = { name: 'Cửa Hàng Hoa Mai', user: 'cuahanghoamai', id: '100000000000777', form: 0 };
  var lanA = { name: 'Nguyễn Thị Lan', user: 'nguyenthilan.a', id: '100000000000881', form: 0 };
  var lanB = { name: 'Nguyễn Thị Lan', user: 'lan.nguyen.b', id: '100000000000882', form: 2 };
  function tagged(i) { var p = person(5000 + i, 'tag.'); p.name = 'Người Được Tag ' + (i + 1); return p; }
  function commenter(i) { var p = person(9000 + i, 'binhluan.'); p.name = 'Người Bình Luận ' + (i + 1); return p; }

  function mixCase(u) { return u.split('').map(function (c, i) { return i % 2 ? c : c.toUpperCase(); }).join(''); }
  // 7 dạng link Facebook hay gặp, đều kèm tham số theo dõi __cft__/__tn__
  function linkOf(p) {
    switch (p.form) {
      case 1: return 'https://www.facebook.com/' + mixCase(p.user) + '?' + CFT;
      case 2: return 'https://www.facebook.com/profile.php?id=' + p.id + '&' + CFT;
      case 3: return 'https://www.facebook.com/people/' + encodeURIComponent(p.name.replace(/ /g, '-')) + '/' + p.id + '/?' + CFT;
      case 4: return 'https://www.facebook.com/groups/987654321/user/' + p.id + '/?' + CFT;
      case 5: return 'https://m.facebook.com/' + p.user + '?' + CFT;
      case 6: return 'https://web.facebook.com/' + p.user + '/?' + CFT;
      default: return 'https://www.facebook.com/' + p.user + '?' + CFT;
    }
  }
  function expectedOf(p) {
    return [2, 3, 4].indexOf(p.form) >= 0
      ? { key: 'id:' + p.id, url: 'https://www.facebook.com/profile.php?id=' + p.id }
      : { key: 'u:' + p.user, url: 'https://www.facebook.com/' + p.user };
  }

  var shares = [];
  for (var i = 0; i < N; i++) {
    var s = { person: person(i), nolink: false, mention: null, withTag: null, comments: [] };
    if (i === 2) s.person = shares[0].person; // một người share 2 lần
    if (i === 4) s.person = shopPage; // trang (Page) share
    if (i === 7) { s.nolink = true; s.person = { name: 'Trần Văn Ẩn', user: '', id: '', form: 0 }; s.withTag = tagged(777); } // tài khoản không có link + tag "cùng với"
    if (i === 10) s.person = lanA; // 2 người khác nhau cùng tên
    if (i === 11) s.person = lanB;
    if (V === 'authorshare' && i === 8) s.person = author; // tác giả tự share bài của mình
    if (NOLINK.indexOf(i) >= 0) { s.nolink = true; s.person = { name: 'Người Không Link ' + (i + 1), user: '', id: '', form: 0 }; }
    if (i % 4 === 1) s.mention = tagged(i);
    if (i % 6 === 5) s.withTag = tagged(1000 + i);
    if (i === 1 || i === 3) s.comments = [commenter(i), commenter(i + 1)];
    shares.push(s);
  }
  var visibleCount = V === 'seemore' ? Math.min(N, 2 * BATCH) : N;
  var seen = {};
  shares.slice(0, visibleCount).forEach(function (s) {
    if (s.nolink) { M.unknownNames.push(s.person.name); return; }
    var e = expectedOf(s.person);
    if (s.person === author) { M.excludedAuthor = { name: author.name, url: e.url }; return; }
    if (seen[e.key]) return;
    seen[e.key] = 1;
    M.expected.push({ name: s.person.name, key: e.key, url: e.url });
  });
  if (['none', 'postdialog'].indexOf(V) >= 0) M.expected = [];

  // ---------- DOM ----------
  function h(tag, attrs, kids) {
    var isSvg = tag === 'svg' || tag === 'circle';
    var el = isSvg ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null) return;
      if (k === 'text') el.textContent = v;
      else if (k === 'css') Object.keys(v).forEach(function (p) { el.style[p] = v[p]; });
      else el.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function colorOf(name) { var x = 0; for (var i = 0; i < name.length; i++) x = (x * 31 + name.charCodeAt(i)) % 360; return 'hsl(' + x + ',45%,55%)'; }
  function avatar(p, size) {
    return h('svg', { role: 'img', 'aria-label': p.name, viewBox: '0 0 40 40', css: { width: size + 'px', height: size + 'px' } }, [h('circle', { cx: '20', cy: '20', r: '20', fill: colorOf(p.name) })]);
  }
  function globe() {
    return h('svg', { role: 'img', 'aria-label': EN ? 'Public' : 'Công khai', viewBox: '0 0 12 12', css: { width: '12px', height: '12px' } }, [h('circle', { cx: '6', cy: '6', r: '5', fill: '#65676b' })]);
  }
  function actionBtn(label) { return h('div', { role: 'button', tabindex: '0', class: 'xbtn', text: label }); }

  function attachment() {
    var a = linkOf(author);
    var box = h('div', { class: 'xatt' });
    // Ca khó cho cách "article": bài gốc đính kèm có role=article còn lượt share thì không.
    if (V !== 'article' && V !== 'feed') box.setAttribute('role', 'article');
    box.append(
      h('div', { class: 'xahdr' }, [
        h('a', { href: a, 'aria-label': author.name, role: 'link', tabindex: '0' }, [avatar(author, 32)]),
        h('h4', {}, [h('a', { href: a, role: 'link' }, [h('strong', { text: author.name })])]),
        h('a', { href: 'https://www.facebook.com/tacgia.baigoc/posts/pfbid0ORIGINAL?' + CFT, role: 'link' }, [h('span', { text: '29 tháng 11' })])
      ]),
      h('div', { class: 'xatext', text: 'Thông báo: mời các hội viên chia sẻ bài viết này.' })
    );
    return box;
  }

  function comment(c) {
    var l = linkOf(c);
    return h('li', {}, [h('div', { role: 'article', 'aria-label': S.cmt(c.name), tabindex: '-1', class: 'xcmt' }, [
      h('a', { href: l, 'aria-hidden': 'true', tabindex: '-1' }, [avatar(c, 32)]),
      h('div', { class: 'xcbody' }, [h('a', { href: l, role: 'link' }, [h('span', { text: c.name })]), h('div', { dir: 'auto', text: 'Hay quá' })])
    ])]);
  }

  function storyEl(s, i) {
    var p = s.person;
    var link = s.nolink ? null : linkOf(p);
    var wrap = h('div', { class: 'x1yztbdb x1n2onr6 xh8yej3' + (i === 0 ? ' xfirstitem' : ''), 'data-index': String(i) });
    var story = h('div', { class: 'xstory' });
    if (V === 'article') { story.setAttribute('role', 'article'); story.setAttribute('aria-labelledby', 'h' + i); }
    if (V === 'feed') { story.setAttribute('aria-posinset', String(i + 1)); story.setAttribute('aria-setsize', '-1'); }
    var av = avatar(p, 40);
    var nameEl = h('strong', {}, [h('span', { text: p.name })]);
    var h3 = h('h3', { id: 'h' + i, dir: 'auto' }, [
      h('span', {}, [link ? h('a', { href: link, role: 'link', tabindex: '0' }, [nameEl]) : nameEl]),
      s.withTag ? h('span', {}, [S.withWord, h('a', { href: linkOf(s.withTag), role: 'link' }, [h('strong', { text: s.withTag.name })])]) : null,
      h('span', { text: S.shared })
    ]);
    var permalink = 'https://www.facebook.com/' + (p.user || 'profile.php') + '/posts/pfbid0SHARE' + i + '?' + CFT;
    story.append(
      h('div', { class: 'xhdr' }, [
        h('div', { class: 'xav' }, [link ? h('a', { href: link, 'aria-label': p.name, role: 'link', tabindex: '0' }, [av]) : av]),
        h('div', { class: 'xmeta' }, [h3, h('div', { class: 'xsub' }, [h('a', { href: permalink, role: 'link' }, [h('span', { text: S.ago })]), ' · ', globe()])])
      ]),
      h('div', { 'data-ad-comet-preview': 'message', 'data-ad-preview': 'message' }, [
        h('div', { dir: 'auto' }, ['Mọi người cùng xem nhé ', s.mention ? h('a', { href: linkOf(s.mention), role: 'link' }, [s.mention.name]) : null])
      ]),
      attachment(),
      h('div', { class: 'xufi' }, [actionBtn(S.like), actionBtn(S.comment), actionBtn(S.share)])
    );
    if (s.comments.length) story.appendChild(h('ul', { class: 'xcmts' }, s.comments.map(comment)));
    wrap.appendChild(story);
    return wrap;
  }

  // Danh sách tải thêm khi cuộn gần cuối (IntersectionObserver), có vòng "Đang tải…" (role=progressbar).
  function initList(scrollEl, container) {
    if (!N) { container.appendChild(h('div', { class: 'xempty', text: S.empty })); return; }
    var list = h('div', { class: 'xlist x1n2onr6' });
    if (V === 'feed') list.setAttribute('role', 'feed');
    var sentinel = h('div', { css: { height: '1px' } });
    container.append(list, sentinel);
    var loaded = 0;
    var loading = false;
    var moreBtn = null;
    function addBatch() {
      var target = list;
      if (V === 'batches') { target = h('div', { class: 'xbatch x9f619' }); list.appendChild(target); }
      var end = Math.min(N, loaded + BATCH);
      for (var i = loaded; i < end; i++) target.appendChild(storyEl(shares[i], i));
      loaded = end;
      M.loads++;
    }
    function rootBottom() { return scrollEl === document.scrollingElement ? window.innerHeight : scrollEl.getBoundingClientRect().bottom; }
    function nearEnd() { return sentinel.getBoundingClientRect().top < rootBottom() + 200; }
    function loadMore() {
      if (loading || loaded >= N || !list.isConnected) return;
      if (V === 'seemore' && loaded >= 2 * BATCH) { showMore(); return; }
      loading = true;
      var spin = h('div', { role: 'progressbar', 'aria-label': S.loading, class: 'xspin', text: S.loading });
      container.insertBefore(spin, sentinel);
      setTimeout(function () {
        spin.remove();
        addBatch();
        loading = false;
        if (nearEnd()) loadMore();
      }, DELAY);
    }
    function showMore() {
      if (moreBtn) return;
      moreBtn = h('div', { role: 'button', tabindex: '0', class: 'xmore', text: S.more });
      moreBtn.addEventListener('click', function () { moreBtn.remove(); moreBtn = null; addBatch(); });
      container.insertBefore(moreBtn, sentinel);
    }
    if (LOADER !== 'poll') {
      new IntersectionObserver(function (es) {
        if (es.some(function (e) { return e.isIntersecting; })) loadMore();
      }, { root: scrollEl === document.scrollingElement ? null : scrollEl, rootMargin: '0px 0px 200px 0px' }).observe(sentinel);
    }
    if (LOADER !== 'io') {
      var poll = setInterval(function () {
        if (!list.isConnected) { clearInterval(poll); return; }
        if (nearEnd()) loadMore();
      }, 250);
    }
    addBatch();
  }

  // Biến thể "virtual": chỉ giữ trong DOM các lượt share gần vùng đang nhìn (kiểu react-window).
  function initVirtual(scrollEl) {
    if (!N) { scrollEl.appendChild(h('div', { class: 'xempty', text: S.empty })); return; }
    var H = 300;
    var list = h('div', { class: 'xvlist' });
    scrollEl.appendChild(list);
    var loaded = Math.min(N, BATCH);
    var loading = false;
    var rendered = {};
    function place(i) {
      var el = storyEl(shares[i], i);
      el.style.top = (i * H) + 'px';
      var after = null;
      for (var c = list.firstElementChild; c; c = c.nextElementSibling) {
        if (Number(c.getAttribute('data-index')) > i) { after = c; break; }
      }
      list.insertBefore(el, after);
      rendered[i] = el;
    }
    function layout() {
      if (!list.isConnected) return;
      list.style.height = (loaded * H) + 'px';
      var top = scrollEl.scrollTop;
      var bottom = top + scrollEl.clientHeight;
      var a = Math.max(0, Math.floor(top / H) - 1);
      var b = Math.min(loaded - 1, Math.ceil(bottom / H) + 1);
      Object.keys(rendered).forEach(function (k) {
        var n = Number(k);
        if (n < a || n > b) { rendered[k].remove(); delete rendered[k]; }
      });
      for (var i = a; i <= b; i++) if (!rendered[i]) place(i);
      if (bottom >= loaded * H - H && loaded < N && !loading) {
        loading = true;
        var spin = h('div', { role: 'progressbar', class: 'xspin', text: S.loading });
        scrollEl.appendChild(spin);
        setTimeout(function () { spin.remove(); loaded = Math.min(N, loaded + BATCH); loading = false; M.loads++; layout(); }, DELAY);
      }
    }
    scrollEl.addEventListener('scroll', layout);
    // Khung xem trước bị ẩn thì sự kiện cuộn đến trễ: vẽ lại thêm theo hẹn giờ (trừ khi loader=io).
    if (LOADER !== 'io') {
      var tick = setInterval(function () { if (!list.isConnected) clearInterval(tick); else layout(); }, 100);
    }
    layout();
  }

  var app = document.getElementById('app');
  var qa = document.getElementById('qa');
  var overlay = null;
  var dlg = null;
  var postDlg = null;

  function closeBtn(onClose) {
    var b = h('div', { role: 'button', tabindex: '0', 'aria-label': S.close, class: 'xclose', 'data-mock-ui': '1', text: '✕' });
    b.addEventListener('click', onClose);
    return b;
  }

  function openShares() {
    closeShares();
    overlay = h('div', { class: 'xoverlay', 'data-mock-ui': '1' });
    dlg = h('div', { role: 'dialog', 'aria-labelledby': 'dlgTitle', class: 'xdlg' });
    var scroll = h('div', { class: 'xscroll' });
    dlg.append(h('div', { class: 'xdlghead' }, [h('h2', { id: 'dlgTitle', text: S.title }), closeBtn(closeShares)]), scroll);
    document.body.append(overlay, dlg);
    if (V === 'virtual') initVirtual(scroll);
    else initList(scroll, scroll);
  }

  function closeShares() {
    if (dlg) dlg.remove();
    if (overlay) overlay.remove();
    dlg = null;
    overlay = null;
  }

  function openPostDialog() {
    postDlg = h('div', { role: 'dialog', 'aria-label': S.postTitle(author.name), class: 'xdlg xlower' });
    var body = h('div', { class: 'xscroll' }, [postEl(false)]);
    var cms = [];
    for (var i = 0; i < 6; i++) cms.push(comment(commenter(100 + i)));
    body.appendChild(h('ul', { class: 'xcmts' }, cms));
    postDlg.append(h('div', { class: 'xdlghead' }, [h('h2', { text: S.postTitle(author.name) }), closeBtn(function () { postDlg.remove(); })]), body);
    document.body.appendChild(postDlg);
  }

  function postEl(withOpener) {
    var a = linkOf(author);
    var count = h('span', { class: 'xcount', role: 'button', tabindex: '0', 'data-mock-ui': '1', text: M.fbCountText });
    if (withOpener) count.addEventListener('click', openShares);
    return h('div', { class: 'xpost' }, [
      h('div', { class: 'xhdr' }, [
        h('a', { href: a, 'aria-label': author.name, role: 'link' }, [avatar(author, 40)]),
        h('div', { class: 'xmeta' }, [
          h('h4', {}, [h('a', { href: a, role: 'link' }, [h('strong', { text: author.name })])]),
          h('div', { class: 'xsub' }, [h('a', { href: 'https://www.facebook.com/tacgia.baigoc/posts/pfbid0ORIGINAL', role: 'link' }, ['29 tháng 11']), ' · ', globe()])
        ])
      ]),
      h('div', { dir: 'auto', css: { margin: '10px 0' }, text: 'Thông báo: mời các hội viên chia sẻ bài viết này.' }),
      h('div', { class: 'xfoot' }, [h('span', { text: EN ? '120 likes' : '120 lượt thích' }), h('span', {}, [h('span', { text: EN ? '8 comments' : '8 bình luận' }), '   ', count])]),
      h('div', { class: 'xufi' }, [actionBtn(S.like), actionBtn(S.comment), actionBtn(S.share)])
    ]);
  }

  if (V === 'page') {
    var pg = h('div', { class: 'xpage' }, [h('h1', { css: { fontSize: '20px' }, text: S.title })]);
    app.appendChild(pg);
    initList(document.scrollingElement, pg);
  } else {
    app.appendChild(postEl(true));
    if (V === 'stacked' || V === 'postdialog') openPostDialog();
    if (OPEN && V !== 'postdialog') openShares();
  }

  // Bấm ra ngoài khung thì đóng khung (giống Facebook). Khung Quét share chặn sự kiện nên không làm đóng khung.
  document.addEventListener('mousedown', function (e) {
    var t = e.target;
    if (!dlg || !t || !t.closest) return;
    if (dlg.contains(t) || qa.contains(t) || t.closest('[data-mock-ui]')) return;
    closeShares();
  });

  // Đếm mọi cú bấm vào link/nút của trang (nút Quét share không được bấm gì: phải giữ clicks = 0).
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest || qa.contains(t) || t.closest('[data-mock-ui]')) return;
    var hit = t.closest('a,[role="button"],button');
    if (!hit) return;
    M.clicks++;
    M.clickLog.push((hit.getAttribute('href') || hit.textContent || '').slice(0, 60));
    if (hit.tagName === 'A') e.preventDefault();
    if (hit.classList.contains('xbtn')) hit.classList.toggle('xon');
  }, true);

  function compare() {
    var inst = window.__quetSharePhase0;
    var r = inst && inst.result;
    if (!r) return { ok: false, note: 'Chưa có kết quả quét (window.__quetSharePhase0.result)' };
    var got = r.people.map(function (p) { return p.url; });
    var exp = M.expected.map(function (p) { return p.url; });
    var missing = exp.filter(function (u) { return got.indexOf(u) < 0; });
    var extra = got.filter(function (u) { return exp.indexOf(u) < 0; });
    var dup = got.length - new Set(got).size;
    var unknownOk = JSON.stringify(r.unknown) === JSON.stringify(M.unknownNames);
    var authorOk = M.excludedAuthor ? !!(r.excluded && r.excluded.url === M.excludedAuthor.url) : !r.excluded;
    return {
      ok: !missing.length && !extra.length && !dup && unknownOk && authorOk && M.clicks === 0,
      got: got.length, expected: exp.length, missing: missing, extra: extra, dup: dup,
      sameOrder: !missing.length && !extra.length && got.every(function (u, i) { return u === exp[i]; }),
      unknown: r.unknown, unknownOk: unknownOk, excluded: r.excluded ? r.excluded.url : null, authorOk: authorOk,
      fbCount: r.fbCount, fbCountOk: r.fbCount === M.fbCountText, clicks: M.clicks, clickLog: M.clickLog.slice(0, 5),
      strategy: r.strategy, compareOther: r.compare, endReason: r.endReason, elapsedMs: r.elapsedMs, mode: r.mode,
      virtualized: r.virtualized, seeMore: r.seeMore, stories: r.stories, sameNameFlags: r.people.filter(function (p) { return p.sameName; }).length
    };
  }
  M.compare = compare;
  M.openShares = openShares;
  M.closeShares = closeShares;

  var out = h('pre');
  var b1 = h('button', { type: 'button', text: 'Mở lại khung chia sẻ' });
  var b2 = h('button', { type: 'button', text: 'So kết quả' });
  b1.addEventListener('click', openShares);
  b2.addEventListener('click', function () { out.textContent = JSON.stringify(compare(), null, 1); });
  qa.append(h('div', { text: 'Biến thể: ' + V + ' | ' + N + ' lượt share | đáp án: ' + M.expected.length + ' người' }), b1, b2, out);
})();
