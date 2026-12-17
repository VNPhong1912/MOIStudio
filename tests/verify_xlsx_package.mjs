/**
 * verify_xlsx_package.mjs
 * Headless verification of xlsxExporter.js OpenXML ZIP output by mocking browser DOM hooks
 * and writing a real .xlsx file to disk for Python zipfile + XML schema validation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildDemoPthLineProject } from '../js/storage/idbStore.js';

// Minimal 1x1 transparent PNG bytes for headless Node canvas mock
const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  )
);

let capturedBlob = null;
globalThis.Image = class {
  set src(_v) {
    setTimeout(() => this.onload && this.onload(), 0);
  }
  get naturalWidth() { return 800; }
  get naturalHeight() { return 600; }
};

globalThis.document = {
  body: { appendChild() {} },
  createElement(tag) {
    if (tag === 'canvas') {
      return {
        width: 720,
        height: 440,
        getContext() {
          return new Proxy({}, { get: () => () => ({ width: 20 }) });
        },
        toBlob(cb) {
          cb(new Blob([TINY_PNG], { type: 'image/png' }));
        }
      };
    }
    return { click() {}, remove() {} };
  }
};

globalThis.URL.createObjectURL = (blob) => {
  capturedBlob = blob;
  return 'blob:test';
};
globalThis.URL.revokeObjectURL = () => {};

const { exportProjectToXlsx } = await import('../js/export/xlsxExporter.js');
const demo = buildDemoPthLineProject();
await exportProjectToXlsx(demo);

const outPath = path.resolve('C:/Users/dell/.gemini/antigravity/scratch/moi-studio/tests/_test_out.xlsx');
const ab = await capturedBlob.arrayBuffer();
fs.writeFileSync(outPath, Buffer.from(ab));
console.log(`Wrote ${ab.byteLength} bytes to ${outPath}`);
