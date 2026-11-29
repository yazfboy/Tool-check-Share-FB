// Server tĩnh cho trang Facebook giả lập (chỉ dùng để kiểm thử, chỉ nghe ở 127.0.0.1).
// Chạy: node bookmarklet/test/serve.mjs   (đổi cổng: PORT=5180 node bookmarklet/test/serve.mjs)
// Trang giả lập được gửi kèm CSP chặt như Facebook: không cho script/style nội tuyến, bật Trusted Types, chặn kết nối mạng.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = normalize(join(dirname(fileURLToPath(import.meta.url)), '..'));
const PORT = Number(process.env.PORT || 5179);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};
const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'"
].join('; ');

createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { res.writeHead(400); return res.end(); }
  if (path === '/') {
    res.writeHead(302, { Location: '/test/mock-facebook.html' });
    return res.end();
  }
  // Mã đúng như trong bookmark (giải mã quet-share.bookmarklet.txt) để chạy thử bằng thẻ script khi không bấm được bookmark.
  if (path === '/test/built-bookmarklet.js') {
    try {
      const url = (await readFile(join(ROOT, 'quet-share.bookmarklet.txt'), 'utf8')).trim();
      res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
      return res.end(decodeURIComponent(url.slice('javascript:'.length)));
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Chưa build: node bookmarklet/build.mjs');
    }
  }
  // /shares/... = trang lượt chia sẻ dạng cả trang (biến thể "page")
  const isMock = path === '/test/mock-facebook.html' || path.startsWith('/shares/');
  if (path.startsWith('/shares/')) path = '/test/mock-facebook.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT + sep)) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    const headers = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
    if (isMock) headers['Content-Security-Policy'] = STRICT_CSP;
    res.writeHead(200, headers);
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Không có file: ' + path);
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log('Trang Facebook giả lập: http://127.0.0.1:' + PORT + '/test/mock-facebook.html');
  console.log('Trang cài nút:          http://127.0.0.1:' + PORT + '/cai-dat.html');
});
