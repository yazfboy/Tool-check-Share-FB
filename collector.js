// Quét danh sách người share — dán vào Console khi đang mở khung "lượt chia sẻ" của bài viết.
// Chỉ đọc những gì đang hiện trên màn hình, không gửi dữ liệu đi đâu.
(async () => {
  if (window.__quetShare) window.__quetShare.stop = true;
  const st = (window.__quetShare = { stop: false });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const SKIP = new Set(('photo photos watch reel reels groups events pages page pg hashtag share sharer marketplace ' +
    'gaming notifications messages friends bookmarks saved search help policies privacy settings login ads business ' +
    'stories media video videos live fundraisers posts commerce legal terms me checkpoint dialog plugins ufi composer ' +
    'donate profile people permalink story l').split(' '));

  // Link Facebook -> khoá chuẩn: "id:123..." hoặc "u:username"
  const norm = (href) => {
    let u;
    try { u = new URL(href, 'https://www.facebook.com'); } catch (e) { return null; }
    if (!/(^|\.)(facebook|fb)\.com$/i.test(u.hostname)) return null;
    const p = u.pathname.split('/').filter(Boolean);
    if (!p.length) return null;
    if (p[0] === 'profile.php') { const id = u.searchParams.get('id'); return id && /^\d+$/.test(id) ? 'id:' + id : null; }
    if (p[0] === 'people' && /^\d+$/.test(p[2] || '')) return 'id:' + p[2];
    if (p[0] === 'groups' && p[2] === 'user' && /^\d+$/.test(p[3] || '')) return 'id:' + p[3];
    let s = p[0];
    try { s = decodeURIComponent(s); } catch (e) { /* giữ nguyên */ }
    s = s.toLowerCase();
    if (SKIP.has(s) || s.includes('.php')) return null;
    if (/^\d+$/.test(s)) return 'id:' + s;
    return /^[a-z0-9.]{3,}$/.test(s) ? 'u:' + s : null;
  };
  const toUrl = (k) => k.startsWith('id:') ? 'https://www.facebook.com/profile.php?id=' + k.slice(3) : 'https://www.facebook.com/' + k.slice(2);
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  // Khung hiển thị trạng thái (tạo bằng DOM, không dùng innerHTML vì Facebook bật Trusted Types)
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'fixed', right: '16px', bottom: '16px', zIndex: 2147483647, width: '340px',
    background: '#101418', color: '#fff', font: '14px/1.45 system-ui,sans-serif', padding: '14px', borderRadius: '10px',
    boxShadow: '0 8px 30px rgba(0,0,0,.35)' });
  const msg = document.createElement('div');
  box.append(msg);
  document.body.append(box);
  const say = (t) => { msg.textContent = t; };

  const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(visible);
  let root = null, most = -1;
  for (const d of dialogs) { const n = d.querySelectorAll('a[href]').length; if (n > most) { most = n; root = d; } }
  if (!root && /\/shares?\b/.test(location.pathname)) root = document.querySelector('[role="main"]');
  if (!root) {
    say('Chưa thấy khung "lượt chia sẻ". Mở bài viết, bấm vào số lượt chia sẻ dưới bài cho danh sách hiện ra, rồi chạy lại script.');
    setTimeout(() => box.remove(), 12000);
    return;
  }

  const found = new Map();
  let mode = 'bài share';
  const add = (k, name) => {
    if (!k) return;
    const cur = found.get(k);
    if (!cur) found.set(k, { name: name || '' });
    else if (!cur.name && name) cur.name = name;
  };
  const textOf = (a) => ((a.innerText || a.getAttribute('aria-label') || '').trim().split('\n')[0] || '').trim();

  const collect = () => {
    const arts = [...root.querySelectorAll('[role="article"]')].filter((a) => !a.parentElement.closest('[role="article"]'));
    if (arts.length) {
      mode = 'bài share';
      for (const art of arts) {
        // Link trang cá nhân đầu tiên trong mỗi bài share là người share (ảnh đại diện / tên)
        let key = null, name = '', label = '', seen = 0;
        for (const a of art.querySelectorAll('a[href]')) {
          const k = norm(a.getAttribute('href'));
          if (!k) continue;
          if (!key) key = k;
          if (k === key) {
            name = ((a.innerText || '').trim().split('\n')[0] || '').trim();
            if (!label) label = (a.getAttribute('aria-label') || '').trim();
          }
          if (name || ++seen > 6) break;
        }
        add(key, name || label);
      }
    } else {
      // Dự phòng: không thấy từng bài share thì lấy mọi link tên người trong khung
      mode = 'mọi link trong khung';
      for (const a of root.querySelectorAll('a[href]')) { const t = textOf(a); if (t) add(norm(a.getAttribute('href')), t); }
    }
  };

  const findScroller = () => {
    let best = null, h = 0;
    for (const el of root.querySelectorAll('div')) {
      if (el.scrollHeight > el.clientHeight + 40 && el.scrollHeight > h) {
        const oy = getComputedStyle(el).overflowY;
        if (oy === 'auto' || oy === 'scroll') { h = el.scrollHeight; best = el; }
      }
    }
    return best;
  };

  box.style.cursor = 'pointer';
  box.title = 'Bấm để dừng';
  box.onclick = () => { st.stop = true; };
  let scroller = findScroller(), idle = 0, last = -1;
  for (let round = 0; !st.stop && idle < 6 && round < 800; round++) {
    collect();
    say('Đang quét… đã thấy ' + found.size + ' người share. Bấm vào khung này để dừng sớm.');
    if (found.size === last) idle++; else { idle = 0; last = found.size; }
    if (!scroller || round % 10 === 9) scroller = findScroller() || scroller;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    const arts = root.querySelectorAll('[role="article"]');
    if (arts.length) arts[arts.length - 1].scrollIntoView({ block: 'end' });
    await sleep(1200 + Math.random() * 1300);
  }
  if (window.__quetShare !== st) { box.remove(); return; }
  collect();
  box.onclick = null;
  box.style.cursor = 'default';

  const lines = ['# Quét lúc ' + new Date().toLocaleString('vi-VN') + ' | ' + found.size + ' người | cách lấy: ' + mode + ' | ' + location.href.split('?')[0]];
  for (const [k, v] of found) lines.push((v.name || '(không rõ tên)').replace(/\t/g, ' ') + '\t' + toUrl(k));
  const text = lines.join('\n');
  console.log(text);

  say('Xong: ' + found.size + ' người share (chỉ tính share công khai). Bấm Copy rồi dán vào trang đối chiếu.');
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.readOnly = true;
  Object.assign(ta.style, { width: '100%', height: '120px', marginTop: '10px', font: '12px/1.4 monospace', color: '#101418', background: '#fff', border: '0', borderRadius: '6px', padding: '6px' });
  const row = document.createElement('div');
  Object.assign(row.style, { display: 'flex', gap: '8px', marginTop: '10px' });
  const btn = (label, bg, fn) => {
    const b = document.createElement('button');
    b.textContent = label;
    Object.assign(b.style, { flex: '1', padding: '10px', border: '0', borderRadius: '6px', font: '600 14px system-ui,sans-serif', background: bg, color: '#101418', cursor: 'pointer' });
    b.onclick = fn;
    return b;
  };
  const copyBtn = btn('Copy', '#ffd84a', async () => {
    try { await navigator.clipboard.writeText(text); } catch (e) { ta.select(); document.execCommand('copy'); }
    copyBtn.textContent = 'Đã copy ✓';
  });
  row.append(copyBtn, btn('Đóng', '#d5dbe1', () => box.remove()));
  box.append(ta, row);
})();
