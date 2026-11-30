import {
  ABNORMALITY_EGO_CATALOG,
  DEFAULT_AGENT_EQUIPMENTS,
  PRESET_EMPLOYEE_NAMES,
} from '../data/lcMaster';
import { createEmptyAppearance, createEmptyEmployee, createId } from '../db/database';
import {
  SCHEMA_VERSION,
  type Branch,
  type DepartmentId,
  type Employee,
  type EmployeeAppearance,
  type EmployeeRank,
  type ExportBundle,
  type MasterOrCustomItem,
  type PanicType,
  type VirtueLevel,
} from '../types/models';
import { isNrbfBinary, parseNrbf } from './nrbfParser';
import { normalizeText } from './search';

export interface LcSaveParseResult {
  bundle: ExportBundle;
  sourceFormat: 'dat-nrbf' | 'save-as-xml';
  detectedDay: number | null;
  extractedCount: number;
  usedGlobalInventory: boolean;
  inventoryEquipCount: number;
  needsGlobalSave: boolean;
  warnings: string[];
}

export interface ParsedLcRawFile {
  file: File;
  kind: 'saveData' | 'saveGlobal' | 'both' | 'unknown';
  format: 'dat-nrbf' | 'save-as-xml';
  root: unknown;
  agentCount: number;
  equipCount: number;
  detectedDay: number | null;
}

/**
 * Lobotomy Corporation 内部のセフィラ名 / 数値ID → 部門ID変換
 * （実機セフィラ番号: 0=所属なし, 1=Malkut, 2=Netzach, 3=Hod, 4=Yesod, 5/6=Tiphereth, 7=Geburah, 8=Chesed, 9=Binah, 10=Chokhmah, 11=Kether）
 */
function mapSefiraToDepartment(raw: unknown): { department: DepartmentId; customDepartment: string } {
  if (raw === null || raw === undefined) {
    return { department: 'unassigned', customDepartment: '' };
  }
  const s = String(raw).trim().toLowerCase();
  if (!s || s === '0' || s === '-1' || s === 'none' || s === 'null' || s === 'unassigned') {
    return { department: 'unassigned', customDepartment: '' };
  }
  const map: Record<string, DepartmentId> = {
    '1': 'control',
    malkut: 'control',
    malkuth: 'control',
    control: 'control',
    '2': 'safety',
    netzach: 'safety',
    safety: 'safety',
    security: 'safety',
    '3': 'training',
    hod: 'training',
    training: 'training',
    '4': 'information',
    yesod: 'information',
    information: 'information',
    '5': 'central',
    '6': 'central',
    tiphereth: 'central',
    tiphereth1: 'central',
    tiphereth2: 'central',
    central: 'central',
    '7': 'disciplinary',
    gebura: 'disciplinary',
    geburah: 'disciplinary',
    disciplinary: 'disciplinary',
    '8': 'welfare',
    chesed: 'welfare',
    welfare: 'welfare',
    '9': 'extraction',
    binah: 'extraction',
    extraction: 'extraction',
    '10': 'record',
    chokhmah: 'record',
    hokma: 'record',
    record: 'record',
    '11': 'architecture',
    kether: 'architecture',
    architecture: 'architecture',
  };

  if (map[s]) {
    return { department: map[s], customDepartment: '' };
  }
  return { department: 'other', customDepartment: String(raw).trim() };
}

/**
 * LCの一次ステータス数値(HP/SP/作業/戦闘)からステータスレベル(I〜V / EX)を算出
 */
function statValueToVirtue(val: number): { label: VirtueLevel; levelNum: number } {
  if (!Number.isFinite(val) || val <= 0) return { label: '', levelNum: 1 };
  if (val >= 100) return { label: 'EX', levelNum: 5 };
  if (val >= 85) return { label: 'V', levelNum: 5 };
  if (val >= 65) return { label: 'IV', levelNum: 4 };
  if (val >= 45) return { label: 'III', levelNum: 3 };
  if (val >= 30) return { label: 'II', levelNum: 2 };
  return { label: 'I', levelNum: 1 };
}

/**
 * 4ステータスの合計レベルから職員ランク(I〜V)を算出（LC実機ルール準拠）
 */
function virtueSumToRank(sum: number): EmployeeRank {
  if (sum >= 16) return 5;
  if (sum >= 12) return 4;
  if (sum >= 9) return 3;
  if (sum >= 6) return 2;
  return 1;
}

/**
 * 4ステータス値から最大項目に応じたパニック性質を推定
 */
function inferPanicType(hp: number, mental: number, work: number, battle: number): PanicType {
  const maxVal = Math.max(hp, mental, work, battle);
  if (maxVal <= 0) return 'unset';
  if (hp === maxVal) return 'murder';
  if (mental === maxVal) return 'suicide';
  if (work === maxVal) return 'wander';
  return 'escape';
}

/**
 * Lobotomy Corporation 実機のアブノーマリティID下位番号（100000〜100106 の offset）→ カタログID対応表
 * - 武器ID: 200000 + offset (例: 200015=失楽園, 200038=黄昏, 200103=魔法の弾丸)
 * - 防具ID: 300000 + offset (例: 300015=失楽園, 300038=黄昏, 300103=魔法の弾丸)
 * - ギフトID: 400000 + offset (例: 400014=祝福, 400038=闇の黄昏を過しもの)
 */
const ABNORMALITY_OFFSET_TO_CATALOG_ID: Record<number, string> = {
  0: 'training-rabbit',
  1: 'scorched-girl',
  2: 'happy-teddy',
  3: 'red-shoes',
  4: 'queen-of-hatred',
  5: 'nothing-there',
  6: 'singing-machine',
  7: '1-76mhz',
  8: 'big-bird',
  9: 'one-sin',
  11: 'all-around-helper',
  12: 'spider-bud',
  13: 'beauty-and-beast',
  14: 'plague-doctor',
  15: 'whitenight',
  16: 'rudolta',
  17: 'nameless-fetus',
  18: 'forsaken-murderer',
  19: 'silent-orchestra',
  20: 'punishing-bird',
  21: 'old-lady',
  22: 'woman-facing-wall',
  23: 'snow-white-apple',
  24: 'dont-touch-me',
  26: 'queen-bee',
  27: 'bloodbath',
  28: 'opened-can',
  29: 'alriune',
  31: 'child-of-galaxy',
  32: 'little-red',
  33: 'big-bad-wolf',
  34: 'youre-bald',
  35: 'judgement-bird',
  36: 'fragment-universe',
  37: 'crumbling-armor',
  38: 'apocalypse-bird',
  39: 'king-of-greed',
  40: 'little-prince',
  41: 'laetitia',
  42: 'mountain-smiling',
  43: 'funeral-butterflies',
  44: 'burrowing-heaven',
  45: 'black-swan',
  46: 'naked-nest',
  47: 'dreaming-current',
  48: 'knight-of-despair',
  49: 'schadenfreude',
  50: 'scarecrow',
  51: 'warm-hearted-woodsman',
  52: 'shy-look-today',
  53: 'fairy-festival',
  54: 'meat-lantern',
  55: 'dimension-variant',
  56: 'censored',
  57: 'porccubus',
  58: 'blue-star',
  59: 'grave-cherry',
  60: 'void-dream',
  61: 'firebird',
  62: 'parasite-tree',
  63: 'melting-love',
  64: 'army-in-black',
  65: 'la-luna',
  102: 'snow-queen',
  103: 'der-freischutz',
  104: 'yin',
  105: 'heroic-monk',
  106: 'ppodae',
};

/** 特殊なギフトID（複数ギフトを持つアブノーマリティ等）の個別マッピング */
const SPECIAL_GIFT_ID_MAP: Record<number, { id: string; name: string; riskLevel: 'ZAYIN' | 'TETH' | 'HE' | 'WAW' | 'ALEPH' }> = {
  400014: { id: 'plague-doctor', name: '祝福', riskLevel: 'ZAYIN' },
  400038: { id: 'apocalypse-bird', name: '闇の黄昏を過しもの', riskLevel: 'ALEPH' },
  400037: { id: 'crumbling-armor', name: '内なる勇気', riskLevel: 'TETH' },
  4000371: { id: 'crumbling-armor', name: '匹夫の勇（青）', riskLevel: 'TETH' },
  4000372: { id: 'crumbling-armor', name: '匹夫の勇（橙）', riskLevel: 'TETH' },
  4000373: { id: 'crumbling-armor', name: '匹夫の勇（赤）', riskLevel: 'TETH' },
  400102: { id: 'snow-queen', name: '氷のかけら', riskLevel: 'HE' },
  4001021: { id: 'snow-queen', name: '冬の残酷さとバラの香りを知るもの', riskLevel: 'HE' },
  4000331: { id: 'big-bad-wolf', name: '羊の皮', riskLevel: 'WAW' },
};

const CATALOG_BY_ID = new Map(ABNORMALITY_EGO_CATALOG.map((c) => [c.id, c]));

/**
 * セーブデータ全体のインベントリ情報（saveGlobal の inventory.equips 等）を走査し、
 * 個別インスタンスID (equipInstanceId) → 装備メタID (equipTypeId: 200xxx, 300xxx) の対応辞書を構築する
 */
function buildInventoryInstanceMap(roots: unknown[]): Map<number, number> {
  const map = new Map<number, number>();
  const seen = new WeakSet<object>();

  function walk(node: unknown, depth = 0) {
    if (depth > 24 || !node || typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);

    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }

    const obj = node as Record<string, unknown>;
    const instId = getNumericStat(obj, ['equipInstanceId', 'instanceId']);
    const metaId = getNumericStat(obj, ['equipTypeId', 'metaId', 'equipId', 'typeId']);
    if (instId > 0 && metaId >= 100000) {
      map.set(instId, metaId);
    }

    for (const v of Object.values(obj)) {
      walk(v, depth + 1);
    }
  }

  for (const r of roots) {
    walk(r);
  }
  return map;
}

function resolveEquipment(
  rawIdOrName: unknown,
  kind: 'weapon' | 'suit' | 'gift',
  inventoryMap: Map<number, number>
): MasterOrCustomItem | null {
  if (rawIdOrName === null || rawIdOrName === undefined || rawIdOrName === '') return null;

  // オブジェクト型で渡された場合（例: { equipTypeId: 200015 } や { metaId: 400038 } や { equipInstanceId: 12 }）
  if (typeof rawIdOrName === 'object') {
    const obj = rawIdOrName as Record<string, unknown>;
    const directMeta = obj.equipTypeId ?? obj.metaId ?? obj.typeId ?? obj.id ?? obj.name;
    if (directMeta !== undefined && directMeta !== null && directMeta !== rawIdOrName) {
      return resolveEquipment(directMeta, kind, inventoryMap);
    }
    const inst = obj.equipInstanceId ?? obj.instanceId;
    if (inst !== undefined) {
      return resolveEquipment(inst, kind, inventoryMap);
    }
    return null;
  }

  if (typeof rawIdOrName === 'number' || /^\d+$/.test(String(rawIdOrName).trim())) {
    let num = Number(rawIdOrName);
    if (!Number.isFinite(num) || num < 0) return null;

    // weaponId === 0 / armorId === 0 は未装備（標準の警棒 / スーツ）
    if (num === 0) {
      if (kind === 'weapon') {
        return {
          id: DEFAULT_AGENT_EQUIPMENTS.weapon.id,
          name: DEFAULT_AGENT_EQUIPMENTS.weapon.name,
          isCustom: false,
          riskLevel: 'ZAYIN',
        };
      }
      if (kind === 'suit') {
        return {
          id: DEFAULT_AGENT_EQUIPMENTS.suit.id,
          name: DEFAULT_AGENT_EQUIPMENTS.suit.name,
          isCustom: false,
          riskLevel: 'ZAYIN',
        };
      }
      return null;
    }

    // 最優先：小さい数値（インベントリの個別インスタンスID）を saveGlobal のインベントリ辞書から装備メタIDへ変換
    if (num < 100000 && inventoryMap.has(num)) {
      num = inventoryMap.get(num)!;
    }

    // 初期装備メタID (200000=警棒, 300000=スーツ / インベントリに無い場合の1=警棒, 2=スーツ)
    if (kind === 'weapon' && (num === 1 || num === 200000)) {
      return {
        id: DEFAULT_AGENT_EQUIPMENTS.weapon.id,
        name: DEFAULT_AGENT_EQUIPMENTS.weapon.name,
        isCustom: false,
        riskLevel: 'ZAYIN',
      };
    }
    if (kind === 'suit' && (num === 2 || num === 300000)) {
      return {
        id: DEFAULT_AGENT_EQUIPMENTS.suit.id,
        name: DEFAULT_AGENT_EQUIPMENTS.suit.name,
        isCustom: false,
        riskLevel: 'ZAYIN',
      };
    }

    // 特殊ギフトIDの直接照合
    if (kind === 'gift' && SPECIAL_GIFT_ID_MAP[num]) {
      const sp = SPECIAL_GIFT_ID_MAP[num];
      return { id: sp.id, name: sp.name, isCustom: false, riskLevel: sp.riskLevel };
    }

    // 200xxx (武器) / 300xxx (防具) / 400xxx (ギフト) / 100xxx (本体ID) → offset を算出
    let offset = -1;
    if (num >= 100000 && num < 500000) {
      offset = num % 100000;
    } else if (num >= 1000000 && num < 5000000) {
      // 7桁ギフト派生ID等の場合は先頭6桁へ正規化して試す
      const base6 = Math.floor(num / 10);
      if (base6 >= 100000 && base6 < 500000) {
        offset = base6 % 100000;
      }
    }

    const catalogId = offset >= 0 ? ABNORMALITY_OFFSET_TO_CATALOG_ID[offset] : undefined;
    if (catalogId) {
      const entry = CATALOG_BY_ID.get(catalogId);
      if (entry) {
        if (kind === 'gift') {
          const giftName = entry.gifts?.[0] ?? entry.egoName ?? entry.abnormalityName;
          return { id: entry.id, name: giftName, isCustom: false, riskLevel: entry.riskLevel };
        }
        const riskLevel =
          kind === 'weapon'
            ? entry.weaponRiskLevel ?? entry.riskLevel
            : entry.suitRiskLevel ?? entry.riskLevel;
        return {
          id: entry.id,
          name: entry.egoName ?? entry.abnormalityName,
          isCustom: false,
          riskLevel,
        };
      }
    }

    return {
      name: num < 100000 ? `装備個体ID:${num}` : `E.G.O. ID:${num}`,
      isCustom: true,
    };
  }

  // 文字列（日本語名・英語名）での照合
  const text = String(rawIdOrName).trim();
  if (!text) return null;
  const q = normalizeText(text);
  const matched = ABNORMALITY_EGO_CATALOG.find(
    (c) =>
      (c.egoName && normalizeText(c.egoName) === q) ||
      (c.egoEnglishName && normalizeText(c.egoEnglishName) === q) ||
      normalizeText(c.abnormalityName) === q ||
      (c.gifts && c.gifts.some((g) => normalizeText(g) === q))
  );
  if (matched) {
    const riskLevel =
      kind === 'weapon'
        ? matched.weaponRiskLevel ?? matched.riskLevel
        : kind === 'suit'
          ? matched.suitRiskLevel ?? matched.riskLevel
          : matched.riskLevel;
    const name =
      kind === 'gift' ? matched.gifts?.[0] ?? matched.egoName ?? text : matched.egoName ?? text;
    return { id: matched.id, name, isCustom: false, riskLevel };
  }

  return { name: text, isCustom: true };
}

/**
 * Save as XML MOD が出力するXMLノードを再帰的にJS値へ変換する
 */
function parseXmlElement(el: Element): unknown {
  const children = Array.from(el.children);
  if (children.length === 0) {
    const text = (el.textContent ?? '').trim();
    if (text === 'True' || text === 'true') return true;
    if (text === 'False' || text === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
    return text;
  }

  const directType = children.find((c) => c.tagName === 'type');
  const directValue = children.find((c) => c.tagName === 'value');
  if (directValue && children.length <= 2) {
    return parseXmlElement(directValue);
  }

  const tagNames = children.map((c) => c.tagName);
  const allItemLike = tagNames.every(
    (t) => t === 'item' || t === 'element' || t === 'Agent' || t === 'agent' || t === 'entry'
  );
  if (allItemLike && children.length > 0) {
    return children.map((c) => parseXmlElement(c));
  }

  const obj: Record<string, unknown> = {};
  const grouped = new Map<string, Element[]>();
  for (const child of children) {
    if (directType && child === directType) continue;
    const key = child.getAttribute('name') || child.getAttribute('key') || child.tagName;
    const list = grouped.get(key) ?? [];
    list.push(child);
    grouped.set(key, list);
  }

  for (const [key, els] of grouped.entries()) {
    obj[key] = els.length === 1 ? parseXmlElement(els[0]) : els.map((e) => parseXmlElement(e));
  }
  return obj;
}

function getNumericStat(obj: Record<string, unknown> | undefined, keys: string[]): number {
  if (!obj) return 0;
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim())) return Number(v);
    if (v && typeof v === 'object' && 'value' in v) {
      const inner = (v as Record<string, unknown>).value;
      if (typeof inner === 'number') return inner;
    }
  }
  return 0;
}

/**
 * 妥当な Lobotomy Corporation のゲーム内日数インデックス（0〜55、実プレイ Day 1〜50+余白）か判定する
 * ※saveData.dat の dayList に含まれる特殊キー（10000 / 10010 等）を除外する
 */
function isValidGameDayIndex(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 55;
}

/**
 * 展開済みのセーブデータオブジェクトからエージェント配列と妥当な日数を探索する
 */
function extractAgentRecords(root: unknown): { agents: Record<string, unknown>[]; day: number | null } {
  const found: Record<string, unknown>[] = [];
  let detectedDay: number | null = null;
  const seen = new WeakSet<object>();

  function looksLikeAgent(obj: Record<string, unknown>): boolean {
    const hasName =
      typeof obj.name === 'string' ||
      typeof obj.customName === 'string' ||
      typeof obj.agentName === 'string';
    const hasLcFields =
      'primaryStat' in obj ||
      'currentSefira' in obj ||
      'lastServiceSefira' in obj ||
      'weaponId' in obj ||
      'armorId' in obj ||
      'instanceId' in obj ||
      'prefix' in obj;
    return hasName && hasLcFields;
  }

  // ルート直下の lastDay が妥当範囲（0〜55）なら最優先で採用
  let rootLastDay: number | null = null;
  if (root && typeof root === 'object' && !Array.isArray(root)) {
    const r = root as Record<string, unknown>;
    if (isValidGameDayIndex(r.lastDay)) {
      rootLastDay = r.lastDay;
      detectedDay = r.lastDay;
    }
  }

  function walk(node: unknown, depth = 0) {
    if (depth > 25 || !node || typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);

    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }

    const obj = node as Record<string, unknown>;

    if (rootLastDay === null) {
      if (isValidGameDayIndex(obj.lastDay) && (detectedDay === null || obj.lastDay > detectedDay)) {
        detectedDay = obj.lastDay;
      }
    }

    // dayList がある場合は、特殊キー(10000, 10010等)を除いた妥当な通常日（0〜55）から最新日を選ぶ
    if (obj.dayList && typeof obj.dayList === 'object' && !Array.isArray(obj.dayList)) {
      const dayDict = obj.dayList as Record<string, unknown>;
      // ルートの lastDay に対応するキーがあれば最優先
      if (rootLastDay !== null && dayDict[String(rootLastDay)] !== undefined) {
        detectedDay = rootLastDay;
        walk(dayDict[String(rootLastDay)], depth + 1);
        return;
      }

      const validDayKeys = Object.keys(dayDict)
        .map((k) => Number(k))
        .filter((n) => isValidGameDayIndex(n))
        .sort((a, b) => b - a);

      if (validDayKeys.length > 0) {
        detectedDay = validDayKeys[0];
        walk(dayDict[String(validDayKeys[0])], depth + 1);
        return;
      }

      // もし通常日キーが一切ない特殊セーブなら、フォールバックで中身だけ探索（detectedDayは設定しない）
      for (const val of Object.values(dayDict)) {
        walk(val, depth + 1);
      }
      return;
    }

    if (looksLikeAgent(obj)) {
      found.push(obj);
      return;
    }

    if (Array.isArray(obj.agentList)) {
      for (const item of obj.agentList) walk(item, depth + 1);
      return;
    }

    for (const value of Object.values(obj)) {
      walk(value, depth + 1);
    }
  }

  walk(root);
  return { agents: found, day: detectedDay };
}

function parsePartNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
    const m = trimmed.match(/(\d+)/);
    if (m) return Number(m[1]);
    return null;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    // Lobotomy Corporation 実機 spriteSet の Pair<int, int> ({ a: パック番号, b: パーツ番号 })
    if ('b' in obj && typeof obj.b === 'number' && Number.isFinite(obj.b)) {
      return Math.round(obj.b);
    }
    return parsePartNumber(obj.value ?? obj.id ?? obj.index ?? obj.spriteIndex ?? obj.num);
  }
  return null;
}

function channelToByte(v: number, isNormalized: boolean): number {
  const scaled = isNormalized ? Math.round(v * 255) : Math.round(v);
  return Math.max(0, Math.min(255, scaled));
}

function rgbToHex(r: number, g: number, b: number): string {
  const isNormalized = r <= 1 && g <= 1 && b <= 1;
  const rb = channelToByte(r, isNormalized);
  const gb = channelToByte(g, isNormalized);
  const bb = channelToByte(b, isNormalized);
  return `#${rb.toString(16).padStart(2, '0')}${gb.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`;
}

function parseColorToHex(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') {
    const t = val.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
    if (/^[0-9a-fA-F]{6}$/.test(t)) return `#${t.toLowerCase()}`;
    return '';
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const r = getNumericStat(obj, ['r', 'R', 'red']);
    const g = getNumericStat(obj, ['g', 'G', 'green']);
    const b = getNumericStat(obj, ['b', 'B', 'blue']);
    if ('r' in obj || 'R' in obj || 'red' in obj) {
      return rgbToHex(r, g, b);
    }
    if ('value' in obj) return parseColorToHex(obj.value);
  }
  return '';
}

function findValueByAliases(
  containers: Record<string, unknown>[],
  aliases: string[]
): unknown {
  const lowerAliases = aliases.map((a) => a.toLowerCase());
  for (const obj of containers) {
    for (const [k, v] of Object.entries(obj)) {
      if (lowerAliases.includes(k.toLowerCase()) && v !== undefined && v !== null) {
        return v;
      }
    }
  }
  return undefined;
}

/**
 * エージェントオブジェクト（および spriteData / spriteSet / customInfo 等の子オブジェクト）から
 * 髪型（前髪・後ろ髪・髪の色）および顔パーツ番号を抽出する
 */
function extractAppearance(raw: Record<string, unknown>): EmployeeAppearance {
  const app = createEmptyAppearance();
  const containers: Record<string, unknown>[] = [];
  const seen = new WeakSet<object>();

  const nestedKeys = [
    'spriteData',
    'spriteSet',
    'workerSprite',
    'customInfo',
    'customData',
    'appearance',
    'face',
    'hair',
    'sprite',
  ];

  function collect(obj: Record<string, unknown>, depth = 0) {
    if (depth > 4 || seen.has(obj)) return;
    seen.add(obj);
    for (const key of nestedKeys) {
      for (const [k, v] of Object.entries(obj)) {
        if (k.toLowerCase() === key.toLowerCase() && v && typeof v === 'object' && !Array.isArray(v)) {
          collect(v as Record<string, unknown>, depth + 1);
        }
      }
    }
    containers.push(obj);
  }

  collect(raw);

  app.frontHair = parsePartNumber(
    findValueByAliases(containers, ['frontHair', 'frontHairId', 'frontHairIndex', 'hairFront', 'front_hair'])
  );
  app.rearHair = parsePartNumber(
    findValueByAliases(containers, ['rearHair', 'backHair', 'rearHairId', 'backHairId', 'rearHairIndex', 'hairRear', 'rear_hair', 'back_hair'])
  );

  const colorRaw = findValueByAliases(containers, ['hairColor', 'hair_color', 'colorHair']);
  app.hairColor = parseColorToHex(colorRaw);
  if (!app.hairColor) {
    const rVal = findValueByAliases(containers, ['hairColorR', 'hairR']);
    const gVal = findValueByAliases(containers, ['hairColorG', 'hairG']);
    const bVal = findValueByAliases(containers, ['hairColorB', 'hairB']);
    if (typeof rVal === 'number' && typeof gVal === 'number' && typeof bVal === 'number') {
      app.hairColor = rgbToHex(rVal, gVal, bVal);
    }
  }

  app.normalEye = parsePartNumber(
    findValueByAliases(containers, ['eye', 'normalEye', 'eyeId', 'eyeIndex', 'defaultEye', 'eye_normal'])
  );
  app.normalEyebrow = parsePartNumber(
    findValueByAliases(containers, ['eyebrow', 'eyeBrow', 'normalEyebrow', 'normalEyeBrow', 'eyebrowId', 'brow'])
  );
  app.normalMouth = parsePartNumber(
    findValueByAliases(containers, ['mouth', 'normalMouth', 'mouthId', 'mouthIndex', 'defaultMouth'])
  );
  app.panicEye = parsePartNumber(
    findValueByAliases(containers, ['panicEye', 'eyePanic', 'panicEyeId', 'eye_panic'])
  );
  app.battleEyebrow = parsePartNumber(
    findValueByAliases(containers, ['battleEyebrow', 'battleEyeBrow', 'eyebrowBattle', 'battleBrow', 'eyebrow_battle'])
  );
  app.battleMouth = parsePartNumber(
    findValueByAliases(containers, ['battleMouth', 'mouthBattle', 'battleMouthId', 'mouth_battle'])
  );
  app.deadEye = parsePartNumber(
    findValueByAliases(containers, ['deadEye', 'eyeDead', 'deadEyeId', 'eye_dead'])
  );
  app.panicEyebrow = parsePartNumber(
    findValueByAliases(containers, ['panicEyebrow', 'panicEyeBrow', 'eyebrowPanic', 'panicBrow', 'eyebrow_panic'])
  );

  return app;
}

function extractRawGiftList(raw: Record<string, unknown>): unknown[] {
  const candidates = [raw.gifts, raw.giftList, raw.egoGifts, raw.giftIds];
  for (const c of candidates) {
    if (!c) continue;
    if (Array.isArray(c)) return c;
    if (typeof c === 'object') {
      const obj = c as Record<string, unknown>;
      const nested =
        obj.giftTypeIdList ?? obj.giftList ?? obj.gifts ?? obj.ids ?? obj.list ?? obj.items;
      if (Array.isArray(nested)) return nested;
    }
  }
  return [];
}

function convertRawAgentToEmployee(
  raw: Record<string, unknown>,
  branchId: string,
  inventoryMap: Map<number, number>
): Employee {
  const emp = createEmptyEmployee(branchId);

  const rawName = String(raw.customName || raw.name || raw.agentName || '名称不明職員').trim();
  const presetMatch = PRESET_EMPLOYEE_NAMES.find(
    (p) => p.ja === rawName || p.en.toLowerCase() === rawName.toLowerCase()
  );

  emp.gameData.name = presetMatch ? presetMatch.ja : rawName;
  emp.gameData.englishName = presetMatch
    ? presetMatch.en
    : /^[A-Za-z0-9\s\-'.]+$/.test(rawName)
      ? rawName
      : '';
  emp.gameData.isPresetName = Boolean(presetMatch);

  // 部門
  const sefiraRaw = raw.currentSefira ?? raw.lastServiceSefira ?? raw.sefira;
  const deptInfo = mapSefiraToDepartment(sefiraRaw);
  emp.gameData.department = deptInfo.department;
  emp.gameData.customDepartment = deptInfo.customDepartment;

  // ステータス → ランク・パニック性質
  const primaryStat =
    raw.primaryStat && typeof raw.primaryStat === 'object'
      ? (raw.primaryStat as Record<string, unknown>)
      : undefined;

  const hp = getNumericStat(primaryStat ?? raw, ['hp', 'maxHP', 'fortitude']);
  const mental = getNumericStat(primaryStat ?? raw, ['mental', 'maxMental', 'prudence']);
  const work = getNumericStat(primaryStat ?? raw, ['work', 'workProb', 'temperance']);
  const battle = getNumericStat(primaryStat ?? raw, ['battle', 'attackSpeed', 'justice']);

  if (hp > 0 || mental > 0 || work > 0 || battle > 0) {
    const vF = statValueToVirtue(hp);
    const vP = statValueToVirtue(mental);
    const vT = statValueToVirtue(work);
    const vJ = statValueToVirtue(battle);
    emp.gameData.virtues = {
      fortitude: vF.label,
      prudence: vP.label,
      temperance: vT.label,
      justice: vJ.label,
    };
    emp.gameData.rank = virtueSumToRank(vF.levelNum + vP.levelNum + vT.levelNum + vJ.levelNum);
    emp.gameData.panicType = inferPanicType(hp, mental, work, battle);
    emp.gameData.panicTypeAuto = false;
  } else if (typeof raw.level === 'number' && raw.level >= 1 && raw.level <= 5) {
    emp.gameData.rank = Math.round(raw.level) as EmployeeRank;
  }

  // E.G.O. 武器・防具・ギフト（metaId直接 / inventoryインスタンスID両対応）
  const weapon = resolveEquipment(
    raw.weaponId ?? raw.weaponMetaId ?? raw.weaponName ?? raw.weapon,
    'weapon',
    inventoryMap
  );
  if (weapon) emp.gameData.egoWeapons = [weapon];

  const suit = resolveEquipment(
    raw.armorId ?? raw.armorMetaId ?? raw.suitId ?? raw.armorName ?? raw.armor,
    'suit',
    inventoryMap
  );
  if (suit) emp.gameData.egoSuits = [suit];

  const rawGifts = extractRawGiftList(raw);
  if (rawGifts.length > 0) {
    const resolvedGifts: MasterOrCustomItem[] = [];
    for (const g of rawGifts) {
      const item = resolveEquipment(g, 'gift', inventoryMap);
      if (item && !resolvedGifts.some((x) => x.name === item.name)) {
        resolvedGifts.push(item);
      }
    }
    emp.gameData.egoGifts = resolvedGifts;
  }

  // 役職・肩書
  const titleParts = [raw.prefix, raw.suffix]
    .filter((x) => typeof x === 'string' && x.trim())
    .map((x) => String(x).trim());
  if (titleParts.length > 0) {
    emp.profileData.title = titleParts.join(' ');
  }

  // 見た目パーツ情報
  emp.gameData.appearance = extractAppearance(raw);

  // 取り込み元タグ
  emp.profileData.tags = ['セーブ取込'];

  return emp;
}

/**
 * 単一の LC セーブファイル（.dat または .xml）を読み込み、種別（saveData / saveGlobal）を自動判定する
 */
export async function inspectLobotomySaveFile(file: File): Promise<ParsedLcRawFile> {
  const lowerName = file.name.toLowerCase();
  const isXml = lowerName.endsWith('.xml') || file.type.includes('xml');

  let root: unknown;
  let format: 'dat-nrbf' | 'save-as-xml';

  if (isXml) {
    format = 'save-as-xml';
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error(
        `XMLファイル（${file.name}）の構文解析に失敗しました。ファイルが破損していないかご確認ください。`
      );
    }
    root = parseXmlElement(doc.documentElement);
  } else {
    format = 'dat-nrbf';
    const buf = await file.arrayBuffer();
    if (!isNrbfBinary(buf)) {
      throw new Error(
        `「${file.name}」は Lobotomy Corporation のバイナリセーブデータ（MS-NRBF形式）として認識できませんでした。saveData*.dat / saveGlobal*.dat または Save as XML MOD の .xml ファイルを選択してください。`
      );
    }
    const parsed = parseNrbf(buf);
    root = parsed.root;
  }

  const { agents, day } = extractAgentRecords(root);
  const invMap = buildInventoryInstanceMap([root]);
  const hasAgents = agents.length > 0;
  const hasInventory = invMap.size > 0;

  let kind: ParsedLcRawFile['kind'] = 'unknown';
  if (hasAgents && hasInventory) kind = 'both';
  else if (hasAgents) kind = 'saveData';
  else if (hasInventory) kind = 'saveGlobal';

  return {
    file,
    kind,
    format,
    root,
    agentCount: agents.length,
    equipCount: invMap.size,
    detectedDay: day,
  };
}

/**
 * 解析済みの saveData（必須）と saveGlobal（任意・E.G.O.個体ID解決用）を統合して
 * ExportBundle を生成する
 */
export function buildLobotomySaveBundle(
  saveDataFile: ParsedLcRawFile,
  saveGlobalFile?: ParsedLcRawFile | null,
  branchNameOverride?: string
): LcSaveParseResult {
  const warnings: string[] = [];
  const roots = [saveGlobalFile?.root, saveDataFile.root].filter(Boolean);
  const inventoryMap = buildInventoryInstanceMap(roots);
  const { agents, day } = extractAgentRecords(saveDataFile.root);

  if (agents.length === 0) {
    throw new Error(
      'セーブデータ内に職員情報（agentList）が見つかりませんでした。キャンペーン進行ファイル（saveData*.dat / saveData*.xml）を選択してください。'
    );
  }

  const now = new Date().toISOString();
  const branchId = createId();
  const validDayLabel =
    day !== null && day >= 0 && day <= 50 ? ` (Day ${day + 1})` : '';
  const branchName =
    branchNameOverride?.trim() || `LCセーブ取込支部${validDayLabel}`;

  const sourceFilesLabel = saveGlobalFile
    ? `${saveDataFile.file.name} + ${saveGlobalFile.file.name}`
    : saveDataFile.file.name;

  const branch: Branch = {
    id: branchId,
    name: branchName,
    manager: 'X',
    ownership: 'own',
    themeColor: '#f59e0b',
    note: `Lobotomy Corporation セーブファイル（${sourceFilesLabel}）から自動抽出しました。`,
    createdAt: now,
    updatedAt: now,
  };

  const employees = agents.map((raw) => convertRawAgentToEmployee(raw, branchId, inventoryMap));

  const unresolvedInstanceCount = employees.filter(
    (e) =>
      e.gameData.egoWeapons.some((w) => w.name.startsWith('装備個体ID:')) ||
      e.gameData.egoSuits.some((s) => s.name.startsWith('装備個体ID:'))
  ).length;

  const unmappedMetaCount = employees.filter(
    (e) =>
      e.gameData.egoWeapons.some((w) => w.name.startsWith('E.G.O. ID:')) ||
      e.gameData.egoSuits.some((s) => s.name.startsWith('E.G.O. ID:')) ||
      e.gameData.egoGifts.some((g) => g.name.startsWith('E.G.O. ID:'))
  ).length;

  const needsGlobalSave = unresolvedInstanceCount > 0 && inventoryMap.size === 0;

  if (needsGlobalSave) {
    warnings.push(
      `装備のE.G.O.名（${unresolvedInstanceCount}名分）が個体IDのままです。同じフォルダの「saveGlobal*.dat」も一緒に読み込むと正式なE.G.O.名に自動変換されます。`
    );
  } else if (unresolvedInstanceCount > 0) {
    warnings.push(
      `一部の装備（${unresolvedInstanceCount}名分）は読み込んだ saveGlobal*.dat 内に該当する個体IDが見つかりませんでした。最新の saveGlobal*.dat かご確認ください。`
    );
  }

  if (unmappedMetaCount > 0) {
    warnings.push(
      `一部の装備・ギフト（${unmappedMetaCount}名分）はMOD追加装備または未登録IDのため仮登録されました。取り込み後に職員編集画面から変更できます。`
    );
  }

  const bundle: ExportBundle = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now,
    app: 'lc-employees-memo',
    branches: [branch],
    employees,
  };

  return {
    bundle,
    sourceFormat: saveDataFile.format,
    detectedDay: day,
    extractedCount: employees.length,
    usedGlobalInventory: inventoryMap.size > 0,
    inventoryEquipCount: inventoryMap.size,
    needsGlobalSave,
    warnings,
  };
}

/**
 * 複数の LC セーブファイル（saveData*.dat + saveGlobal*.dat 等）をまとめて解析する
 */
export async function parseLobotomySaveFiles(
  files: File[],
  branchNameOverride?: string
): Promise<LcSaveParseResult> {
  if (files.length === 0) {
    throw new Error('セーブファイルが選択されていません。');
  }
  const inspected = await Promise.all(files.map((f) => inspectLobotomySaveFile(f)));
  const saveDataFile = inspected.find((x) => x.kind === 'saveData' || x.kind === 'both');
  const saveGlobalFile = inspected.find((x) => x.kind === 'saveGlobal');

  if (!saveDataFile) {
    if (saveGlobalFile) {
      throw new Error(
        `「${saveGlobalFile.file.name}」はグローバル装備データ（${saveGlobalFile.equipCount}件）です。職員情報を含む「saveData*.dat」も一緒に選択してください。`
      );
    }
    throw new Error(
      'セーブデータ内に職員情報（agentList）が見つかりませんでした。saveData*.dat（および装備名解決用の saveGlobal*.dat）を選択してください。'
    );
  }

  return buildLobotomySaveBundle(saveDataFile, saveGlobalFile ?? null, branchNameOverride);
}

/**
 * 単一ファイル互換ラッパー
 */
export async function parseLobotomySaveFile(
  file: File,
  branchNameOverride?: string
): Promise<LcSaveParseResult> {
  return parseLobotomySaveFiles([file], branchNameOverride);
}
