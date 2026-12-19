/**
 * zipReader.js
 * Zero-dependency, 100% client-side offline ZIP reader for parsing real Microsoft Excel (.xlsx) workbooks
 * directly in the browser (and Node.js for automated verification).
 *
 * Parses via End-of-Central-Directory (EOCD) -> Central Directory headers so Excel files using
 * bit-3 Data Descriptors (where local header compressedSize = 0) are decoded accurately every time.
 */

const textDecoder = new TextDecoder('utf-8');

function readU16LE(view, off) {
  return view.getUint16(off, true);
}

function readU32LE(view, off) {
  return view.getUint32(off, true);
}

async function inflateRawBytes(compressedBytes) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const reader = ds.readable.getReader();
    const chunks = [];
    let totalLen = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        totalLen += value.byteLength;
      }
    }
    const out = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }

  // Fallback for older Node.js environments lacking global DecompressionStream
  const zlib = await import('node:zlib');
  const buf = zlib.inflateRawSync(compressedBytes);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/**
 * Locate End of Central Directory (0x06054b50) scanning backwards from EOF.
 */
function findEocdOffset(bytes, view) {
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = readU16LE(view, i + 20);
      if (i + 22 + commentLen === bytes.length) {
        return i;
      }
    }
  }
  // Relaxed scan if trailing padding bytes exist
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  return -1;
}

/**
 * Parse a ZIP archive (`Uint8Array` or `ArrayBuffer`) and return a lightweight archive accessor:
 * - `listPaths()`: string[]
 * - `has(path)`: boolean
 * - `getBytes(path)`: Promise<Uint8Array | null>
 * - `getText(path)`: Promise<string | null>
 */
export function openZipArchive(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 22) {
    throw new Error('File không hợp lệ (dung lượng quá nhỏ để là file .xlsx).');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOff = findEocdOffset(bytes, view);
  if (eocdOff < 0) {
    throw new Error('Không đọc được cấu trúc ZIP của file .xlsx (hãy kiểm tra lại định dạng .xlsx, không phải .xls cũ).');
  }

  const cdCount = readU16LE(view, eocdOff + 10);
  const cdSize = readU32LE(view, eocdOff + 12);
  const cdOffset = readU32LE(view, eocdOff + 16);

  if (cdOffset + cdSize > bytes.byteLength) {
    throw new Error('Cấu trúc Central Directory của file .xlsx bị lỗi hoặc bị cắt cụt.');
  }

  const entryMap = new Map(); // exact normalized path -> descriptor
  const lowerMap = new Map(); // lowercase path -> exact path

  let ptr = cdOffset;
  for (let i = 0; i < cdCount && ptr + 46 <= bytes.byteLength; i += 1) {
    const sig = readU32LE(view, ptr);
    if (sig !== 0x02014b50) break;

    const method = readU16LE(view, ptr + 10);
    const compSize = readU32LE(view, ptr + 20);
    const uncompSize = readU32LE(view, ptr + 24);
    const nameLen = readU16LE(view, ptr + 28);
    const extraLen = readU16LE(view, ptr + 30);
    const commentLen = readU16LE(view, ptr + 32);
    const localOff = readU32LE(view, ptr + 42);

    const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
    const rawPath = textDecoder.decode(nameBytes).replace(/\\/g, '/').replace(/^\/+/, '');

    if (rawPath && !rawPath.endsWith('/')) {
      entryMap.set(rawPath, {
        path: rawPath,
        method,
        compSize,
        uncompSize,
        localOff
      });
      lowerMap.set(rawPath.toLowerCase(), rawPath);
    }

    ptr += 46 + nameLen + extraLen + commentLen;
  }

  const cache = new Map();

  function resolveKey(path) {
    const norm = String(path || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (entryMap.has(norm)) return norm;
    return lowerMap.get(norm.toLowerCase()) || null;
  }

  async function getBytes(path) {
    const key = resolveKey(path);
    if (!key) return null;
    if (cache.has(key)) return cache.get(key);

    const desc = entryMap.get(key);
    if (desc.localOff + 30 > bytes.byteLength) return null;
    if (readU32LE(view, desc.localOff) !== 0x04034b50) return null;

    const localNameLen = readU16LE(view, desc.localOff + 26);
    const localExtraLen = readU16LE(view, desc.localOff + 28);
    const dataStart = desc.localOff + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + desc.compSize;
    if (dataEnd > bytes.byteLength) return null;

    const slice = bytes.subarray(dataStart, dataEnd);
    let out;
    if (desc.method === 0) {
      out = new Uint8Array(slice);
    } else if (desc.method === 8) {
      out = await inflateRawBytes(slice);
    } else {
      throw new Error(`Không hỗ trợ phương thức nén ZIP #${desc.method} trong entry ${key}.`);
    }

    cache.set(key, out);
    return out;
  }

  async function getText(path) {
    const b = await getBytes(path);
    if (!b) return null;
    return textDecoder.decode(b);
  }

  return {
    listPaths: () => [...entryMap.keys()],
    has: (p) => resolveKey(p) !== null,
    getBytes,
    getText
  };
}
