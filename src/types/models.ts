export const SCHEMA_VERSION = 4;

export type DepartmentId =
  | 'control'
  | 'information'
  | 'training'
  | 'safety'
  | 'central'
  | 'disciplinary'
  | 'welfare'
  | 'extraction'
  | 'record'
  | 'architecture'
  | 'unassigned'
  | 'other';

export type PanicType = 'murder' | 'suicide' | 'wander' | 'escape' | 'other' | 'unset';

export type GenderType = 'male' | 'female' | 'other' | 'unknown';

export type RiskLevel = 'ZAYIN' | 'TETH' | 'HE' | 'WAW' | 'ALEPH';

export type EmployeeRank = 1 | 2 | 3 | 4 | 5;

export type VirtueLevel = '' | 'I' | 'II' | 'III' | 'IV' | 'V' | 'EX';

export type BranchOwnership = 'own' | 'other';

export interface MasterOrCustomItem {
  id?: string;
  name: string;
  isCustom: boolean;
  riskLevel?: RiskLevel;
}

export interface CustomField {
  id: string;
  presetKey?: string;
  label: string;
  value: string;
}

export interface EmployeeRelationship {
  id: string;
  targetEmployeeId: string; // 職員UUID または 'npc:malkuth' 等のLC公式キャラID
  label: string;
  note: string;
  /** LC公式キャラなど逆側の職員レコードが存在しない相手向けの任意逆方向関係（相手→自分） */
  reverseLabel?: string;
  reverseNote?: string;
}

export interface Birthday {
  month: number; // 1-12
  day: number;   // 1-31
}

export interface Branch {
  id: string;
  name: string;
  manager: string;
  ownership: BranchOwnership;
  themeColor: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeAppearance {
  frontHair: number | null;
  rearHair: number | null;
  hairColor: string; // HEX (#RRGGBB) または空文字
  normalEye: number | null;
  normalEyebrow: number | null;
  normalMouth: number | null;
  panicEye: number | null;
  battleEyebrow: number | null;
  battleMouth: number | null;
  deadEye: number | null;
  panicEyebrow: number | null;
}

export interface EmployeeGameData {
  name: string;
  englishName: string;
  isPresetName: boolean;
  department: DepartmentId;
  customDepartment: string;
  playthrough: number | null;
  playthroughLabel: string;
  rank: EmployeeRank;
  virtues: {
    fortitude: VirtueLevel;
    prudence: VirtueLevel;
    temperance: VirtueLevel;
    justice: VirtueLevel;
  };
  panicType: PanicType;
  panicTypeAuto: boolean;
  customPanicType: string;
  egoWeapons: MasterOrCustomItem[];
  egoSuits: MasterOrCustomItem[];
  egoGifts: MasterOrCustomItem[];
  assignedAbnormalities: MasterOrCustomItem[];
  appearance: EmployeeAppearance;
}

export interface EmployeeProfileData {
  avatarDataUrl: string;
  gender: GenderType;
  customGender: string;
  ageValue: number | null;
  ageDisplay: string;
  heightValue: number | null;
  heightDisplay: string;
  personality: string;
  birthday: Birthday | null;
  role: string;
  title: string;
  tags: string[]; // 最大10個
  customFields: CustomField[];
  relationships: EmployeeRelationship[];
  memo: string;
}

export interface Employee {
  id: string;
  branchId: string;
  gameData: EmployeeGameData;
  profileData: EmployeeProfileData;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  id: 'default';
  customPresetLabels: string[];
  defaultViewMode: 'grid' | 'list';
}

export interface ExportBundle {
  schemaVersion: number;
  exportedAt: string;
  app: 'lc-employees-memo';
  branches: Branch[];
  employees: Employee[];
}

export type PageId = 'home' | 'branches' | 'employees' | 'relations' | 'io' | 'settings';

export type SortKey =
  | 'updatedAt'
  | 'createdAt'
  | 'name'
  | 'department'
  | 'playthrough'
  | 'rank'
  | 'age'
  | 'height'
  | 'birthday';

export type SortOrder = 'asc' | 'desc';

export interface EmployeeFilterState {
  query: string;
  branchIds: string[];
  ownership: 'all' | BranchOwnership;
  departments: DepartmentId[];
  playthroughs: string[];
  ranks: EmployeeRank[];
  panicTypes: PanicType[];
  genders: GenderType[];
  tags: string[];
  tagMatchMode: 'and' | 'or';
  egoOrAbnormalityQuery: string;
  sortKey: SortKey;
  sortOrder: SortOrder;
}
