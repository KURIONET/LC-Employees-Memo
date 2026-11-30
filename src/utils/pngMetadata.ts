import { migrateImportBundle } from '../db/database';
import type { ExportBundle } from '../types/models';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const CHUNK_KEYWORD = 'LC_EMPLOYEES_MEMO_V1';

// CRC32 テーブル（PNGチャンク整合性チェック用）
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function createTextChunk(keyword: string, textValue: string): Uint8Array {
  const encoder = new TextEncoder();
  const keyBytes = encoder.encode(keyword);
  const valBytes = encoder.encode(textValue);
  const data = new Uint8Array(keyBytes.length + 1 + valBytes.length);
  data.set(keyBytes, 0);
  data[keyBytes.length] = 0; // null separator
  data.set(valBytes, keyBytes.length + 1);

  const typeBytes = encoder.encode('tEXt');
  const chunk = new Uint8Array(4 + 4 + data.length + 4);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk.set(typeBytes, 4);
  chunk.set(data, 8);

  const crcInput = chunk.subarray(4, 8 + data.length);
  view.setUint32(8 + data.length, crc32(crcInput), false);
  return chunk;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * PNG Blob の IEND チャンク直前に職員名簿JSON(Base64化)を安全な tEXt チャンクとして埋め込む
 */
export async function embedBundleIntoPng(pngBlob: Blob, bundle: ExportBundle): Promise<Blob> {
  const bytes = new Uint8Array(await pngBlob.arrayBuffer());
  if (!isPng(bytes)) {
    throw new Error('PNGフォーマットではありません。');
  }

  // IEND チャンクの開始位置を探す
  let offset = 8;
  let iendOffset = -1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    if (type === 'IEND') {
      iendOffset = offset;
      break;
    }
    offset += 12 + length;
  }

  if (iendOffset < 0) {
    throw new Error('PNGの終端チャンク(IEND)が見つかりませんでした。');
  }

  const encodedJson = utf8ToBase64(JSON.stringify(bundle));
  const textChunk = createTextChunk(CHUNK_KEYWORD, encodedJson);

  const out = new Uint8Array(bytes.length + textChunk.length);
  out.set(bytes.subarray(0, iendOffset), 0);
  out.set(textChunk, iendOffset);
  out.set(bytes.subarray(iendOffset), iendOffset + textChunk.length);

  return new Blob([out], { type: 'image/png' });
}

/**
 * PNG ファイルから埋め込み済みの職員名簿JSON(tEXtチャンク)を抽出する
 */
export async function extractBundleFromPng(file: Blob): Promise<ExportBundle> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPng(bytes)) {
    throw new Error('有効なPNG画像ではありません。');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('latin1');
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > bytes.length) break;

    if (type === 'tEXt') {
      const chunkData = bytes.subarray(dataStart, dataEnd);
      const sepIdx = chunkData.indexOf(0);
      if (sepIdx > 0) {
        const keyword = decoder.decode(chunkData.subarray(0, sepIdx));
        if (keyword === CHUNK_KEYWORD) {
          const b64 = decoder.decode(chunkData.subarray(sepIdx + 1));
          const jsonText = base64ToUtf8(b64);
          return migrateImportBundle(JSON.parse(jsonText));
        }
      }
    }

    if (type === 'IEND') break;
    offset += 12 + length;
  }

  throw new Error(
    'このPNG画像には「LC 職員名簿」の埋め込みデータが見つかりませんでした。（SNS等で再圧縮された画像はメタデータが削除される場合があります）'
  );
}
