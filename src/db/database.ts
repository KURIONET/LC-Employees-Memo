import Dexie, { type EntityTable } from 'dexie';
import {
  SCHEMA_VERSION,
  type AppSettings,
  type Branch,
  type Employee,
  type EmployeeAppearance,
  type ExportBundle,
} from '../types/models';
import { DEFAULT_CUSTOM_FIELD_PRESETS } from '../data/lcMaster';

class EmployeesMemoDB extends Dexie {
  branches!: EntityTable<Branch, 'id'>;
  employees!: EntityTable<Employee, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;

  constructor() {
    super('LCEmployeesMemoDB');
    this.version(1).stores({
      branches: 'id, name, ownership, updatedAt',
      employees: 'id, branchId, updatedAt, createdAt',
      settings: 'id',
    });
  }
}

export const db = new EmployeesMemoDB();

export function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getOrInitSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('default');
  if (existing) return existing;
  const initial: AppSettings = {
    id: 'default',
    customPresetLabels: DEFAULT_CUSTOM_FIELD_PRESETS.map((p) => p.label),
    defaultViewMode: 'grid',
  };
  await db.settings.put(initial);
  return initial;
}

export function createEmptyAppearance(): EmployeeAppearance {
  return {
    frontHair: null,
    rearHair: null,
    hairColor: '',
    normalEye: null,
    normalEyebrow: null,
    normalMouth: null,
    panicEye: null,
    battleEyebrow: null,
    battleMouth: null,
    deadEye: null,
    panicEyebrow: null,
  };
}

export function createEmptyEmployee(branchId: string): Employee {
  const now = new Date().toISOString();
  return {
    id: createId(),
    branchId,
    gameData: {
      name: '',
      englishName: '',
      isPresetName: false,
      department: 'control',
      customDepartment: '',
      playthrough: null,
      playthroughLabel: '',
      rank: 1,
      virtues: {
        fortitude: '',
        prudence: '',
        temperance: '',
        justice: '',
      },
      panicType: 'unset',
      panicTypeAuto: true,
      customPanicType: '',
      egoWeapons: [],
      egoSuits: [],
      egoGifts: [],
      assignedAbnormalities: [],
      appearance: createEmptyAppearance(),
    },
    profileData: {
      avatarDataUrl: '',
      gender: 'unknown',
      customGender: '',
      ageValue: null,
      ageDisplay: '',
      heightValue: null,
      heightDisplay: '',
      personality: '',
      birthday: null,
      role: '',
      title: '',
      tags: [],
      customFields: [],
      relationships: [],
      memo: '',
    },
    createdAt: now,
    updatedAt: now,
  };
}

export async function exportDatabaseBundle(branchIds?: string[]): Promise<ExportBundle> {
  const allBranches = await db.branches.toArray();
  const allEmployees = await db.employees.toArray();
  const branchSet = branchIds ? new Set(branchIds) : null;

  const branches = branchSet ? allBranches.filter((b) => branchSet.has(b.id)) : allBranches;
  const employees = branchSet ? allEmployees.filter((e) => branchSet.has(e.branchId)) : allEmployees;

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'lc-employees-memo',
    branches,
    employees,
  };
}

export function migrateImportBundle(raw: unknown): ExportBundle {
  if (!raw || typeof raw !== 'object') {
    throw new Error('JSONデータの形式が正しくありません。');
  }
  const obj = raw as Partial<ExportBundle>;
  if (!Array.isArray(obj.branches) || !Array.isArray(obj.employees)) {
    throw new Error('支部データ(branches)または職員データ(employees)が見つかりません。');
  }

  const now = new Date().toISOString();
  const branches: Branch[] = obj.branches.map((b) => ({
    id: typeof b.id === 'string' && b.id ? b.id : createId(),
    name: typeof b.name === 'string' ? b.name : '名称未設定支部',
    manager: typeof b.manager === 'string' ? b.manager : '',
    ownership: b.ownership === 'other' ? 'other' : 'own',
    themeColor: typeof b.themeColor === 'string' ? b.themeColor : '#f59e0b',
    note: typeof b.note === 'string' ? b.note : '',
    createdAt: typeof b.createdAt === 'string' ? b.createdAt : now,
    updatedAt: typeof b.updatedAt === 'string' ? b.updatedAt : now,
  }));

  const employees: Employee[] = obj.employees.map((e) => {
    const base = createEmptyEmployee(typeof e.branchId === 'string' ? e.branchId : branches[0]?.id ?? '');
    return {
      ...base,
      id: typeof e.id === 'string' && e.id ? e.id : createId(),
      branchId: typeof e.branchId === 'string' ? e.branchId : base.branchId,
      gameData: {
        ...base.gameData,
        ...(e.gameData ?? {}),
        playthrough:
          typeof e.gameData?.playthrough === 'number' && Number.isFinite(e.gameData.playthrough)
            ? e.gameData.playthrough
            : null,
        playthroughLabel:
          typeof e.gameData?.playthroughLabel === 'string' ? e.gameData.playthroughLabel : '',
        panicTypeAuto:
          typeof e.gameData?.panicTypeAuto === 'boolean'
            ? e.gameData.panicTypeAuto
            : (e.gameData?.panicType ?? 'unset') === 'unset',
        virtues: {
          ...base.gameData.virtues,
          ...(e.gameData?.virtues ?? {}),
        },
        egoWeapons: Array.isArray(e.gameData?.egoWeapons) ? e.gameData.egoWeapons : [],
        egoSuits: Array.isArray(e.gameData?.egoSuits) ? e.gameData.egoSuits : [],
        egoGifts: Array.isArray(e.gameData?.egoGifts) ? e.gameData.egoGifts : [],
        assignedAbnormalities: Array.isArray(e.gameData?.assignedAbnormalities)
          ? e.gameData.assignedAbnormalities
          : [],
        appearance: {
          ...createEmptyAppearance(),
          ...(e.gameData?.appearance ?? {}),
        },
      },
      profileData: {
        ...base.profileData,
        ...(e.profileData ?? {}),
        tags: Array.isArray(e.profileData?.tags) ? e.profileData.tags.slice(0, 10) : [],
        customFields: Array.isArray(e.profileData?.customFields) ? e.profileData.customFields : [],
        relationships: Array.isArray(e.profileData?.relationships) ? e.profileData.relationships : [],
      },
      createdAt: typeof e.createdAt === 'string' ? e.createdAt : now,
      updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : now,
    };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : now,
    app: 'lc-employees-memo',
    branches,
    employees,
  };
}

export async function importDatabaseBundle(
  bundle: ExportBundle,
  mode: 'merge' | 'replace'
): Promise<{ branchesCount: number; employeesCount: number }> {
  await db.transaction('rw', db.branches, db.employees, async () => {
    if (mode === 'replace') {
      await db.branches.clear();
      await db.employees.clear();
    }
    await db.branches.bulkPut(bundle.branches);
    await db.employees.bulkPut(bundle.employees);
  });
  return {
    branchesCount: bundle.branches.length,
    employeesCount: bundle.employees.length,
  };
}

export async function seedSampleData(): Promise<void> {
  const now = new Date().toISOString();
  const branchOwnId = createId();
  const branchOtherId = createId();
  const bongId = createId();
  const dakotaId = createId();
  const yumiId = createId();

  const sampleBranches: Branch[] = [
    {
      id: branchOwnId,
      name: '第X-04支部',
      manager: 'X',
      ownership: 'own',
      themeColor: '#f59e0b',
      note: '生存率重視の穏健派支部。休憩室のコーヒーマシンが異様に高性能。',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: branchOtherId,
      name: '白夜の観測支部（相互管理人）',
      manager: '管理人Y',
      ownership: 'other',
      themeColor: '#60a5fa',
      note: '交流している相互管理人さんの支部メモ。高ランク職員が多く鎮圧に特化している。',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const sampleEmployees: Employee[] = [
    {
      id: bongId,
      branchId: branchOwnId,
      gameData: {
        name: 'ボンボン',
        englishName: 'BongBong',
        isPresetName: true,
        department: 'control',
        customDepartment: '',
        playthrough: 1,
        playthroughLabel: '',
        rank: 5,
        virtues: { fortitude: 'EX', prudence: 'V', temperance: 'EX', justice: 'EX' },
        panicType: 'murder',
        panicTypeAuto: true,
        customPanicType: '',
        egoWeapons: [{ id: 'apocalypse-bird', name: '黄昏', isCustom: false, riskLevel: 'ALEPH' }],
        egoSuits: [{ id: 'apocalypse-bird', name: '黄昏', isCustom: false, riskLevel: 'ALEPH' }],
        egoGifts: [
          { id: 'apocalypse-bird', name: '闇の黄昏を過しもの', isCustom: false, riskLevel: 'ALEPH' },
          { id: 'one-sin', name: '懺悔', isCustom: false, riskLevel: 'ZAYIN' },
        ],
        assignedAbnormalities: [
          { id: 'nothing-there', name: '「何もない」', isCustom: false, riskLevel: 'ALEPH' },
          { id: 'one-sin', name: 'たった一つの罪と何百もの善', isCustom: false, riskLevel: 'ZAYIN' },
        ],
        appearance: {
          ...createEmptyAppearance(),
          frontHair: 12,
          rearHair: 4,
          hairColor: '#3b82f6',
          normalEye: 5,
          normalEyebrow: 2,
          normalMouth: 1,
          panicEye: 3,
          battleEyebrow: 4,
          battleMouth: 2,
          deadEye: 1,
          panicEyebrow: 3,
        },
      },
      profileData: {
        avatarDataUrl: '',
        gender: 'other',
        customGender: '不詳',
        ageValue: 24,
        ageDisplay: '24歳（自称）',
        heightValue: 162,
        heightDisplay: '162 cm',
        personality: 'いつも笑顔で何を考えているか読めないが、鎮圧の腕は支部最強。',
        birthday: { month: 4, day: 1 },
        role: 'コントロールチーム隊長',
        title: '支部の守護神',
        tags: ['古参', '最強格', '青髪', '1日目組'],
        customFields: [
          { id: createId(), presetKey: 'first_person', label: '一人称', value: 'ボンボン' },
          { id: createId(), presetKey: 'likes', label: '好きなもの', value: '甘いキャンディ、平和な業務' },
          { id: createId(), presetKey: 'speech_style', label: '口調・セリフ例', value: '「ぼんっ！（了解の意）」' },
        ],
        relationships: [
          {
            id: createId(),
            targetEmployeeId: dakotaId,
            label: '相棒',
            note: '休憩室でいつもコーヒーとキャンディを分け合う仲。',
          },
          {
            id: createId(),
            targetEmployeeId: yumiId,
            label: '他支部交流',
            note: '合同演習で意気投合した他支部のエース。',
          },
        ],
        memo: '1日目に雇用されて以来一度も欠けることなく支部を支え続ける伝説的職員。',
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: dakotaId,
      branchId: branchOwnId,
      gameData: {
        name: 'ダコタ',
        englishName: 'Dakota',
        isPresetName: true,
        department: 'information',
        customDepartment: '',
        playthrough: 1,
        playthroughLabel: '',
        rank: 4,
        virtues: { fortitude: 'III', prudence: 'V', temperance: 'IV', justice: 'IV' },
        panicType: 'suicide',
        panicTypeAuto: true,
        customPanicType: '',
        egoWeapons: [{ id: 'funeral-butterflies', name: '崇高な誓い', isCustom: false, riskLevel: 'WAW' }],
        egoSuits: [{ id: 'funeral-butterflies', name: '崇高な誓い', isCustom: false, riskLevel: 'HE' }],
        egoGifts: [{ id: 'funeral-butterflies', name: '崇高な誓い', isCustom: false, riskLevel: 'HE' }],
        assignedAbnormalities: [
          { id: 'funeral-butterflies', name: '死んだ蝶の葬儀', isCustom: false, riskLevel: 'HE' },
          { id: 'der-freischutz', name: '魔弾の射手', isCustom: false, riskLevel: 'HE' },
        ],
        appearance: createEmptyAppearance(),
      },
      profileData: {
        avatarDataUrl: '',
        gender: 'male',
        customGender: '',
        ageValue: 28,
        ageDisplay: '28歳',
        heightValue: 179,
        heightDisplay: '179 cm',
        personality: '冷静沈着で几帳面。新人のフォローが丁寧だが、本人は重度のカフェイン中毒。',
        birthday: { month: 11, day: 14 },
        role: '情報チーム副長',
        title: '静謐な記録者',
        tags: ['苦労人', '眼鏡', 'コーヒー党', '白黒EGO'],
        customFields: [
          { id: createId(), presetKey: 'first_person', label: '一人称', value: '私' },
          { id: createId(), presetKey: 'dislikes', label: '苦手なもの', value: '予定外の残業、鳴り止まない警報' },
          { id: createId(), presetKey: 'relationships', label: '関係性・仲の良い職員', value: 'ボンボンとはよく休憩室で顔を合わせる' },
        ],
        relationships: [
          {
            id: createId(),
            targetEmployeeId: bongId,
            label: '同期',
            note: '無茶をするボンボンのサポート役。書類仕事の合間に様子を見に行く。',
          },
          {
            id: createId(),
            targetEmployeeId: 'npc:yesod',
            label: '上司（尊敬）',
            note: '厳格な業務指示に全幅の信頼を置いている。',
            reverseLabel: '信頼する部下',
            reverseNote: '規律を守り正確に報告を上げる優秀な職員として評価。',
          },
        ],
        memo: '情報チームの書類仕事をほぼ一人で捌いている。崇高な誓いの銃声が落ち着くらしい。',
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: yumiId,
      branchId: branchOtherId,
      gameData: {
        name: 'ユミ',
        englishName: 'Yumi',
        isPresetName: true,
        department: 'disciplinary',
        customDepartment: '',
        playthrough: 2,
        playthroughLabel: '',
        rank: 5,
        virtues: { fortitude: 'V', prudence: 'IV', temperance: 'V', justice: 'V' },
        panicType: 'escape',
        panicTypeAuto: false,
        customPanicType: '',
        egoWeapons: [{ id: 'nothing-there', name: 'ミミック', isCustom: false, riskLevel: 'ALEPH' }],
        egoSuits: [{ id: 'knight-of-despair', name: '鋭利な涙の剣', isCustom: false, riskLevel: 'WAW' }],
        egoGifts: [{ id: 'knight-of-despair', name: '鋭利な涙の剣', isCustom: false, riskLevel: 'WAW' }],
        assignedAbnormalities: [
          { id: 'knight-of-despair', name: '絶望の騎士', isCustom: false, riskLevel: 'WAW' },
        ],
        appearance: createEmptyAppearance(),
      },
      profileData: {
        avatarDataUrl: '',
        gender: 'female',
        customGender: '',
        ageValue: 22,
        ageDisplay: '22歳',
        heightValue: 158,
        heightDisplay: '158 cm',
        personality: '普段はおっとりしているが、鎮圧命令が出ると誰より早く前線に突っ込む。',
        birthday: { month: 7, day: 20 },
        role: '懲戒チーム主戦力',
        title: '蒼の騎士',
        tags: ['他支部', '前衛', 'ギャップ'],
        customFields: [
          { id: createId(), presetKey: 'hobby', label: '趣味・特技', value: 'お菓子作り' },
        ],
        relationships: [],
        memo: '管理人Yさん宅の看板職員さん。絶望の騎士の加護を常に受けている設定。',
      },
      createdAt: now,
      updatedAt: now,
    },
  ];

  await db.transaction('rw', db.branches, db.employees, async () => {
    await db.branches.bulkPut(sampleBranches);
    await db.employees.bulkPut(sampleEmployees);
  });
}
