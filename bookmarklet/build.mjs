// Build nút "Quét share" từ quet-share.js. Không cần cài thư viện (Node 18+).
//   node bookmarklet/build.mjs          -> ghi quet-share.bookmarklet.txt và nhúng mã vào cai-dat.html
//   node bookmarklet/build.mjs --check  -> chỉ kiểm tra 2 file đó có khớp quet-share.js hiện tại không
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const PATHS = {
  src: join(here, 'quet-share.js'),
  txt: join(here, 'quet-share.bookmarklet.txt'),
  page: join(here, 'cai-dat.html')
};
const START = '<!-- BUILD:PAYLOAD -->';
const END = '<!-- /BUILD:PAYLOAD -->';

// Bỏ dòng chú thích riêng (bắt đầu bằng //), thụt lề và dòng trống. Giữ xuống dòng để không lệ thuộc dấu ;
export function compact(src) {
  return src
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))
    .join('\n');
}

// Mã hoá các ký tự có thể bị trình duyệt cắt/hiểu sai trong URL: % xuống dòng tab # " < > & và ký tự ngoài ASCII.
export function toBookmarklet(code) {
  return 'javascript:' + code.replace(/[%\t\n#"<>&]|[^\x00-\x7F]/gu, (c) => encodeURIComponent(c));
}

export function build(src) {
  const code = compact(src);
  new Function(code); // báo lỗi cú pháp ngay khi build
  const url = toBookmarklet(code);
  if (decodeURIComponent(url.slice('javascript:'.length)) !== code) throw new Error('Mã hoá bookmarklet không khớp khi giải mã lại');
  const version = (/var VERSION = '([^']+)'/.exec(src) || [])[1] || '?';
  const hash = createHash('sha256').update(src).digest('hex').slice(0, 12);
  const payload = { version, hash, bookmarklet: url, console: src.replace(/\r\n/g, '\n') };
  const block = START + '\n<script id="payload" type="application/json">' +
    JSON.stringify(payload).replace(/</g, '\\u003c') + '</script>\n' + END;
  return { code, url, version, hash, block };
}

export function inject(page, block) {
  const a = page.indexOf(START);
  const b = page.indexOf(END);
  if (a < 0 || b < a) throw new Error('cai-dat.html thiếu cặp đánh dấu ' + START + ' … ' + END);
  return page.slice(0, a) + block + page.slice(b + END.length);
}

function main() {
  const check = process.argv.includes('--check');
  const src = readFileSync(PATHS.src, 'utf8');
  const out = build(src);
  const page = readFileSync(PATHS.page, 'utf8');
  const nextPage = inject(page, out.block);
  const nextTxt = out.url + '\n';
  if (check) {
    const okTxt = readFileSync(PATHS.txt, 'utf8') === nextTxt;
    const okPage = page === nextPage;
    console.log((okTxt ? 'OK  ' : 'CŨ ') + 'quet-share.bookmarklet.txt');
    console.log((okPage ? 'OK  ' : 'CŨ ') + 'cai-dat.html');
    if (!okTxt || !okPage) {
      console.log('=> Chạy lại: node bookmarklet/build.mjs');
      process.exit(1);
    }
    return;
  }
  writeFileSync(PATHS.txt, nextTxt);
  writeFileSync(PATHS.page, nextPage);
  console.log('v' + out.version + ' (' + out.hash + ')');
  console.log('nguồn:       ' + src.length + ' ký tự');
  console.log('bookmarklet: ' + out.url.length + ' ký tự -> quet-share.bookmarklet.txt');
  console.log('trang cài:   cai-dat.html');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
