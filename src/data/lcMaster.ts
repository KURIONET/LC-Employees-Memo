import type { DepartmentId, EmployeeRank, GenderType, PanicType, RiskLevel } from '../types/models';

export interface DepartmentMeta {
  id: DepartmentId;
  name: string;
  shortName: string;
  englishName: string;
  layer: '上層' | '中層' | '下層' | 'その他';
  order: number;
  color: string;
  bgTint: string;
}

export const DEPARTMENTS: DepartmentMeta[] = [
  { id: 'control', name: 'コントロールチーム', shortName: 'コントロール', englishName: 'Control Team', layer: '上層', order: 1, color: '#9c7853', bgTint: 'rgba(156, 120, 83, 0.16)' },
  { id: 'information', name: '情報チーム', shortName: '情報', englishName: 'Information Team', layer: '上層', order: 2, color: '#8b5cf6', bgTint: 'rgba(139, 92, 246, 0.16)' },
  { id: 'training', name: '教育チーム', shortName: '教育', englishName: 'Training Team', layer: '上層', order: 3, color: '#f97316', bgTint: 'rgba(249, 115, 22, 0.16)' },
  { id: 'safety', name: '安全チーム', shortName: '安全', englishName: 'Safety Team', layer: '上層', order: 4, color: '#22c55e', bgTint: 'rgba(34, 197, 94, 0.16)' },
  { id: 'central', name: '中央本部チーム', shortName: '中央本部', englishName: 'Central Command', layer: '中層', order: 5, color: '#eab308', bgTint: 'rgba(234, 179, 8, 0.16)' },
  { id: 'disciplinary', name: '懲戒チーム', shortName: '懲戒', englishName: 'Disciplinary Team', layer: '中層', order: 6, color: '#ef4444', bgTint: 'rgba(239, 68, 68, 0.16)' },
  { id: 'welfare', name: '福祉チーム', shortName: '福祉', englishName: 'Welfare Team', layer: '中層', order: 7, color: '#3b82f6', bgTint: 'rgba(59, 130, 246, 0.16)' },
  { id: 'extraction', name: '抽出チーム', shortName: '抽出', englishName: 'Extraction Team', layer: '下層', order: 8, color: '#a1a1aa', bgTint: 'rgba(161, 161, 170, 0.16)' },
  { id: 'record', name: '記録チーム', shortName: '記録', englishName: 'Record Team', layer: '下層', order: 9, color: '#64748b', bgTint: 'rgba(100, 116, 139, 0.18)' },
  { id: 'architecture', name: '設計チーム', shortName: '設計', englishName: 'Architecture Team', layer: '下層', order: 10, color: '#e2e8f0', bgTint: 'rgba(226, 232, 240, 0.16)' },
  { id: 'unassigned', name: '所属なし', shortName: '所属なし', englishName: 'Unassigned', layer: 'その他', order: 98, color: '#52525b', bgTint: 'rgba(82, 82, 91, 0.16)' },
  { id: 'other', name: 'その他 / カスタム', shortName: 'その他', englishName: 'Other', layer: 'その他', order: 99, color: '#71717a', bgTint: 'rgba(113, 113, 122, 0.16)' },
];

export const DEPARTMENT_MAP: Record<DepartmentId, DepartmentMeta> = Object.fromEntries(
  DEPARTMENTS.map((d) => [d.id, d])
) as Record<DepartmentId, DepartmentMeta>;

/** 職員の所属部門表示名を取得（所属なし・カスタム空欄は「所属なし」と表記） */
export function getDepartmentDisplayName(
  department: DepartmentId | undefined,
  customDepartment?: string,
  short = false
): string {
  if (!department || department === 'unassigned') return '所属なし';
  if (department === 'other') {
    const trimmed = (customDepartment ?? '').trim();
    return trimmed || '所属なし';
  }
  const meta = DEPARTMENT_MAP[department];
  if (!meta) return '所属なし';
  return short ? meta.shortName : meta.name;
}

export const RANK_LABELS: Record<EmployeeRank, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
};

export const VIRTUE_LEVELS = ['', 'I', 'II', 'III', 'IV', 'V', 'EX'] as const;

const VIRTUE_SCORE: Record<string, number> = {
  '': 0,
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  EX: 6,
};

/**
 * ステータス（勇気・慎重・自制・正義）から Lobotomy Corporation の法則に従って
 * デフォルトのパニック性質を自動算出する
 * - 勇気最高 → 殺人 / 慎重最高 → 自殺 / 自制最高 → 徘徊 / 正義最高 → 逃走
 */
export function inferPanicTypeFromStats(stats: {
  fortitude: string;
  prudence: string;
  temperance: string;
  justice: string;
}): { panicType: PanicType; hasTie: boolean; tiedStatLabels: string[] } {
  const entries: { key: PanicType; label: string; score: number }[] = [
    { key: 'murder', label: '勇気', score: VIRTUE_SCORE[stats.fortitude] ?? 0 },
    { key: 'suicide', label: '慎重', score: VIRTUE_SCORE[stats.prudence] ?? 0 },
    { key: 'wander', label: '自制', score: VIRTUE_SCORE[stats.temperance] ?? 0 },
    { key: 'escape', label: '正義', score: VIRTUE_SCORE[stats.justice] ?? 0 },
  ];

  const maxScore = Math.max(...entries.map((e) => e.score));
  if (maxScore <= 0) {
    return { panicType: 'unset', hasTie: false, tiedStatLabels: [] };
  }

  const top = entries.filter((e) => e.score === maxScore);
  return {
    panicType: top[0].key,
    hasTie: top.length > 1,
    tiedStatLabels: top.map((t) => t.label),
  };
}

/** 周回表示用の文字列フォーマット */
export function formatPlaythrough(playthrough: number | null, playthroughLabel: string): string {
  const trimmed = playthroughLabel.trim();
  if (trimmed) return trimmed;
  if (playthrough !== null && Number.isFinite(playthrough) && playthrough > 0) {
    return `${playthrough}周目`;
  }
  return '';
}

export interface PanicMeta {
  id: PanicType;
  label: string;
  virtue: string;
  description: string;
  color: string;
}

export const PANIC_TYPES: PanicMeta[] = [
  { id: 'murder', label: '殺人', virtue: '勇気', description: '周囲の職員を攻撃しようとする', color: '#ef4444' },
  { id: 'suicide', label: '自殺', virtue: '慎重', description: 'その場で震え自害を図る', color: '#a855f7' },
  { id: 'wander', label: '徘徊', virtue: '自制', description: '施設内を高速で走り回る', color: '#3b82f6' },
  { id: 'escape', label: '逃走', virtue: '正義', description: '収容室の扉を開放しようとする', color: '#f59e0b' },
  { id: 'other', label: 'その他', virtue: '独自', description: '支部・創作独自の設定', color: '#71717a' },
  { id: 'unset', label: '未設定', virtue: '-', description: '未選択', color: '#52525b' },
];

export const PANIC_MAP: Record<PanicType, PanicMeta> = Object.fromEntries(
  PANIC_TYPES.map((p) => [p.id, p])
) as Record<PanicType, PanicMeta>;

export const GENDER_LABELS: Record<GenderType, string> = {
  male: '男性',
  female: '女性',
  other: 'その他',
  unknown: '不明・未設定',
};

export const RISK_LEVEL_META: Record<RiskLevel, { label: RiskLevel; color: string; bg: string; border: string }> = {
  ZAYIN: { label: 'ZAYIN', color: '#4ade80', bg: 'rgba(34, 197, 94, 0.14)', border: 'rgba(74, 222, 128, 0.45)' },
  TETH: { label: 'TETH', color: '#60a5fa', bg: 'rgba(59, 130, 246, 0.14)', border: 'rgba(96, 165, 250, 0.45)' },
  HE: { label: 'HE', color: '#facc15', bg: 'rgba(234, 179, 8, 0.14)', border: 'rgba(250, 204, 21, 0.45)' },
  WAW: { label: 'WAW', color: '#c084fc', bg: 'rgba(168, 85, 247, 0.14)', border: 'rgba(192, 132, 252, 0.45)' },
  ALEPH: { label: 'ALEPH', color: '#f87171', bg: 'rgba(239, 68, 68, 0.16)', border: 'rgba(248, 113, 113, 0.5)' },
};

export interface PresetNameEntry {
  ja: string;
  en: string;
}

/** Lobotomy Corporation の代表的なランダム固定職員名（日本語 ↔ 英語の自動補完用） */
export const PRESET_EMPLOYEE_NAMES: PresetNameEntry[] = [
  { ja: 'ボンボン', en: 'BongBong' },
  { ja: 'ダコタ', en: 'Dakota' },
  { ja: 'ユミ', en: 'Yumi' },
  { ja: 'アレックス', en: 'Alex' },
  { ja: 'アリス', en: 'Alice' },
  { ja: 'アメリア', en: 'Amelia' },
  { ja: 'アンソニー', en: 'Anthony' },
  { ja: 'アーサー', en: 'Arthur' },
  { ja: 'ベンジャミン', en: 'Benjamin' },
  { ja: 'カレン', en: 'Karen' },
  { ja: 'カルロス', en: 'Carlos' },
  { ja: 'キャサリン', en: 'Catherine' },
  { ja: 'シャルロット', en: 'Charlotte' },
  { ja: 'クロエ', en: 'Chloe' },
  { ja: 'クリストファー', en: 'Christopher' },
  { ja: 'クレア', en: 'Claire' },
  { ja: 'ダニエル', en: 'Daniel' },
  { ja: 'デイビッド', en: 'David' },
  { ja: 'デニス', en: 'Dennis' },
  { ja: 'ディラン', en: 'Dylan' },
  { ja: 'エドワード', en: 'Edward' },
  { ja: 'エレナ', en: 'Elena' },
  { ja: 'エリザベス', en: 'Elizabeth' },
  { ja: 'エマ', en: 'Emma' },
  { ja: 'エミリー', en: 'Emily' },
  { ja: 'エリック', en: 'Eric' },
  { ja: 'イーサン', en: 'Ethan' },
  { ja: 'エヴァン', en: 'Evan' },
  { ja: 'フェリックス', en: 'Felix' },
  { ja: 'ガブリエル', en: 'Gabriel' },
  { ja: 'ジョージ', en: 'George' },
  { ja: 'グレース', en: 'Grace' },
  { ja: 'ハンナ', en: 'Hannah' },
  { ja: 'ハル', en: 'Haru' },
  { ja: 'ハリー', en: 'Harry' },
  { ja: 'ヘンリー', en: 'Henry' },
  { ja: 'アイザック', en: 'Isaac' },
  { ja: 'イザベラ', en: 'Isabella' },
  { ja: 'ジャック', en: 'Jack' },
  { ja: 'ジェイコブ', en: 'Jacob' },
  { ja: 'ジェームズ', en: 'James' },
  { ja: 'ジェーン', en: 'Jane' },
  { ja: 'ジェイソン', en: 'Jason' },
  { ja: 'ジェシカ', en: 'Jessica' },
  { ja: 'ジョン', en: 'John' },
  { ja: 'ジョナサン', en: 'Jonathan' },
  { ja: 'ジョセフ', en: 'Joseph' },
  { ja: 'ジョシュア', en: 'Joshua' },
  { ja: 'ジュリア', en: 'Julia' },
  { ja: 'ジュリアン', en: 'Julian' },
  { ja: 'カイ', en: 'Kai' },
  { ja: 'ケイト', en: 'Kate' },
  { ja: 'ケビン', en: 'Kevin' },
  { ja: 'ローラ', en: 'Laura' },
  { ja: 'レオ', en: 'Leo' },
  { ja: 'リアム', en: 'Liam' },
  { ja: 'リリー', en: 'Lily' },
  { ja: 'リサ', en: 'Lisa' },
  { ja: 'ローガン', en: 'Logan' },
  { ja: 'ルーカス', en: 'Lucas' },
  { ja: 'ルーク', en: 'Luke' },
  { ja: 'マリア', en: 'Maria' },
  { ja: 'マーク', en: 'Mark' },
  { ja: 'マーティン', en: 'Martin' },
  { ja: 'マシュー', en: 'Matthew' },
  { ja: 'マックス', en: 'Max' },
  { ja: 'ミア', en: 'Mia' },
  { ja: 'マイケル', en: 'Michael' },
  { ja: 'ミナ', en: 'Mina' },
  { ja: 'ネイサン', en: 'Nathan' },
  { ja: 'ニコラス', en: 'Nicholas' },
  { ja: 'ノア', en: 'Noah' },
  { ja: 'オリバー', en: 'Oliver' },
  { ja: 'オリビア', en: 'Olivia' },
  { ja: 'オスカー', en: 'Oscar' },
  { ja: 'ポール', en: 'Paul' },
  { ja: 'ピーター', en: 'Peter' },
  { ja: 'レイチェル', en: 'Rachel' },
  { ja: 'レベッカ', en: 'Rebecca' },
  { ja: 'レン', en: 'Ren' },
  { ja: 'リチャード', en: 'Richard' },
  { ja: 'ロバート', en: 'Robert' },
  { ja: 'ローズ', en: 'Rose' },
  { ja: 'ライアン', en: 'Ryan' },
  { ja: 'サミュエル', en: 'Samuel' },
  { ja: 'サラ', en: 'Sarah' },
  { ja: 'セバスチャン', en: 'Sebastian' },
  { ja: 'サイモン', en: 'Simon' },
  { ja: 'ソフィア', en: 'Sophia' },
  { ja: 'スティーブン', en: 'Steven' },
  { ja: 'トーマス', en: 'Thomas' },
  { ja: 'ヴィクター', en: 'Victor' },
  { ja: 'ヴィクトリア', en: 'Victoria' },
  { ja: 'ウィリアム', en: 'William' },
  { ja: 'ユリ', en: 'Yuri' },
  { ja: 'ユン', en: 'Yoon' },
  { ja: 'ゾーイ', en: 'Zoe' },
];

export interface MasterCatalogEntry {
  id: string;
  code: string;
  abnormalityName: string;
  egoName?: string;
  egoEnglishName?: string;
  riskLevel: RiskLevel;
  weaponRiskLevel?: RiskLevel;
  suitRiskLevel?: RiskLevel;
  gifts?: string[];
  isTool?: boolean;
}

/**
 * Lobotomy Corporation 公式日本語版 アブノーマリティ ＆ E.G.O. 完全マスタ（全85体＋初期装備）
 * ※Library of Ruina / Limbus Company の訳語とは明確に分離し、LC本編の表記に準拠
 */
export const ABNORMALITY_EGO_CATALOG: MasterCatalogEntry[] = [
  // ================= ZAYIN =================
  {
    id: 'one-sin',
    code: 'O-03-03',
    abnormalityName: 'たった一つの罪と何百もの善',
    egoName: '懺悔',
    egoEnglishName: 'Penitence',
    riskLevel: 'ZAYIN',
    weaponRiskLevel: 'ZAYIN',
    suitRiskLevel: 'ZAYIN',
    gifts: ['懺悔'],
  },
  {
    id: 'plague-doctor',
    code: 'O-01-45',
    abnormalityName: 'ペスト医師',
    egoName: '祝福',
    egoEnglishName: 'Bless',
    riskLevel: 'ZAYIN',
    gifts: ['祝福'],
  },
  {
    id: 'opened-can',
    code: 'F-05-52',
    abnormalityName: '蓋の空いたウェルチアース',
    egoName: 'ソーダ',
    egoEnglishName: 'Soda',
    riskLevel: 'ZAYIN',
    weaponRiskLevel: 'ZAYIN',
    suitRiskLevel: 'ZAYIN',
    gifts: ['ソーダ'],
  },
  {
    id: 'youre-bald',
    code: 'Bald-Is-Awesome!',
    abnormalityName: 'お前、ハゲだよ...',
    egoName: 'タフ',
    egoEnglishName: 'Tough',
    riskLevel: 'ZAYIN',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'ZAYIN',
    gifts: ['タフ'],
  },
  {
    id: 'fairy-festival',
    code: 'F-04-83',
    abnormalityName: '妖精の祭典',
    egoName: 'ウィングビート',
    egoEnglishName: 'Wingbeat',
    riskLevel: 'ZAYIN',
    weaponRiskLevel: 'ZAYIN',
    suitRiskLevel: 'ZAYIN',
    gifts: ['ウィングビート'],
  },
  {
    id: 'army-in-black',
    code: 'D-01-106',
    abnormalityName: '黒の兵隊',
    egoName: 'ピンク',
    egoEnglishName: 'Pink',
    riskLevel: 'ZAYIN',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['ピンク'],
  },
  {
    id: 'dont-touch-me',
    code: 'O-05-47',
    abnormalityName: '触れてはならない',
    riskLevel: 'ZAYIN',
  },

  // ================= TETH =================
  {
    id: 'training-rabbit',
    code: '0-00-00',
    abnormalityName: '教育用 ウサギロボ',
    egoName: '教育用疑似E.G.O',
    egoEnglishName: 'Standard Training E.G.O',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['教育用疑似E.G.O'],
  },
  {
    id: 'scorched-girl',
    code: 'F-01-02',
    abnormalityName: 'マッチガール',
    egoName: '4本目のマッチの火',
    egoEnglishName: '4th Match Flame',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['4本目のマッチの火'],
  },
  {
    id: 'old-lady',
    code: 'O-01-12',
    abnormalityName: 'オールドレディ',
    egoName: '孤独',
    egoEnglishName: 'Solitude',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['孤独'],
  },
  {
    id: 'woman-facing-wall',
    code: 'F-01-18',
    abnormalityName: '壁に向かう女',
    egoName: '悲鳴',
    egoEnglishName: 'Screaming Wedge',
    riskLevel: 'TETH',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'TETH',
    gifts: [],
  },
  {
    id: '1-76mhz',
    code: 'T-06-27',
    abnormalityName: '1.76 MHz',
    egoName: 'ノイズ',
    egoEnglishName: 'Noise',
    riskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['ノイズ'],
  },
  {
    id: 'spider-bud',
    code: 'T-02-43',
    abnormalityName: '母なるクモ',
    egoName: '赤い目',
    egoEnglishName: 'Red Eyes',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['赤い目'],
  },
  {
    id: 'beauty-and-beast',
    code: 'F-02-44',
    abnormalityName: '美女と野獣',
    egoName: '角',
    egoEnglishName: 'Horn',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['角'],
  },
  {
    id: 'bloodbath',
    code: 'T-05-51',
    abnormalityName: '血の風呂',
    egoName: 'リストカッター',
    egoEnglishName: 'Wrist Cutter',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['リストカッター'],
  },
  {
    id: 'forsaken-murderer',
    code: 'T-01-54',
    abnormalityName: '捨てられた殺人者',
    egoName: '後悔',
    egoEnglishName: 'Regret',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['後悔'],
  },
  {
    id: 'punishing-bird',
    code: 'O-02-56',
    abnormalityName: '罰鳥',
    egoName: 'くちばし',
    egoEnglishName: 'Beak',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['くちばし'],
  },
  {
    id: 'fragment-universe',
    code: 'O-03-60',
    abnormalityName: '宇宙の欠片',
    egoName: '彼方の欠片',
    egoEnglishName: 'Fragments from Somewhere',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['彼方の欠片'],
  },
  {
    id: 'crumbling-armor',
    code: 'O-05-61',
    abnormalityName: '壊れゆく甲冑',
    egoName: '決死の一生',
    egoEnglishName: 'Life for a Daredevil',
    riskLevel: 'TETH',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'TETH',
    gifts: ['内なる勇気', '匹夫の勇（青）', '匹夫の勇（橙）', '匹夫の勇（赤）'],
  },
  {
    id: 'meat-lantern',
    code: 'O-04-84',
    abnormalityName: '肉の灯篭',
    egoName: '灯篭',
    egoEnglishName: 'Lantern',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['灯篭'],
  },
  {
    id: 'shy-look-today',
    code: 'O-01-92',
    abnormalityName: '今日は恥ずかしがり屋',
    egoName: '今日の表情',
    egoEnglishName: "Today's Expression",
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['今日の表情'],
  },
  {
    id: 'void-dream',
    code: 'T-02-99',
    abnormalityName: '空虚な夢',
    egoName: '耽美な夢',
    egoEnglishName: 'Engulfing Dream',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['耽美な夢'],
  },
  {
    id: 'grave-cherry',
    code: 'O-04-100',
    abnormalityName: '墓穴の桜',
    egoName: '桜',
    egoEnglishName: 'Cherry Blossoms',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['桜'],
  },
  {
    id: 'ppodae',
    code: 'D-02-107',
    abnormalityName: 'キュートちゃん',
    egoName: 'ｶﾜｲｲ！！',
    egoEnglishName: 'CUTE!!!!!',
    riskLevel: 'TETH',
    weaponRiskLevel: 'TETH',
    suitRiskLevel: 'TETH',
    gifts: ['ｶﾜｲｲ！！'],
  },

  // ================= HE =================
  {
    id: 'happy-teddy',
    code: 'T-04-06',
    abnormalityName: '幸せなテディ',
    egoName: 'クマの手',
    egoEnglishName: 'Bear Paws',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['クマの手'],
  },
  {
    id: 'red-shoes',
    code: 'O-04-08',
    abnormalityName: '赤い靴',
    egoName: '鮮血',
    egoEnglishName: 'Sanguine Desire',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['鮮血'],
  },
  {
    id: 'nameless-fetus',
    code: 'O-01-15',
    abnormalityName: '無名の胎児',
    egoName: '泣き虫',
    egoEnglishName: 'Syrinx',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['泣き虫'],
  },
  {
    id: 'singing-machine',
    code: 'O-05-30',
    abnormalityName: '歌う機械',
    egoName: 'ハーモニー',
    egoEnglishName: 'Harmony',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    gifts: ['ハーモニー'],
  },
  {
    id: 'warm-hearted-woodsman',
    code: 'F-05-32',
    abnormalityName: '暖かい心の木こり',
    egoName: '伐採斧',
    egoEnglishName: 'Logging',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['伐採斧'],
  },
  {
    id: 'snow-queen',
    code: 'F-01-37',
    abnormalityName: '雪の女王',
    egoName: '氷のかけら',
    egoEnglishName: 'Frost Splinter',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['氷のかけら', '冬の残酷さとバラの香りを知るもの'],
  },
  {
    id: 'all-around-helper',
    code: 'T-05-41',
    abnormalityName: 'オールアラウンドヘルパー',
    egoName: 'グラインダー Mk4',
    egoEnglishName: 'Grinder Mk4',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['グラインダー Mk4'],
  },
  {
    id: 'rudolta',
    code: 'F-02-49',
    abnormalityName: 'そりのルドル・タ',
    egoName: 'クリスマス',
    egoEnglishName: 'Christmas',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['クリスマス'],
  },
  {
    id: 'child-of-galaxy',
    code: 'O-01-55',
    abnormalityName: '銀河の子',
    egoName: '銀河',
    egoEnglishName: 'Our Galaxy',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['銀河'],
  },
  {
    id: 'laetitia',
    code: 'O-01-67',
    abnormalityName: 'レティシア',
    egoName: 'レティシア',
    egoEnglishName: 'Laetitia',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['レティシア'],
  },
  {
    id: 'funeral-butterflies',
    code: 'T-01-68',
    abnormalityName: '死んだ蝶の葬儀',
    egoName: '崇高な誓い',
    egoEnglishName: 'Solemn Lament',
    riskLevel: 'HE',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'HE',
    gifts: ['崇高な誓い'],
  },
  {
    id: 'der-freischutz',
    code: 'F-01-69',
    abnormalityName: '魔弾の射手',
    egoName: '魔法の弾丸',
    egoEnglishName: 'Magic Bullet',
    riskLevel: 'HE',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'HE',
    gifts: ['魔法の弾丸'],
  },
  {
    id: 'schadenfreude',
    code: 'O-05-76',
    abnormalityName: 'シャーデンフロイデ',
    egoName: '視線',
    egoEnglishName: 'Gaze',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['視線'],
  },
  {
    id: 'scarecrow',
    code: 'F-01-87',
    abnormalityName: '知恵を欲する案山子',
    egoName: '収穫',
    egoEnglishName: 'Harvest',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['収穫'],
  },
  {
    id: 'porccubus',
    code: 'O-02-98',
    abnormalityName: 'ポーキュバス',
    egoName: '喜び',
    egoEnglishName: 'Pleasure',
    riskLevel: 'HE',
    weaponRiskLevel: 'HE',
    suitRiskLevel: 'HE',
    gifts: ['喜び'],
  },

  // ================= WAW =================
  {
    id: 'queen-of-hatred',
    code: 'O-01-04',
    abnormalityName: '憎しみの女王',
    egoName: '愛と憎しみの名のもとに',
    egoEnglishName: 'In the Name of Love and Hate',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['愛と憎しみの名のもとに'],
  },
  {
    id: 'big-bird',
    code: 'O-02-40',
    abnormalityName: '大鳥',
    egoName: 'ランプ',
    egoEnglishName: 'Lamp',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['ランプ'],
  },
  {
    id: 'snow-white-apple',
    code: 'F-04-42',
    abnormalityName: '白雪姫のりんご',
    egoName: '緑の幹',
    egoEnglishName: 'Green Stem',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['緑の幹'],
  },
  {
    id: 'queen-bee',
    code: 'T-04-50',
    abnormalityName: '女王蜂',
    egoName: 'ホーネット',
    egoEnglishName: 'Hornet',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['ホーネット'],
  },
  {
    id: 'alriune',
    code: 'T-04-53',
    abnormalityName: 'アルリウネ',
    egoName: '残り香',
    egoEnglishName: 'Faint Aroma',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['残り香'],
  },
  {
    id: 'little-red',
    code: 'F-01-57',
    abnormalityName: '赤ずきんの傭兵',
    egoName: '紅の傷跡',
    egoEnglishName: 'Crimson Scar',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['紅の傷跡'],
  },
  {
    id: 'big-bad-wolf',
    code: 'F-02-58',
    abnormalityName: '大きくて悪いオオカミ',
    egoName: '蒼の傷跡',
    egoEnglishName: 'Cobalt Scar',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['蒼の傷跡', '羊の皮'],
  },
  {
    id: 'judgement-bird',
    code: 'O-02-62',
    abnormalityName: '審判鳥',
    egoName: 'ジャスティティア',
    egoEnglishName: 'Justitia',
    riskLevel: 'WAW',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['ジャスティティア'],
  },
  {
    id: 'king-of-greed',
    code: 'O-01-64',
    abnormalityName: '貪欲の王',
    egoName: '黄金狂',
    egoEnglishName: 'Gold Rush',
    riskLevel: 'WAW',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'WAW',
    gifts: ['黄金狂'],
  },
  {
    id: 'little-prince',
    code: 'O-04-66',
    abnormalityName: '小さな王子',
    egoName: '胞子',
    egoEnglishName: 'Spore',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['胞子'],
  },
  {
    id: 'black-swan',
    code: 'F-02-70',
    abnormalityName: '黒鳥の夢',
    egoName: 'ブラック・スワン',
    egoEnglishName: 'Black Swan',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['ブラック・スワン'],
  },
  {
    id: 'dreaming-current',
    code: 'T-02-71',
    abnormalityName: '夢見る流れ',
    egoName: '夢中',
    egoEnglishName: 'Ecstasy',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['夢中'],
  },
  {
    id: 'burrowing-heaven',
    code: 'O-04-72',
    abnormalityName: '地中の天国',
    egoName: '天国',
    egoEnglishName: 'Heaven',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['天国'],
  },
  {
    id: 'knight-of-despair',
    code: 'O-01-73',
    abnormalityName: '絶望の騎士',
    egoName: '鋭利な涙の剣',
    egoEnglishName: 'The Sword Sharpened with Tears',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['鋭利な涙の剣'],
  },
  {
    id: 'naked-nest',
    code: 'O-02-74',
    abnormalityName: '裸の巣',
    egoName: '抜け殻',
    egoEnglishName: 'Exuviae',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['抜け殻'],
  },
  {
    id: 'dimension-variant',
    code: 'O-03-88',
    abnormalityName: '次元屈折変異体',
    egoName: '回折',
    egoEnglishName: 'Diffraction',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    gifts: ['回折'],
  },
  {
    id: 'firebird',
    code: 'O-02-101',
    abnormalityName: '火の鳥',
    egoName: '名誉の羽根',
    egoEnglishName: 'Feather of Honor',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['名誉の羽根'],
  },
  {
    id: 'yin',
    code: 'O-05-102',
    abnormalityName: '陰',
    egoName: '不調和',
    egoEnglishName: 'Discord',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['不調和'],
  },
  {
    id: 'yang',
    code: 'O-07-103',
    abnormalityName: '陽',
    riskLevel: 'WAW',
    isTool: true,
  },
  {
    id: 'la-luna',
    code: 'D-01-105',
    abnormalityName: 'ラ・ルナ',
    egoName: '月光',
    egoEnglishName: 'Moonlight',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['月光'],
  },
  {
    id: 'parasite-tree',
    code: 'D-04-108',
    abnormalityName: '寄生樹',
    egoName: '偽善',
    egoEnglishName: 'Hypocrisy',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['偽善'],
  },
  {
    id: 'heroic-monk',
    code: 'D-01-110',
    abnormalityName: '風雲僧',
    egoName: '阿弥陀',
    egoEnglishName: 'Amrita',
    riskLevel: 'WAW',
    weaponRiskLevel: 'WAW',
    suitRiskLevel: 'WAW',
    gifts: ['阿弥陀'],
  },

  // ================= ALEPH =================
  {
    id: 'nothing-there',
    code: 'O-06-20',
    abnormalityName: '「何もない」',
    egoName: 'ミミック',
    egoEnglishName: 'Mimicry',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['ミミック'],
  },
  {
    id: 'silent-orchestra',
    code: 'T-01-31',
    abnormalityName: '静かなオーケストラ',
    egoName: 'ダ・カーポ',
    egoEnglishName: 'Da Capo',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['ダ・カーポ'],
  },
  {
    id: 'whitenight',
    code: 'T-03-46',
    abnormalityName: '白夜',
    egoName: '失楽園',
    egoEnglishName: 'Paradise Lost',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['失楽園'],
  },
  {
    id: 'apocalypse-bird',
    code: 'O-02-63',
    abnormalityName: '終末鳥',
    egoName: '黄昏',
    egoEnglishName: 'Twilight',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['闇の黄昏を過しもの'],
  },
  {
    id: 'mountain-smiling',
    code: 'T-01-75',
    abnormalityName: '笑う死体の山',
    egoName: '笑顔',
    egoEnglishName: 'The Smile',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['笑顔'],
  },
  {
    id: 'censored',
    code: 'O-03-89',
    abnormalityName: '規制済み',
    egoName: '規制済み',
    egoEnglishName: 'CENSORED',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    gifts: ['規制済み'],
  },
  {
    id: 'blue-star',
    code: 'O-03-93',
    abnormalityName: '蒼星',
    egoName: '星の音',
    egoEnglishName: 'Sound of a Star',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['星の音'],
  },
  {
    id: 'melting-love',
    code: 'D-03-109',
    abnormalityName: '溶ける愛',
    egoName: 'ラブ',
    egoEnglishName: 'Adoration',
    riskLevel: 'ALEPH',
    weaponRiskLevel: 'ALEPH',
    suitRiskLevel: 'ALEPH',
    gifts: ['ラブ'],
  },

  // ================= ツール型アブノーマリティ（担当幻想体用） =================
  { id: 'mirror-of-adjustment', code: 'O-09-81', abnormalityName: '調整の鏡', riskLevel: 'ZAYIN', isTool: true },
  { id: 'we-can-change-anything', code: 'T-09-85', abnormalityName: '何でも変えて差し上げます', riskLevel: 'ZAYIN', isTool: true },
  { id: 'you-must-be-happy', code: 'T-09-94', abnormalityName: 'あなたは幸せでなければならない', riskLevel: 'ZAYIN', isTool: true },
  { id: 'old-faith-and-promise', code: 'T-09-97', abnormalityName: '古い信念と約束', riskLevel: 'ZAYIN', isTool: true },
  { id: 'theresia', code: 'T-09-09', abnormalityName: 'テレジア', riskLevel: 'TETH', isTool: true },
  { id: 'heart-of-aspiration', code: 'T-09-77', abnormalityName: '熱望する心臓', riskLevel: 'TETH', isTool: true },
  { id: 'skin-prophecy', code: 'T-09-90', abnormalityName: '皮膚の予言', riskLevel: 'TETH', isTool: true },
  { id: 'luminous-bracelet', code: 'O-09-95', abnormalityName: '輝く腕輪', riskLevel: 'TETH', isTool: true },
  { id: 'behavior-adjustment', code: 'O-09-96', abnormalityName: '行動矯正', riskLevel: 'TETH', isTool: true },
  { id: 'crazed-researcher-note', code: 'T-09-78', abnormalityName: '狂研究者のノート', riskLevel: 'HE', isTool: true },
  { id: 'giant-tree-sap', code: 'T-09-80', abnormalityName: '巨木の樹液', riskLevel: 'HE', isTool: true },
  { id: 'shelter-march-27', code: 'T-09-82', abnormalityName: '3月27日のシェルター', riskLevel: 'HE', isTool: true },
  { id: 'portrait-another-world', code: 'O-09-91', abnormalityName: '異界の肖像', riskLevel: 'HE', isTool: true },
  { id: 'flesh-idol', code: 'T-09-79', abnormalityName: '肉の偶像', riskLevel: 'WAW', isTool: true },
  { id: 'express-train-hell', code: 'T-09-86', abnormalityName: '地獄への急行列車', riskLevel: 'WAW', isTool: true },
  { id: 'backward-clock', code: 'D-09-104', abnormalityName: '逆行時計', riskLevel: 'WAW', isTool: true },
];

/** エージェント初期装備（E.G.O.未装着時） */
export const DEFAULT_AGENT_EQUIPMENTS = {
  weapon: { id: 'default-riot-stick', name: '警棒', englishName: 'Riot Stick', riskLevel: 'ZAYIN' as RiskLevel },
  suit: { id: 'default-suit', name: 'スーツ', englishName: 'Suit', riskLevel: 'ZAYIN' as RiskLevel },
};

export const DEFAULT_CUSTOM_FIELD_PRESETS: { key: string; label: string; placeholder: string }[] = [
  { key: 'first_person', label: '一人称', placeholder: '例）私、俺、ぼく' },
  { key: 'second_person', label: '二人称・呼び方', placeholder: '例）管理人さん、あなた' },
  { key: 'speech_style', label: '口調・セリフ例', placeholder: '例）「了解しました、管理人。」' },
  { key: 'likes', label: '好きなもの', placeholder: '例）コーヒー、静かな休憩室' },
  { key: 'dislikes', label: '苦手なもの', placeholder: '例）警報音、虫系アブノーマリティ' },
  { key: 'hobby', label: '趣味・特技', placeholder: '例）読書、武器の手入れ' },
  { key: 'appearance', label: '外見の特徴', placeholder: '例）青髪ショート、いつも眠そうな目' },
  { key: 'relationships', label: '関係性・仲の良い職員', placeholder: '例）同期のダコタとよく組む' },
  { key: 'backstory', label: '経歴・入社の経緯', placeholder: '例）裏路地出身で生活費のために入社' },
];

export interface LcOfficialCharacter {
  id: string;
  name: string;
  englishName: string;
  role: string;
  category: 'sephirah' | 'staff';
  department?: DepartmentId;
  color: string;
  bgTint: string;
}

/** Lobotomy Corporation 登場キャラクター（相関図・関係リンク用） */
export const LC_OFFICIAL_CHARACTERS: LcOfficialCharacter[] = [
  {
    id: 'npc:angela',
    name: 'アンジェラ',
    englishName: 'Angela',
    role: 'AI秘書（施設全体管理）',
    category: 'staff',
    color: '#67e8f9',
    bgTint: 'rgba(103, 232, 249, 0.16)',
  },
  {
    id: 'npc:x',
    name: '管理人 X',
    englishName: 'X',
    role: '管理人',
    category: 'staff',
    color: '#f59e0b',
    bgTint: 'rgba(245, 158, 11, 0.16)',
  },
  {
    id: 'npc:malkuth',
    name: 'マルクト',
    englishName: 'Malkuth',
    role: 'コントロールチーム・セフィラ',
    category: 'sephirah',
    department: 'control',
    color: '#9c7853',
    bgTint: 'rgba(156, 120, 83, 0.2)',
  },
  {
    id: 'npc:yesod',
    name: 'イェソド',
    englishName: 'Yesod',
    role: '情報チーム・セフィラ',
    category: 'sephirah',
    department: 'information',
    color: '#8b5cf6',
    bgTint: 'rgba(139, 92, 246, 0.2)',
  },
  {
    id: 'npc:hod',
    name: 'ホド',
    englishName: 'Hod',
    role: '教育チーム・セフィラ',
    category: 'sephirah',
    department: 'training',
    color: '#f97316',
    bgTint: 'rgba(249, 115, 22, 0.2)',
  },
  {
    id: 'npc:netzach',
    name: 'ネツァク',
    englishName: 'Netzach',
    role: '安全チーム・セフィラ',
    category: 'sephirah',
    department: 'safety',
    color: '#22c55e',
    bgTint: 'rgba(34, 197, 94, 0.2)',
  },
  {
    id: 'npc:tiphereth-a',
    name: 'ティファレト(A)',
    englishName: 'Tiphereth A',
    role: '中央本部チーム・セフィラ',
    category: 'sephirah',
    department: 'central',
    color: '#eab308',
    bgTint: 'rgba(234, 179, 8, 0.2)',
  },
  {
    id: 'npc:tiphereth-b',
    name: 'ティファレト(B)',
    englishName: 'Tiphereth B',
    role: '中央本部チーム・セフィラ',
    category: 'sephirah',
    department: 'central',
    color: '#eab308',
    bgTint: 'rgba(234, 179, 8, 0.2)',
  },
  {
    id: 'npc:gebura',
    name: 'ゲブラー',
    englishName: 'Gebura',
    role: '懲戒チーム・セフィラ',
    category: 'sephirah',
    department: 'disciplinary',
    color: '#ef4444',
    bgTint: 'rgba(239, 68, 68, 0.2)',
  },
  {
    id: 'npc:chesed',
    name: 'ケセド',
    englishName: 'Chesed',
    role: '福祉チーム・セフィラ',
    category: 'sephirah',
    department: 'welfare',
    color: '#3b82f6',
    bgTint: 'rgba(59, 130, 246, 0.2)',
  },
  {
    id: 'npc:binah',
    name: 'ビナー',
    englishName: 'Binah',
    role: '抽出チーム・セフィラ',
    category: 'sephirah',
    department: 'extraction',
    color: '#a1a1aa',
    bgTint: 'rgba(161, 161, 170, 0.2)',
  },
  {
    id: 'npc:hokma',
    name: 'ホクマー',
    englishName: 'Hokma',
    role: '記録チーム・セフィラ',
    category: 'sephirah',
    department: 'record',
    color: '#64748b',
    bgTint: 'rgba(100, 116, 139, 0.22)',
  },
  {
    id: 'npc:kether',
    name: 'ケテル',
    englishName: 'Kether',
    role: '設計チーム',
    category: 'sephirah',
    department: 'architecture',
    color: '#e2e8f0',
    bgTint: 'rgba(226, 232, 240, 0.18)',
  },
  {
    id: 'npc:carmen',
    name: 'カルメン',
    englishName: 'Carmen',
    role: '研究所の創設者',
    category: 'staff',
    color: '#fda4af',
    bgTint: 'rgba(253, 164, 175, 0.16)',
  },
  {
    id: 'npc:ayin',
    name: 'A（アイン）',
    englishName: 'Ayin',
    role: 'ロボトミー社創設者',
    category: 'staff',
    color: '#d4d4d8',
    bgTint: 'rgba(212, 212, 216, 0.16)',
  },
  {
    id: 'npc:benjamin',
    name: 'B（ベンジャミン）',
    englishName: 'Benjamin',
    role: '協力者',
    category: 'staff',
    color: '#94a3b8',
    bgTint: 'rgba(148, 163, 184, 0.16)',
  },
];

export const LC_OFFICIAL_CHARACTER_MAP: Record<string, LcOfficialCharacter> = Object.fromEntries(
  LC_OFFICIAL_CHARACTERS.map((c) => [c.id, c])
);

export function isOfficialCharacterId(id: string): boolean {
  return id.startsWith('npc:');
}

export const RELATIONSHIP_PRESET_LABELS = [
  '同期',
  '相棒',
  '先輩',
  '後輩',
  '上司',
  '部下',
  '友人',
  'ライバル',
  '家族',
  '信頼関係',
  '犬猿の仲',
  '他支部交流',
];

export const BRANCH_THEME_COLORS = [
  '#f59e0b', // Amber (LC風)
  '#ef4444', // Red
  '#3b82f6', // Blue
  '#22c55e', // Green
  '#a855f7', // Purple
  '#f97316', // Orange
  '#06b6d4', // Cyan
  '#ec4899', // Pink
  '#94a3b8', // Slate
];
