import { migrateImportBundle } from '../db/database';
import { SCHEMA_VERSION, type Branch, type Employee, type ExportBundle } from '../types/models';

const SHARE_HASH_PREFIX = '#share=';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressUtf8(text: string): Promise<Uint8Array> {
  const input = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') {
    // プレフィックス 0x00 = 非圧縮フォールバック
    const out = new Uint8Array(input.length + 1);
    out[0] = 0;
    out.set(input, 1);
    return out;
  }
  const stream = new Blob([input]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  // プレフィックス 0x01 = deflate-raw 圧縮済み
  const out = new Uint8Array(compressed.length + 1);
  out[0] = 1;
  out.set(compressed, 1);
  return out;
}

async function decompressUtf8(bytes: Uint8Array): Promise<string> {
  if (bytes.length === 0) {
    throw new Error('共有データが空です。');
  }
  const flag = bytes[0];
  const payload = bytes.subarray(1);
  if (flag === 0) {
    return new TextDecoder().decode(payload);
  }
  if (flag === 1) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('このブラウザは共有URLの展開(DecompressionStream)に対応していません。');
    }
    const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const decompressed = new Uint8Array(await new Response(stream).arrayBuffer());
    return new TextDecoder().decode(decompressed);
  }
  throw new Error('未対応の共有データ形式です。');
}

/**
 * URL共有用に画像データ(avatarDataUrl)を除いた軽量バンドルを生成する
 */
export function buildShareBundle(
  branches: Branch[],
  employees: Employee[],
  options: { includeImages: boolean }
): ExportBundle {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'lc-employees-memo',
    branches: branches.map((b) => ({ ...b })),
    employees: employees.map((e) => ({
      ...e,
      profileData: {
        ...e.profileData,
        avatarDataUrl: options.includeImages ? e.profileData.avatarDataUrl : '',
      },
    })),
  };
}

/**
 * バンドルを圧縮URL（#share=...）へエンコードする
 */
export async function encodeShareUrl(
  branches: Branch[],
  employees: Employee[]
): Promise<{ url: string; length: number; isLong: boolean }> {
  const bundle = buildShareBundle(branches, employees, { includeImages: false });
  const json = JSON.stringify(bundle);
  const compressed = await compressUtf8(json);
  const token = bytesToBase64Url(compressed);
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const url = `${baseUrl}${SHARE_HASH_PREFIX}${token}`;
  return {
    url,
    length: url.length,
    isLong: url.length > 6000,
  };
}

/**
 * 共有URLまたはハッシュ文字列からバンドルをデコード・検証する
 */
export async function decodeShareInput(input: string): Promise<ExportBundle> {
  const trimmed = input.trim();
  const hashIdx = trimmed.indexOf(SHARE_HASH_PREFIX);
  const token =
    hashIdx >= 0
      ? trimmed.slice(hashIdx + SHARE_HASH_PREFIX.length).split('&')[0]
      : trimmed;

  if (!token) {
    throw new Error('共有URLにデータが含まれていません。');
  }
  const bytes = base64UrlToBytes(token);
  const json = await decompressUtf8(bytes);
  const raw = JSON.parse(json);
  return migrateImportBundle(raw);
}

export function extractShareHashFromLocation(): string | null {
  const hash = window.location.hash;
  if (!hash.startsWith(SHARE_HASH_PREFIX)) return null;
  const token = hash.slice(SHARE_HASH_PREFIX.length);
  return token ? hash : null;
}

export function clearShareHashFromLocation(): void {
  if (window.location.hash.startsWith(SHARE_HASH_PREFIX)) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
}

/**
 * 取り込み時に「他管理人の支部」として区分を変換するヘルパー
 */
export function applyImportOwnership(
  bundle: ExportBundle,
  asOtherBranch: boolean
): ExportBundle {
  if (!asOtherBranch) return bundle;
  return {
    ...bundle,
    branches: bundle.branches.map((b) => ({
      ...b,
      ownership: 'other',
    })),
  };
}
