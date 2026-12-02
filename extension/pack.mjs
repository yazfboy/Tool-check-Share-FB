// Đóng gói thư mục extension thành file extension/quet-share-extension.zip (không cần thư viện ngoài).
// Chạy: node extension/pack.mjs          (tạo/cập nhật file zip)
// Kiểm: node extension/pack.mjs --check  (kiểm tra file zip hiện tại khớp nguồn)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const EXT_DIR = dirname(fileURLToPath(import.meta.url));
export const ZIP_PATH = join(EXT_DIR, 'quet-share-extension.zip');

export const FILES = [
  'manifest.json',
  'background.js',
  'bridge.js',
  'fb-scan.js',
  'fb-verify.js',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ -1) >>> 0;
}

// Dùng mốc thời gian cố định (DOS timestamp) để bản build tạo ra byte giống hệt nhau khi nguồn không đổi.
const FIXED_DOS_TIME = (12 << 11) | (0 << 5) | 0;
const FIXED_DOS_DATE = ((2026 - 1980) << 9) | (11 << 5) | 29;

export function buildZipBuffer() {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const rel of FILES) {
    const data = readFileSync(join(EXT_DIR, rel));
    const nameBuf = Buffer.from(rel, 'utf8');
    const crc = crc32(data);
    const compressed = deflateRawSync(data, { level: 9 });
    const useStore = compressed.length >= data.length;
    const body = useStore ? data : compressed;
    const method = useStore ? 0 : 8;

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(FIXED_DOS_TIME, 10);
    local.writeUInt16LE(FIXED_DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(FIXED_DOS_TIME, 12);
    central.writeUInt16LE(FIXED_DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    locals.push(local, body);
    centrals.push(central);
    offset += local.length + body.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(FILES.length, 8);
  eocd.writeUInt16LE(FILES.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuf, eocd]);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const expected = buildZipBuffer();
  if (process.argv.includes('--check')) {
    if (!existsSync(ZIP_PATH)) {
      console.error('Chưa có file ' + ZIP_PATH);
      process.exit(1);
    }
    const current = readFileSync(ZIP_PATH);
    if (!current.equals(expected)) {
      console.error('File zip chưa khớp mã nguồn hiện tại. Hãy chạy: node extension/pack.mjs');
      process.exit(1);
    }
    console.log('OK: quet-share-extension.zip khớp nguồn (' + expected.length + ' byte)');
  } else {
    writeFileSync(ZIP_PATH, expected);
    console.log('Đã đóng gói ' + ZIP_PATH + ' (' + expected.length + ' byte)');
  }
}
