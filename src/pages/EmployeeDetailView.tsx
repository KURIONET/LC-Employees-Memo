import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Cake,
  Copy,
  Edit3,
  ImagePlus,
  Link2,
  Plus,
  Save,
  Share2,
  Shield,
  Sparkles,
  Sword,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  DEFAULT_CUSTOM_FIELD_PRESETS,
  DEPARTMENT_MAP,
  DEPARTMENTS,
  formatPlaythrough,
  GENDER_LABELS,
  getDepartmentDisplayName,
  inferPanicTypeFromStats,
  isOfficialCharacterId,
  LC_OFFICIAL_CHARACTER_MAP,
  LC_OFFICIAL_CHARACTERS,
  PANIC_MAP,
  PANIC_TYPES,
  PRESET_EMPLOYEE_NAMES,
  RANK_LABELS,
  RELATIONSHIP_PRESET_LABELS,
  VIRTUE_LEVELS,
} from '../data/lcMaster';
import { createEmptyAppearance, createId } from '../db/database';
import type {
  Branch,
  DepartmentId,
  Employee,
  EmployeeAppearance,
  EmployeeRank,
  GenderType,
  PanicType,
  VirtueLevel,
} from '../types/models';
import { compressImageFile } from '../utils/image';
import {
  formatColorAsRgb,
  parseColorToRgb,
  rgbToHexColor,
  toPickerHexColor,
} from '../utils/color';
import { normalizeText } from '../utils/search';
import { MasterMultiSelect } from '../components/MasterMultiSelect';
import { EgoItemPill } from '../components/RiskBadge';
import { ShareEmployeeModal } from '../components/ShareEmployeeModal';

interface EmployeeDetailViewProps {
  employee: Employee;
  isNew: boolean;
  branches: Branch[];
  allEmployees: Employee[];
  allTags: string[];
  presetFieldLabels: string[];
  onSave: (employee: Employee) => Promise<void>;
  onDelete: (employeeId: string) => Promise<void>;
  onDuplicate: (employee: Employee) => Promise<void>;
  onClose: () => void;
  onClickTag: (tag: string) => void;
  onOpenEmployee: (employeeId: string) => void;
  onNotify: (message: string) => void;
}

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function EmployeeDetailView({
  employee,
  isNew,
  branches,
  allEmployees,
  allTags,
  presetFieldLabels,
  onSave,
  onDelete,
  onDuplicate,
  onClose,
  onClickTag,
  onOpenEmployee,
  onNotify,
}: EmployeeDetailViewProps) {
  const [isEditing, setIsEditing] = useState(isNew);
  const [showShareModal, setShowShareModal] = useState(false);
  const [draft, setDraft] = useState<Employee>(() => structuredClone(employee));
  const [editTab, setEditTab] = useState<'game' | 'profile'>('game');
  const [viewSection, setViewSection] = useState<'all' | 'game' | 'profile'>('all');
  const [tagInput, setTagInput] = useState('');
  const [showNameSuggest, setShowNameSuggest] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const current = isEditing ? draft : employee;
  const dept = DEPARTMENT_MAP[current.gameData.department];
  const panic = PANIC_MAP[current.gameData.panicType];
  const branch = branches.find((b) => b.id === current.branchId);
  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const employeeMap = useMemo(() => new Map(allEmployees.map((e) => [e.id, e])), [allEmployees]);
  const otherEmployees = useMemo(
    () => allEmployees.filter((e) => e.id !== current.id),
    [allEmployees, current.id]
  );

  // 相手（他職員 または LC公式キャラ）ごとに「自分→相手」「相手→自分」の相互関係をペアにまとめる
  const pairedRelationships = useMemo(() => {
    interface PairedRel {
      targetId: string;
      targetEmployee: Employee | undefined;
      officialChar: (typeof LC_OFFICIAL_CHARACTERS)[number] | undefined;
      outgoing: { id: string; label: string; note: string }[];
      incoming: { id: string; label: string; note: string }[];
    }
    const map = new Map<string, PairedRel>();

    for (const rel of current.profileData.relationships ?? []) {
      const existing = map.get(rel.targetEmployeeId) ?? {
        targetId: rel.targetEmployeeId,
        targetEmployee: employeeMap.get(rel.targetEmployeeId),
        officialChar: LC_OFFICIAL_CHARACTER_MAP[rel.targetEmployeeId],
        outgoing: [],
        incoming: [],
      };
      existing.outgoing.push({ id: rel.id, label: rel.label, note: rel.note });
      if (rel.reverseLabel?.trim() || rel.reverseNote?.trim()) {
        existing.incoming.push({
          id: `${rel.id}-rev`,
          label: rel.reverseLabel?.trim() || '関係',
          note: rel.reverseNote?.trim() || '',
        });
      }
      map.set(rel.targetEmployeeId, existing);
    }

    for (const other of allEmployees) {
      if (other.id === current.id) continue;
      for (const rel of other.profileData.relationships ?? []) {
        if (rel.targetEmployeeId === current.id) {
          const existing = map.get(other.id) ?? {
            targetId: other.id,
            targetEmployee: other,
            officialChar: undefined,
            outgoing: [],
            incoming: [],
          };
          existing.incoming.push({ id: rel.id, label: rel.label, note: rel.note });
          map.set(other.id, existing);
        }
      }
    }

    // 相互関係（両方あり）を先頭に、次に自分→相手、次に相手→自分
    return [...map.values()].sort((a, b) => {
      const score = (p: PairedRel) =>
        p.outgoing.length > 0 && p.incoming.length > 0 ? 0 : p.outgoing.length > 0 ? 1 : 2;
      return score(a) - score(b);
    });
  }, [allEmployees, current.id, current.profileData.relationships, employeeMap]);

  const [newRelTargetId, setNewRelTargetId] = useState('');
  const [newRelLabel, setNewRelLabel] = useState('');
  const [newRelNote, setNewRelNote] = useState('');
  const [newRelReverseLabel, setNewRelReverseLabel] = useState('');
  const [newRelReverseNote, setNewRelReverseNote] = useState('');

  const nameSuggestions = useMemo(() => {
    const q = normalizeText(draft.gameData.name);
    if (!q) return PRESET_EMPLOYEE_NAMES.slice(0, 12);
    return PRESET_EMPLOYEE_NAMES.filter(
      (n) => normalizeText(n.ja).includes(q) || normalizeText(n.en).includes(q)
    ).slice(0, 12);
  }, [draft.gameData.name]);

  const presetPlaceholderMap = useMemo(
    () => new Map(DEFAULT_CUSTOM_FIELD_PRESETS.map((p) => [p.label, p.placeholder])),
    []
  );

  function updateGameData<K extends keyof Employee['gameData']>(
    key: K,
    value: Employee['gameData'][K]
  ) {
    setDraft((prev) => ({
      ...prev,
      gameData: { ...prev.gameData, [key]: value },
    }));
  }

  function updateAppearance<K extends keyof EmployeeAppearance>(
    key: K,
    value: EmployeeAppearance[K]
  ) {
    setDraft((prev) => ({
      ...prev,
      gameData: {
        ...prev.gameData,
        appearance: {
          ...createEmptyAppearance(),
          ...(prev.gameData.appearance ?? {}),
          [key]: value,
        },
      },
    }));
  }

  function updateProfileData<K extends keyof Employee['profileData']>(
    key: K,
    value: Employee['profileData'][K]
  ) {
    setDraft((prev) => ({
      ...prev,
      profileData: { ...prev.profileData, [key]: value },
    }));
  }

  const panicInference = useMemo(
    () => inferPanicTypeFromStats(draft.gameData.virtues),
    [draft.gameData.virtues]
  );

  function updateStatLevel(key: keyof Employee['gameData']['virtues'], level: VirtueLevel) {
    setDraft((prev) => {
      const nextVirtues = { ...prev.gameData.virtues, [key]: level };
      const nextPanicAuto = prev.gameData.panicTypeAuto ?? true;
      const inferred = inferPanicTypeFromStats(nextVirtues);
      return {
        ...prev,
        gameData: {
          ...prev.gameData,
          virtues: nextVirtues,
          panicType: nextPanicAuto ? inferred.panicType : prev.gameData.panicType,
        },
      };
    });
  }

  function handleSelectPanicTypeManual(panicType: PanicType) {
    setDraft((prev) => ({
      ...prev,
      gameData: {
        ...prev.gameData,
        panicType,
        panicTypeAuto: false,
      },
    }));
  }

  function handleEnableAutoPanicType() {
    setDraft((prev) => {
      const inferred = inferPanicTypeFromStats(prev.gameData.virtues);
      return {
        ...prev,
        gameData: {
          ...prev.gameData,
          panicType: inferred.panicType,
          panicTypeAuto: true,
        },
      };
    });
  }

  function handleNameChange(value: string) {
    const exactMatch = PRESET_EMPLOYEE_NAMES.find(
      (n) => n.ja === value.trim() || n.en.toLowerCase() === value.trim().toLowerCase()
    );
    setDraft((prev) => ({
      ...prev,
      gameData: {
        ...prev.gameData,
        name: value,
        englishName: exactMatch ? exactMatch.en : prev.gameData.englishName,
        isPresetName: Boolean(exactMatch),
      },
    }));
  }

  function selectPresetName(ja: string, en: string) {
    setDraft((prev) => ({
      ...prev,
      gameData: {
        ...prev.gameData,
        name: ja,
        englishName: en,
        isPresetName: true,
      },
    }));
    setShowNameSuggest(false);
  }

  async function handleImageSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 512, 0.86);
      updateProfileData('avatarDataUrl', dataUrl);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '画像の処理に失敗しました。');
    } finally {
      e.target.value = '';
    }
  }

  function addTag(raw: string) {
    const tag = raw.trim().replace(/^#/, '');
    if (!tag) return;
    if (draft.profileData.tags.length >= 10) {
      setError('タグは最大10個まで設定できます。');
      return;
    }
    if (draft.profileData.tags.includes(tag)) {
      setTagInput('');
      return;
    }
    updateProfileData('tags', [...draft.profileData.tags, tag]);
    setTagInput('');
    setError('');
  }

  function addCustomField(label = '', presetKey?: string) {
    updateProfileData('customFields', [
      ...draft.profileData.customFields,
      { id: createId(), presetKey, label, value: '' },
    ]);
  }

  function updateCustomField(id: string, patch: { label?: string; value?: string }) {
    updateProfileData(
      'customFields',
      draft.profileData.customFields.map((cf) => (cf.id === id ? { ...cf, ...patch } : cf))
    );
  }

  function moveCustomField(index: number, delta: -1 | 1) {
    const next = [...draft.profileData.customFields];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    updateProfileData('customFields', next);
  }

  function removeCustomField(id: string) {
    updateProfileData(
      'customFields',
      draft.profileData.customFields.filter((cf) => cf.id !== id)
    );
  }

  function addRelationship() {
    if (!newRelTargetId) return;
    const isNpc = isOfficialCharacterId(newRelTargetId);
    const nextList = [
      ...(draft.profileData.relationships ?? []),
      {
        id: createId(),
        targetEmployeeId: newRelTargetId,
        label: newRelLabel.trim() || '関係',
        note: newRelNote.trim(),
        ...(isNpc && (newRelReverseLabel.trim() || newRelReverseNote.trim())
          ? {
              reverseLabel: newRelReverseLabel.trim() || '関係',
              reverseNote: newRelReverseNote.trim(),
            }
          : {}),
      },
    ];
    updateProfileData('relationships', nextList);
    setNewRelTargetId('');
    setNewRelLabel('');
    setNewRelNote('');
    setNewRelReverseLabel('');
    setNewRelReverseNote('');
  }

  function removeRelationship(relId: string) {
    updateProfileData(
      'relationships',
      (draft.profileData.relationships ?? []).filter((r) => r.id !== relId)
    );
  }

  async function handleSubmit() {
    if (!draft.gameData.name.trim()) {
      setError('職員の名前を入力してください。');
      setEditTab('game');
      return;
    }
    if (!draft.branchId) {
      setError('所属支部を選択してください。');
      return;
    }
    setSaving(true);
    try {
      const cleanedCustomFields = draft.profileData.customFields.filter(
        (cf) => cf.label.trim() || cf.value.trim()
      );
      const updated: Employee = {
        ...draft,
        gameData: {
          ...draft.gameData,
          name: draft.gameData.name.trim(),
          englishName: draft.gameData.englishName.trim(),
          customDepartment: draft.gameData.customDepartment.trim(),
          customPanicType: draft.gameData.customPanicType.trim(),
        },
        profileData: {
          ...draft.profileData,
          customGender: draft.profileData.customGender.trim(),
          ageDisplay: draft.profileData.ageDisplay.trim(),
          heightDisplay: draft.profileData.heightDisplay.trim(),
          personality: draft.profileData.personality.trim(),
          role: draft.profileData.role.trim(),
          title: draft.profileData.title.trim(),
          customFields: cleanedCustomFields,
          memo: draft.profileData.memo.trim(),
        },
        updatedAt: new Date().toISOString(),
      };
      await onSave(updated);
      setDraft(structuredClone(updated));
      setIsEditing(false);
      setError('');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteClick() {
    if (!window.confirm(`職員「${employee.gameData.name}」を削除しますか？この操作は取り消せません。`)) {
      return;
    }
    await onDelete(employee.id);
  }

  const displayDepartment = getDepartmentDisplayName(
    current.gameData.department,
    current.gameData.customDepartment
  );

  const displayPanic =
    current.gameData.panicType === 'other' && current.gameData.customPanicType
      ? current.gameData.customPanicType
      : panic?.label;

  const displayGender =
    current.profileData.gender === 'other' && current.profileData.customGender
      ? current.profileData.customGender
      : GENDER_LABELS[current.profileData.gender];

  const displayAge =
    current.profileData.ageDisplay ||
    (current.profileData.ageValue !== null ? `${current.profileData.ageValue}歳` : '');

  const displayHeight =
    current.profileData.heightDisplay ||
    (current.profileData.heightValue !== null ? `${current.profileData.heightValue} cm` : '');

  const displayPlaythrough = formatPlaythrough(
    current.gameData.playthrough ?? null,
    current.gameData.playthroughLabel ?? ''
  );

  const hasVirtues = Object.values(current.gameData.virtues).some(Boolean);
  const appearance: EmployeeAppearance = {
    ...createEmptyAppearance(),
    ...(current.gameData.appearance ?? {}),
  };
  const hasAppearance =
    Boolean(appearance.hairColor) ||
    appearance.frontHair !== null ||
    appearance.rearHair !== null ||
    appearance.normalEye !== null ||
    appearance.normalEyebrow !== null ||
    appearance.normalMouth !== null ||
    appearance.panicEye !== null ||
    appearance.battleEyebrow !== null ||
    appearance.battleMouth !== null ||
    appearance.deadEye !== null ||
    appearance.panicEyebrow !== null;

  return (
    <div className="space-y-6">
      {/* 上部アクションバー */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          職員一覧へ戻る
        </button>

        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (isNew) {
                    onClose();
                  } else {
                    setDraft(structuredClone(employee));
                    setIsEditing(false);
                    setError('');
                  }
                }}
                className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-xs shadow-lg shadow-amber-500/15"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? '保存中...' : '保存する'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 text-xs font-bold"
                title="PNGプロフィールカード出力・共有URL作成"
              >
                <Share2 className="w-3.5 h-3.5" /> 共有 / カード画像
              </button>
              <button
                type="button"
                onClick={() => void onDuplicate(employee)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium"
                title="この職員を複製して新規作成"
              >
                <Copy className="w-3.5 h-3.5" /> 複製
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(structuredClone(employee));
                  setIsEditing(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs"
              >
                <Edit3 className="w-3.5 h-3.5" /> 編集する
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteClick()}
                className="p-2 rounded-lg bg-zinc-900 hover:bg-red-500/15 text-zinc-400 hover:text-red-400 border border-zinc-800"
                title="削除"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* LC職員IDカード風ヘッダー */}
      <div className="rounded-2xl bg-[#16161d] border border-zinc-800 overflow-hidden shadow-xl">
        <div
          className="px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-zinc-800"
          style={{ backgroundColor: dept?.bgTint }}
        >
          <span className="font-bold tracking-wider flex items-center gap-2" style={{ color: dept?.color }}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: dept?.color }} />
            {displayDepartment}
            <span className="font-mono-code text-[10px] opacity-75 uppercase">({dept?.englishName})</span>
          </span>
          <span className="text-zinc-300 font-medium flex items-center gap-2 flex-wrap">
            <span>
              {branch?.name ?? '支部未選択'}
              {branch?.manager ? ` / 管理人: ${branch.manager}` : ''}
            </span>
            {displayPlaythrough && (
              <span className="font-mono-code text-[11px] px-2 py-0.5 rounded bg-zinc-900/90 text-amber-300 border border-amber-500/40">
                {displayPlaythrough}
              </span>
            )}
          </span>
        </div>

        <div className="p-5 md:p-6 flex flex-col sm:flex-row gap-5 items-start">
          {/* サムネイル画像 */}
          <div className="shrink-0 flex flex-col items-center gap-2">
            <div
              className="w-28 h-28 md:w-32 md:h-32 rounded-xl overflow-hidden border-2 bg-zinc-900 flex items-center justify-center relative group"
              style={{ borderColor: `${dept?.color}88` }}
            >
              {current.profileData.avatarDataUrl ? (
                <img
                  src={current.profileData.avatarDataUrl}
                  alt={current.gameData.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center">
                  <span className="font-serif-jp text-4xl font-bold block" style={{ color: dept?.color }}>
                    {(current.gameData.name || '?').slice(0, 1)}
                  </span>
                  <span className="text-[10px] font-mono-code text-zinc-500">NO IMAGE</span>
                </div>
              )}
            </div>

            {isEditing && (
              <div className="flex items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImageSelected(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 border border-zinc-700"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
                  画像を選択
                </button>
                {draft.profileData.avatarDataUrl && (
                  <button
                    type="button"
                    onClick={() => updateProfileData('avatarDataUrl', '')}
                    className="p-1 rounded-md bg-zinc-900 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 border border-zinc-700"
                    title="画像を削除"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 基本識別情報 */}
          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif-jp text-2xl md:text-3xl font-bold text-zinc-100">
                {current.gameData.name || '（新規職員）'}
              </h2>
              <span className="font-mono-code text-xs font-bold px-2.5 py-1 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/40">
                AGENT RANK {RANK_LABELS[current.gameData.rank]}
              </span>
              {current.gameData.isPresetName && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700">
                  ゲーム標準名
                </span>
              )}
            </div>

            {current.gameData.englishName && (
              <p className="font-mono-code text-sm text-zinc-400 tracking-wide">
                {current.gameData.englishName}
              </p>
            )}

            {(current.profileData.title || current.profileData.role) && (
              <p className="text-sm text-amber-300/90 font-medium">
                {[current.profileData.title, current.profileData.role].filter(Boolean).join(' ／ ')}
              </p>
            )}

            {/* クイックバッジ群 */}
            <div className="flex flex-wrap gap-2 pt-1 text-xs">
              <span className="px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300">
                性別: {displayGender}
              </span>
              {displayAge && (
                <span className="px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300">
                  年齢: {displayAge}
                </span>
              )}
              {displayHeight && (
                <span className="px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300">
                  身長: {displayHeight}
                </span>
              )}
              {current.profileData.birthday && (
                <span className="px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 inline-flex items-center gap-1">
                  <Cake className="w-3.5 h-3.5 text-amber-400" />
                  {current.profileData.birthday.month}月{current.profileData.birthday.day}日
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ================== 閲覧モード ================== */}
      {!isEditing ? (
        <div className="space-y-5">
          {/* 表示フィルタタブ */}
          <div className="inline-flex rounded-lg bg-[#16161c] p-1 border border-zinc-800">
            {(
              [
                { id: 'all', label: 'すべて表示' },
                { id: 'game', label: 'LC公式データのみ' },
                { id: 'profile', label: '支部・創作設定のみ' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewSection(tab.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  viewSection === tab.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* A. LC公式データセクション */}
          {(viewSection === 'all' || viewSection === 'game') && (
            <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-5 md:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <h3 className="text-sm font-bold text-amber-300 tracking-wide flex items-center gap-2">
                  <Shield className="w-4 h-4" />
                  Lobotomy Corporation 記録データ（公式由来）
                </h3>
                <span className="font-mono-code text-[11px] text-zinc-500">OFFICIAL SPEC</span>
              </div>

              {hasVirtues && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h4 className="text-xs font-bold text-zinc-400">ステータス</h4>
                    {current.gameData.panicType !== 'unset' && (
                      <span className="text-[11px] text-zinc-500">
                        パニック性質:{' '}
                        <span style={{ color: panic?.color }} className="font-medium">
                          {displayPanic}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        { label: '勇気', val: current.gameData.virtues.fortitude, color: '#ef4444' },
                        { label: '慎重', val: current.gameData.virtues.prudence, color: '#e2e8f0' },
                        { label: '自制', val: current.gameData.virtues.temperance, color: '#a855f7' },
                        { label: '正義', val: current.gameData.virtues.justice, color: '#38bdf8' },
                      ] as const
                    ).map((v) => (
                      <div
                        key={v.label}
                        className="rounded-lg bg-zinc-900/80 border border-zinc-800 px-3 py-2 flex items-center justify-between"
                      >
                        <span className="text-xs text-zinc-400">{v.label}</span>
                        <span className="font-mono-code font-bold text-sm" style={{ color: v.val ? v.color : '#52525b' }}>
                          {v.val || '-'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!hasVirtues && current.gameData.panicType !== 'unset' && (
                <div className="text-[11px] text-zinc-500">
                  パニック性質:{' '}
                  <span style={{ color: panic?.color }} className="font-medium">
                    {displayPanic}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-zinc-400 flex items-center gap-1.5">
                    <Sword className="w-3.5 h-3.5 text-amber-400" /> E.G.O. 武器
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {current.gameData.egoWeapons.length > 0 ? (
                      current.gameData.egoWeapons.map((item, i) => <EgoItemPill key={i} item={item} />)
                    ) : (
                      <span className="text-xs text-zinc-600">未登録</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-zinc-400 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-sky-400" /> E.G.O. 防具（装備）
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {current.gameData.egoSuits.length > 0 ? (
                      current.gameData.egoSuits.map((item, i) => <EgoItemPill key={i} item={item} />)
                    ) : (
                      <span className="text-xs text-zinc-600">未登録</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-zinc-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" /> E.G.O. ギフト
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {current.gameData.egoGifts.length > 0 ? (
                      current.gameData.egoGifts.map((item, i) => <EgoItemPill key={i} item={item} />)
                    ) : (
                      <span className="text-xs text-zinc-600">未登録</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 space-y-2">
                  <h4 className="text-xs font-bold text-zinc-400">担当幻想体（アブノーマリティ）</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {current.gameData.assignedAbnormalities.length > 0 ? (
                      current.gameData.assignedAbnormalities.map((item, i) => (
                        <EgoItemPill key={i} item={item} />
                      ))
                    ) : (
                      <span className="text-xs text-zinc-600">未登録</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 見た目情報（パーツ番号・髪の色） */}
              {hasAppearance && (
                <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-zinc-300">見た目パーツ（番号・髪の色）</h4>
                    {appearance.hairColor && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-950 border border-zinc-700 font-mono-code text-[11px] text-zinc-200">
                        <span
                          className="w-3 h-3 rounded-full border border-white/30"
                          style={{ backgroundColor: toPickerHexColor(appearance.hairColor) }}
                        />
                        髪色 {formatColorAsRgb(appearance.hairColor)}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 text-xs">
                    {(
                      [
                        { label: '前髪', val: appearance.frontHair },
                        { label: '後ろ髪', val: appearance.rearHair },
                        { label: '通常目', val: appearance.normalEye },
                        { label: '通常眉', val: appearance.normalEyebrow },
                        { label: '通常口', val: appearance.normalMouth },
                        { label: 'パニック時目', val: appearance.panicEye },
                        { label: 'パニック眉', val: appearance.panicEyebrow },
                        { label: '戦闘眉', val: appearance.battleEyebrow },
                        { label: '戦闘口', val: appearance.battleMouth },
                        { label: '死亡時目', val: appearance.deadEye },
                      ] as const
                    ).map((part) => (
                      <div
                        key={part.label}
                        className="rounded-lg bg-zinc-950/70 border border-zinc-800/90 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-[11px] text-zinc-400">{part.label}</span>
                        <span className="font-mono-code font-bold text-zinc-100">
                          {part.val !== null ? `#${part.val}` : '-'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* B. 支部・創作設定セクション */}
          {(viewSection === 'all' || viewSection === 'profile') && (
            <section className="rounded-2xl bg-[#16161d] border border-zinc-800 p-5 md:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <h3 className="text-sm font-bold text-sky-300 tracking-wide flex items-center gap-2">
                  <User className="w-4 h-4" />
                  支部・管理人設定（創作プロフィール）
                </h3>
                <span className="font-mono-code text-[11px] text-zinc-500">CUSTOM PROFILE</span>
              </div>

              {current.profileData.personality && (
                <div>
                  <h4 className="text-xs font-bold text-zinc-400 mb-1.5">性格</h4>
                  <p className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed bg-zinc-900/60 rounded-xl p-4 border border-zinc-800/80">
                    {current.profileData.personality}
                  </p>
                </div>
              )}

              {current.profileData.tags.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-zinc-400 mb-2 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-amber-400" /> タグ（クリックで絞り込み）
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {current.profileData.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onClickTag(tag)}
                        className="px-3 py-1 rounded-full text-xs bg-zinc-800 hover:bg-amber-500/20 text-zinc-200 hover:text-amber-200 border border-zinc-700 hover:border-amber-500/40 transition-colors"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ハイブリッドカスタム項目（2列整列カード） */}
              {current.profileData.customFields.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-zinc-400 mb-2">追加プロフィール（カスタム項目）</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {current.profileData.customFields.map((cf) => (
                      <div
                        key={cf.id}
                        className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-3.5"
                      >
                        <div className="text-[11px] font-bold text-amber-300/90 mb-1">
                          {cf.label || '無題項目'}
                        </div>
                        <div className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed">
                          {cf.value || '-'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 職員同士の相互関係リンク（自分→相手 / 相手→自分 の両方を表示） */}
              {pairedRelationships.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-zinc-400 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-sky-400" /> 職員同士の関係性リンク（相互表示）
                    </h4>
                    <span className="text-[11px] text-zinc-500">
                      カードをクリックで相手職員の詳細へ移動
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {pairedRelationships.map((pair) => {
                      const target = pair.targetEmployee;
                      const npc = pair.officialChar;
                      const targetDept = target ? DEPARTMENT_MAP[target.gameData.department] : null;
                      const targetBranch = target ? branchMap.get(target.branchId) : null;
                      const isMutual = pair.outgoing.length > 0 && pair.incoming.length > 0;
                      const selfName = current.gameData.name || 'この職員';
                      const targetName = npc
                        ? npc.name
                        : target
                          ? target.gameData.name
                          : '（削除された職員）';
                      const accentColor = npc ? npc.color : targetDept?.color ?? '#a1a1aa';
                      const tintBg = npc ? npc.bgTint : targetDept?.bgTint;

                      return (
                        <button
                          key={pair.targetId}
                          type="button"
                          disabled={!target}
                          onClick={() => target && onOpenEmployee(target.id)}
                          className={`text-left rounded-xl bg-zinc-900/75 border border-zinc-800 p-4 transition-all space-y-3 ${
                            target
                              ? 'hover:bg-zinc-800/80 hover:border-sky-500/45 cursor-pointer'
                              : 'cursor-default'
                          }`}
                        >
                          {/* 相手ヘッダー */}
                          <div className="flex items-center gap-3">
                            <div
                              className="w-11 h-11 rounded-lg shrink-0 overflow-hidden border flex items-center justify-center bg-zinc-950"
                              style={{
                                backgroundColor: tintBg,
                                borderColor: npc ? `${npc.color}99` : '#3f3f46',
                              }}
                            >
                              {target?.profileData.avatarDataUrl ? (
                                <img
                                  src={target.profileData.avatarDataUrl}
                                  alt={target.gameData.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span
                                  className="font-serif-jp font-bold text-lg"
                                  style={{ color: accentColor }}
                                >
                                  {(targetName || '?').slice(0, 1)}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm text-zinc-100 truncate">
                                  {targetName}
                                </span>
                                {npc && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40 font-bold">
                                    {npc.category === 'sephirah' ? 'セフィラ' : 'LC登場キャラ'}
                                  </span>
                                )}
                                {isMutual && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-bold">
                                    相互リンク
                                  </span>
                                )}
                              </div>
                              {npc ? (
                                <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                  {npc.role}
                                </p>
                              ) : target ? (
                                <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                                  {targetBranch?.name ?? '支部未設定'} ／ {targetDept?.shortName}
                                </p>
                              ) : null}
                            </div>
                          </div>

                          {/* 相互の関係詳細（両方表示） */}
                          <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                            {/* 自分 → 相手 */}
                            <div className="rounded-lg bg-zinc-950/70 border border-sky-500/20 px-3 py-2">
                              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                <span className="text-sky-300 font-bold">{selfName} → {targetName}</span>
                                {pair.outgoing.length > 0 ? (
                                  pair.outgoing.map((r) => (
                                    <span
                                      key={r.id}
                                      className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-200 border border-sky-500/35 font-medium"
                                    >
                                      {r.label}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-zinc-600">未設定</span>
                                )}
                              </div>
                              {pair.outgoing.some((r) => r.note) && (
                                <div className="mt-1 space-y-0.5">
                                  {pair.outgoing
                                    .filter((r) => r.note)
                                    .map((r) => (
                                      <p key={r.id} className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                                        {r.note}
                                      </p>
                                    ))}
                                </div>
                              )}
                            </div>

                            {/* 相手 → 自分 */}
                            <div className="rounded-lg bg-zinc-950/70 border border-amber-500/20 px-3 py-2">
                              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                <span className="text-amber-300 font-bold">{targetName} → {selfName}</span>
                                {pair.incoming.length > 0 ? (
                                  pair.incoming.map((r) => (
                                    <span
                                      key={r.id}
                                      className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-500/35 font-medium"
                                    >
                                      {r.label}
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-zinc-600">未設定</span>
                                )}
                              </div>
                              {pair.incoming.some((r) => r.note) && (
                                <div className="mt-1 space-y-0.5">
                                  {pair.incoming
                                    .filter((r) => r.note)
                                    .map((r) => (
                                      <p key={r.id} className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                                        {r.note}
                                      </p>
                                    ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {current.profileData.memo && (
                <div>
                  <h4 className="text-xs font-bold text-zinc-400 mb-1.5">備考・フリーメモ</h4>
                  <p className="text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed bg-zinc-900/60 rounded-xl p-4 border border-zinc-800/80">
                    {current.profileData.memo}
                  </p>
                </div>
              )}

              {!current.profileData.personality &&
                current.profileData.tags.length === 0 &&
                current.profileData.customFields.length === 0 &&
                pairedRelationships.length === 0 &&
                !current.profileData.memo && (
                  <p className="text-xs text-zinc-500 text-center py-4">
                    創作設定はまだ記入されていません。「編集する」から追加できます。
                  </p>
                )}
            </section>
          )}
        </div>
      ) : (
        /* ================== 編集モード ================== */
        <div className="space-y-5">
          {/* 所属支部選択（共通） */}
          <div className="rounded-xl bg-[#16161d] border border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="text-xs font-bold text-zinc-300 shrink-0">
              所属支部 <span className="text-red-400">*</span>
            </label>
            <select
              value={draft.branchId}
              onChange={(e) => setDraft({ ...draft, branchId: e.target.value })}
              className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="bg-zinc-900">
                  {b.name} ({b.ownership === 'own' ? '自支部' : '他管理人'})
                </option>
              ))}
            </select>
          </div>

          {/* 入力セクション切替タブ（公式情報 vs 創作設定を明確に分離） */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#16161d] border border-zinc-800">
            <button
              type="button"
              onClick={() => setEditTab('game')}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                editTab === 'game'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Shield className="w-4 h-4" />
              1. LC公式データ（ゲーム由来）
            </button>
            <button
              type="button"
              onClick={() => setEditTab('profile')}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 ${
                editTab === 'profile'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <User className="w-4 h-4" />
              2. 支部・創作設定（独自プロフィール）
            </button>
          </div>

          {editTab === 'game' ? (
            <div className="rounded-2xl bg-[#16161d] border border-zinc-800 p-5 md:p-6 space-y-5">
              {/* 名前 & 英語名（固定ランダム名自動補完つき） */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="relative">
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    名前 <span className="text-red-400">*</span>
                    <span className="ml-2 font-normal text-[11px] text-zinc-500">
                      固定名を選ぶと英語名を自動入力
                    </span>
                  </label>
                  <input
                    type="text"
                    value={draft.gameData.name}
                    onFocus={() => setShowNameSuggest(true)}
                    onBlur={() => setTimeout(() => setShowNameSuggest(false), 160)}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="例）ボンボン、ダコタ、オリジナル名..."
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                  {showNameSuggest && nameSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 mt-1 rounded-xl bg-[#1b1b24] border border-zinc-700 shadow-2xl max-h-48 overflow-y-auto p-1 z-30">
                      <div className="px-2 py-1 text-[10px] text-zinc-500">
                        ゲーム内固定ランダム名候補（クリックで自動入力）
                      </div>
                      {nameSuggestions.map((entry) => (
                        <button
                          key={entry.en}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectPresetName(entry.ja, entry.en);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-zinc-800 flex items-center justify-between text-xs"
                        >
                          <span className="text-zinc-100 font-medium">{entry.ja}</span>
                          <span className="font-mono-code text-zinc-400">{entry.en}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    英語名
                    {draft.gameData.isPresetName && (
                      <span className="ml-2 text-[10px] text-emerald-400 font-normal">自動入力済</span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={draft.gameData.englishName}
                    onChange={(e) => updateGameData('englishName', e.target.value)}
                    placeholder="例）BongBong"
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 font-mono-code text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* 所属部門 */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-zinc-300">所属部門</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {DEPARTMENTS.map((d) => {
                    const selected = draft.gameData.department === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => updateGameData('department', d.id as DepartmentId)}
                        className={`px-3 py-2 rounded-lg text-left text-xs border transition-all flex items-center gap-2 ${
                          selected
                            ? 'text-zinc-100 font-bold'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                        style={
                          selected
                            ? { backgroundColor: d.bgTint, borderColor: d.color }
                            : undefined
                        }
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: d.color }}
                        />
                        <span className="truncate">{d.shortName}</span>
                      </button>
                    );
                  })}
                </div>
                {draft.gameData.department === 'other' && (
                  <input
                    type="text"
                    value={draft.gameData.customDepartment}
                    onChange={(e) => updateGameData('customDepartment', e.target.value)}
                    placeholder="カスタム部門名を入力（例：特務チーム、未配属など）"
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                )}
              </div>

              {/* 支部内の周回（何周目職員か） */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-zinc-300">
                    支部内の周回（何周目の職員か）
                    <span className="ml-2 font-normal text-[11px] text-zinc-500">
                      複数周回プレイ時の職員セット分け用・任意
                    </span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        gameData: { ...prev.gameData, playthrough: null, playthroughLabel: '' },
                      }))
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                      (draft.gameData.playthrough ?? null) === null && !draft.gameData.playthroughLabel
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400 font-bold'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    未設定
                  </button>
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          gameData: { ...prev.gameData, playthrough: num, playthroughLabel: '' },
                        }))
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                        draft.gameData.playthrough === num && !draft.gameData.playthroughLabel
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400 font-bold'
                          : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                      }`}
                    >
                      {num}周目
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={draft.gameData.playthrough ?? ''}
                    onChange={(e) =>
                      updateGameData(
                        'playthrough',
                        e.target.value === '' ? null : Math.max(1, Number(e.target.value))
                      )
                    }
                    placeholder="数値で指定（例：6周目なら 6）"
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={draft.gameData.playthroughLabel ?? ''}
                    onChange={(e) => updateGameData('playthroughLabel', e.target.value)}
                    placeholder="カスタム周回表記（任意：例）周回横断、真エンド周"
                    className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* 職員ランク & ステータス（勇気・慎重・自制・正義） */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-2">職員ランク（I 〜 V）</label>
                  <div className="grid grid-cols-5 gap-2">
                    {([1, 2, 3, 4, 5] as EmployeeRank[]).map((rank) => (
                      <button
                        key={rank}
                        type="button"
                        onClick={() => updateGameData('rank', rank)}
                        className={`py-2.5 rounded-lg font-mono-code font-bold text-sm border transition-colors ${
                          draft.gameData.rank === rank
                            ? 'bg-amber-500/20 text-amber-300 border-amber-400'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                        }`}
                      >
                        {RANK_LABELS[rank]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-2">
                    ステータス <span className="font-normal text-zinc-500">（最も高い項目からパニック性質を自動算出）</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        { key: 'fortitude', label: '勇気' },
                        { key: 'prudence', label: '慎重' },
                        { key: 'temperance', label: '自制' },
                        { key: 'justice', label: '正義' },
                      ] as const
                    ).map((v) => (
                      <div key={v.key} className="space-y-1">
                        <span className="text-[11px] text-zinc-400">{v.label}</span>
                        <select
                          value={draft.gameData.virtues[v.key]}
                          onChange={(e) => updateStatLevel(v.key, e.target.value as VirtueLevel)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 font-mono-code text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                        >
                          {VIRTUE_LEVELS.map((lvl) => (
                            <option key={lvl || 'none'} value={lvl} className="bg-zinc-900">
                              {lvl || '未設定'}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* パニック性質（ステータスから自動算出 ＋ 任意変更可） */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-zinc-300">パニック性質</label>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full border ${
                        draft.gameData.panicTypeAuto
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                      }`}
                    >
                      {draft.gameData.panicTypeAuto ? 'ステータスから自動算出中' : '手動設定'}
                    </span>
                  </div>
                  {!draft.gameData.panicTypeAuto && (
                    <button
                      type="button"
                      onClick={handleEnableAutoPanicType}
                      className="text-[11px] text-amber-400 hover:text-amber-300 underline underline-offset-2"
                    >
                      ステータスから自動算出に戻す
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PANIC_TYPES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPanicTypeManual(p.id as PanicType)}
                      className={`py-2 px-2 rounded-lg text-xs border transition-colors ${
                        draft.gameData.panicType === p.id
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400 font-bold'
                          : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                      }`}
                      title={`${p.description}（対応ステータス：${p.virtue}）`}
                    >
                      <div>{p.label}</div>
                      {p.virtue !== '-' && (
                        <div className="text-[10px] opacity-65 mt-0.5">{p.virtue}</div>
                      )}
                    </button>
                  ))}
                </div>

                {draft.gameData.panicTypeAuto && panicInference.hasTie && (
                  <p className="text-[11px] text-amber-300/85">
                    ※最高ステータスが同率（{panicInference.tiedStatLabels.join('・')}）のため初期優先順で算出しています。ゲーム内の実数値に合わせて上のボタンから任意に変更できます。
                  </p>
                )}

                {draft.gameData.panicType === 'other' && (
                  <input
                    type="text"
                    value={draft.gameData.customPanicType}
                    onChange={(e) => updateGameData('customPanicType', e.target.value)}
                    placeholder="独自のパニック性質を入力..."
                    className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                )}
              </div>

              {/* E.G.O. & 担当幻想体 */}
              <div className="space-y-4 pt-3 border-t border-zinc-800">
                <MasterMultiSelect
                  label="E.G.O. 武器"
                  kind="weapon"
                  items={draft.gameData.egoWeapons}
                  onChange={(next) => updateGameData('egoWeapons', next)}
                />
                <MasterMultiSelect
                  label="E.G.O. 防具（装備）"
                  kind="suit"
                  items={draft.gameData.egoSuits}
                  onChange={(next) => updateGameData('egoSuits', next)}
                />
                <MasterMultiSelect
                  label="E.G.O. ギフト"
                  kind="gift"
                  items={draft.gameData.egoGifts}
                  onChange={(next) => updateGameData('egoGifts', next)}
                />
                <MasterMultiSelect
                  label="担当幻想体（アブノーマリティ）"
                  kind="abnormality"
                  items={draft.gameData.assignedAbnormalities}
                  onChange={(next) => updateGameData('assignedAbnormalities', next)}
                />
              </div>

              {/* 見た目情報（髪型・顔パーツ番号・髪の色） */}
              <div className="space-y-4 pt-4 border-t border-zinc-800">
                <div>
                  <h4 className="text-xs font-bold text-zinc-200">
                    見た目パーツ（ゲーム内番号・髪の色）
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    セーブデータから自動抽出されるほか、手入力で記録することもできます（パーツ名がないため番号で管理します）。
                  </p>
                </div>

                {/* 髪型（前髪・後ろ髪・髪の色） */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1">前髪（番号）</label>
                    <input
                      type="number"
                      min={0}
                      value={appearance.frontHair ?? ''}
                      onChange={(e) =>
                        updateAppearance('frontHair', e.target.value === '' ? null : Number(e.target.value))
                      }
                      placeholder="例）12"
                      className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 font-mono-code text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1">後ろ髪（番号）</label>
                    <input
                      type="number"
                      min={0}
                      value={appearance.rearHair ?? ''}
                      onChange={(e) =>
                        updateAppearance('rearHair', e.target.value === '' ? null : Number(e.target.value))
                      }
                      placeholder="例）4"
                      className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 font-mono-code text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1">髪の色（RGB: 0〜255）</label>
                    {(() => {
                      const rgb = parseColorToRgb(appearance.hairColor);
                      const handleChannelChange = (ch: 'r' | 'g' | 'b', raw: string) => {
                        const base = rgb ?? { r: 0, g: 0, b: 0 };
                        const val = raw === '' ? 0 : Math.max(0, Math.min(255, Math.round(Number(raw))));
                        const next = { ...base, [ch]: Number.isFinite(val) ? val : 0 };
                        updateAppearance('hairColor', rgbToHexColor(next.r, next.g, next.b));
                      };
                      return (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={toPickerHexColor(appearance.hairColor)}
                            onChange={(e) => updateAppearance('hairColor', e.target.value)}
                            className="w-8 h-8 rounded bg-zinc-900 border border-zinc-700 cursor-pointer shrink-0 p-0.5"
                            title="カラーピッカーで髪の色を選択"
                          />
                          {(
                            [
                              { ch: 'r', label: 'R', accent: 'text-red-400' },
                              { ch: 'g', label: 'G', accent: 'text-emerald-400' },
                              { ch: 'b', label: 'B', accent: 'text-sky-400' },
                            ] as const
                          ).map((item) => (
                            <label
                              key={item.ch}
                              className="flex-1 min-w-0 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 focus-within:border-amber-500"
                            >
                              <span className={`font-mono-code text-[10px] font-bold ${item.accent}`}>
                                {item.label}
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={255}
                                value={rgb ? rgb[item.ch] : ''}
                                onChange={(e) => handleChannelChange(item.ch, e.target.value)}
                                placeholder="0"
                                className="w-full min-w-0 bg-transparent font-mono-code text-xs text-zinc-100 focus:outline-none"
                              />
                            </label>
                          ))}
                          {appearance.hairColor && (
                            <button
                              type="button"
                              onClick={() => updateAppearance('hairColor', '')}
                              className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white shrink-0"
                              title="髪色をクリア"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* 顔パーツ（8項目） */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(
                    [
                      { key: 'normalEye', label: '通常目' },
                      { key: 'normalEyebrow', label: '通常眉' },
                      { key: 'normalMouth', label: '通常口' },
                      { key: 'panicEye', label: 'パニック時目' },
                      { key: 'panicEyebrow', label: 'パニック眉' },
                      { key: 'battleEyebrow', label: '戦闘眉' },
                      { key: 'battleMouth', label: '戦闘口' },
                      { key: 'deadEye', label: '死亡時目' },
                    ] as const
                  ).map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        {field.label}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={appearance[field.key] ?? ''}
                        onChange={(e) =>
                          updateAppearance(
                            field.key,
                            e.target.value === '' ? null : Number(e.target.value)
                          )
                        }
                        placeholder="番号"
                        className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 font-mono-code text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* 2. 支部・創作設定タブ */
            <div className="rounded-2xl bg-[#16161d] border border-zinc-800 p-5 md:p-6 space-y-5">
              {/* 性別 & 誕生日 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-300">性別</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(GENDER_LABELS) as GenderType[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => updateProfileData('gender', g)}
                        className={`py-2 px-2 rounded-lg text-xs border transition-colors ${
                          draft.profileData.gender === g
                            ? 'bg-sky-500/20 text-sky-200 border-sky-400 font-bold'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                        }`}
                      >
                        {GENDER_LABELS[g]}
                      </button>
                    ))}
                  </div>
                  {draft.profileData.gender === 'other' && (
                    <input
                      type="text"
                      value={draft.profileData.customGender}
                      onChange={(e) => updateProfileData('customGender', e.target.value)}
                      placeholder="詳細な性別表記（例：無性、両性、不詳など）"
                      className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-300">誕生日（選択式）</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={draft.profileData.birthday?.month ?? ''}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        if (!m) {
                          updateProfileData('birthday', null);
                        } else {
                          const maxDay = DAYS_IN_MONTH[m - 1];
                          const prevDay = draft.profileData.birthday?.day ?? 1;
                          updateProfileData('birthday', { month: m, day: Math.min(prevDay, maxDay) });
                        }
                      }}
                      className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    >
                      <option value="" className="bg-zinc-900">未設定</option>
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m} className="bg-zinc-900">{m}月</option>
                      ))}
                    </select>
                    <select
                      disabled={!draft.profileData.birthday}
                      value={draft.profileData.birthday?.day ?? ''}
                      onChange={(e) => {
                        if (!draft.profileData.birthday) return;
                        updateProfileData('birthday', {
                          month: draft.profileData.birthday.month,
                          day: Number(e.target.value),
                        });
                      }}
                      className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 disabled:opacity-40 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    >
                      <option value="" className="bg-zinc-900">日</option>
                      {Array.from(
                        {
                          length: draft.profileData.birthday
                            ? DAYS_IN_MONTH[draft.profileData.birthday.month - 1]
                            : 31,
                        },
                        (_, i) => i + 1
                      ).map((d) => (
                        <option key={d} value={d} className="bg-zinc-900">{d}日</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 年齢・身長 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">年齢（ソート用数値）</label>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={draft.profileData.ageValue ?? ''}
                      onChange={(e) =>
                        updateProfileData('ageValue', e.target.value === '' ? null : Number(e.target.value))
                      }
                      placeholder="例）25"
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">年齢（表示テキスト任意）</label>
                    <input
                      type="text"
                      value={draft.profileData.ageDisplay}
                      onChange={(e) => updateProfileData('ageDisplay', e.target.value)}
                      placeholder="例）20代後半、不明"
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">身長 cm（ソート用数値）</label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={999}
                      value={draft.profileData.heightValue ?? ''}
                      onChange={(e) =>
                        updateProfileData('heightValue', e.target.value === '' ? null : Number(e.target.value))
                      }
                      placeholder="例）172.5"
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">身長（表示テキスト任意）</label>
                    <input
                      type="text"
                      value={draft.profileData.heightDisplay}
                      onChange={(e) => updateProfileData('heightDisplay', e.target.value)}
                      placeholder="例）約172cm、ヒール込み178cm"
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
              </div>

              {/* 役職・肩書（任意） */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    役職 <span className="font-normal text-zinc-500">（任意・未入力時は非表示）</span>
                  </label>
                  <input
                    type="text"
                    value={draft.profileData.role}
                    onChange={(e) => updateProfileData('role', e.target.value)}
                    placeholder="例）チーム隊長、衛生担当"
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    肩書 <span className="font-normal text-zinc-500">（任意・未入力時は非表示）</span>
                  </label>
                  <input
                    type="text"
                    value={draft.profileData.title}
                    onChange={(e) => updateProfileData('title', e.target.value)}
                    placeholder="例）支部の守護神、不死身のベテラン"
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* 性格 */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">性格</label>
                <textarea
                  rows={3}
                  value={draft.profileData.personality}
                  onChange={(e) => updateProfileData('personality', e.target.value)}
                  placeholder="例）冷静で面倒見が良いが、少し抜けたところがある..."
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-sky-500 resize-y"
                />
              </div>

              {/* タグ（上限10） */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-300">
                    タグ（{draft.profileData.tags.length} / 10）
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {draft.profileData.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-amber-500/20 text-amber-200 border border-amber-500/40"
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() =>
                          updateProfileData(
                            'tags',
                            draft.profileData.tags.filter((t) => t !== tag)
                          )
                        }
                        className="hover:text-white ml-0.5"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tagInput}
                    disabled={draft.profileData.tags.length >= 10}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTag(tagInput);
                      }
                    }}
                    placeholder="タグを入力して Enter（例：古参、眼鏡、1日目組）"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500 disabled:opacity-40"
                  />
                  <button
                    type="button"
                    disabled={!tagInput.trim() || draft.profileData.tags.length >= 10}
                    onClick={() => addTag(tagInput)}
                    className="px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs text-zinc-200 border border-zinc-700"
                  >
                    追加
                  </button>
                </div>
                {allTags.length > 0 && draft.profileData.tags.length < 10 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    <span className="text-[11px] text-zinc-500 mr-1">よく使うタグ:</span>
                    {allTags
                      .filter((t) => !draft.profileData.tags.includes(t))
                      .slice(0, 8)
                      .map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => addTag(t)}
                          className="px-2 py-0.5 rounded-full text-[11px] bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800"
                        >
                          + #{t}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* ハイブリッド型カスタム項目 */}
              <div className="space-y-3 pt-4 border-t border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-zinc-200">
                      追加プロフィール（ハイブリッド型カスタム項目）
                    </h4>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      プリセット候補から選ぶと表記が揃います。独自の項目名も自由に追加できます。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addCustomField('')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 text-xs font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" /> 自由項目を追加
                  </button>
                </div>

                {/* プリセット候補ボタン */}
                <div className="flex flex-wrap gap-1.5">
                  {presetFieldLabels.map((label) => {
                    const exists = draft.profileData.customFields.some((cf) => cf.label === label);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => addCustomField(label, label)}
                        className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                          exists
                            ? 'bg-zinc-900/50 text-zinc-500 border-zinc-800 hover:text-zinc-300'
                            : 'bg-zinc-900 hover:bg-sky-500/15 text-zinc-300 hover:text-sky-200 border-zinc-700/80'
                        }`}
                      >
                        + {label}
                      </button>
                    );
                  })}
                </div>

                {/* 追加済みカスタム項目リスト */}
                {draft.profileData.customFields.length > 0 && (
                  <div className="space-y-2.5">
                    {draft.profileData.customFields.map((cf, index) => (
                      <div
                        key={cf.id}
                        className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex flex-col sm:flex-row gap-2.5 items-start"
                      >
                        <input
                          type="text"
                          value={cf.label}
                          onChange={(e) => updateCustomField(cf.id, { label: e.target.value })}
                          placeholder="項目名（例：好きなもの）"
                          className="w-full sm:w-44 shrink-0 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-bold text-amber-200 focus:outline-none focus:border-sky-500"
                        />
                        <textarea
                          rows={2}
                          value={cf.value}
                          onChange={(e) => updateCustomField(cf.id, { value: e.target.value })}
                          placeholder={presetPlaceholderMap.get(cf.label) ?? '内容を入力...'}
                          className="w-full flex-1 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500 resize-y"
                        />
                        <div className="flex sm:flex-col gap-1 shrink-0 self-end sm:self-start">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => moveCustomField(index, -1)}
                            className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-300"
                            title="上へ移動"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === draft.profileData.customFields.length - 1}
                            onClick={() => moveCustomField(index, 1)}
                            className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-300"
                            title="下へ移動"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeCustomField(cf.id)}
                            className="p-1 rounded bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-300"
                            title="削除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 職員同士・LC登場キャラの関係性リンク編集 */}
              <div className="space-y-3 pt-4 border-t border-zinc-800">
                <div>
                  <h4 className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-sky-400" />
                    関係性リンク（他職員・セフィラ等のLC登場キャラ）
                  </h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    自支部・他支部の職員や、セフィラ・アンジェラ・管理人X等の公式キャラクターとリンクして相関図に表示できます。
                  </p>
                </div>

                {(draft.profileData.relationships ?? []).length > 0 && (
                  <div className="space-y-2">
                    {(draft.profileData.relationships ?? []).map((rel) => {
                      const target = employeeMap.get(rel.targetEmployeeId);
                      const npc = LC_OFFICIAL_CHARACTER_MAP[rel.targetEmployeeId];
                      const targetBranch = target ? branchMap.get(target.branchId) : null;
                      return (
                        <div
                          key={rel.id}
                          className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 text-xs space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-zinc-100">
                                {npc ? npc.name : target ? target.gameData.name : '（不明な相手）'}
                              </span>
                              {npc ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35">
                                  {npc.role}
                                </span>
                              ) : targetBranch ? (
                                <span className="text-[11px] text-zinc-500">({targetBranch.name})</span>
                              ) : null}
                              <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/35 text-[11px]">
                                自分→相手: {rel.label}
                              </span>
                              {rel.reverseLabel && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 text-[11px]">
                                  相手→自分: {rel.reverseLabel}
                                </span>
                              )}
                            </div>
                            {rel.note && <p className="text-zinc-400">{rel.note}</p>}
                            {rel.reverseNote && (
                              <p className="text-amber-200/80 text-[11px]">
                                相手からの印象: {rel.reverseNote}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeRelationship(rel.id)}
                            className="p-1 rounded bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 shrink-0"
                            title="関係リンクを削除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="rounded-xl bg-zinc-900/50 border border-zinc-800 p-3.5 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      value={newRelTargetId}
                      onChange={(e) => setNewRelTargetId(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    >
                      <option value="" className="bg-zinc-950">
                        リンク先の職員 / LC登場キャラを選択...
                      </option>
                      {otherEmployees.length > 0 && (
                        <optgroup label="登録済みの職員" className="bg-zinc-950 text-zinc-300">
                          {otherEmployees.map((other) => {
                            const b = branchMap.get(other.branchId);
                            return (
                              <option key={other.id} value={other.id} className="bg-zinc-950 text-zinc-100">
                                {other.gameData.name}（{b?.name ?? '支部未設定'}）
                              </option>
                            );
                          })}
                        </optgroup>
                      )}
                      <optgroup
                        label="Lobotomy Corporation 登場キャラクター（セフィラ等）"
                        className="bg-zinc-950 text-amber-300"
                      >
                        {LC_OFFICIAL_CHARACTERS.map((npc) => (
                          <option key={npc.id} value={npc.id} className="bg-zinc-950 text-zinc-100">
                            {npc.name}（{npc.role}）
                          </option>
                        ))}
                      </optgroup>
                    </select>

                    <input
                      type="text"
                      value={newRelLabel}
                      onChange={(e) => setNewRelLabel(e.target.value)}
                      placeholder="自分→相手の関係ラベル（例：同期、上司、尊敬）"
                      className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {RELATIONSHIP_PRESET_LABELS.map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => setNewRelLabel(lbl)}
                        className={`px-2 py-0.5 rounded text-[11px] border ${
                          newRelLabel === lbl
                            ? 'bg-sky-500/20 text-sky-200 border-sky-400'
                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={newRelNote}
                    onChange={(e) => setNewRelNote(e.target.value)}
                    placeholder="自分→相手のひとことメモ（任意）"
                    className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                  />

                  {/* LC公式キャラ選択時は逆方向（公式キャラ→自職員）も任意で入力可能 */}
                  {isOfficialCharacterId(newRelTargetId) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-zinc-800/80">
                      <input
                        type="text"
                        value={newRelReverseLabel}
                        onChange={(e) => setNewRelReverseLabel(e.target.value)}
                        placeholder="相手→自分の関係ラベル（任意：例）信頼する部下"
                        className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-amber-500/35 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
                      />
                      <input
                        type="text"
                        value={newRelReverseNote}
                        onChange={(e) => setNewRelReverseNote(e.target.value)}
                        placeholder="相手→自分のメモ（任意）"
                        className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-amber-500/35 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!newRelTargetId}
                      onClick={addRelationship}
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-zinc-950 font-bold text-xs shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> リンク追加
                    </button>
                  </div>
                </div>
              </div>

              {/* 備考 */}
              <div className="pt-2">
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">備考・フリーメモ</label>
                <textarea
                  rows={5}
                  value={draft.profileData.memo}
                  onChange={(e) => updateProfileData('memo', e.target.value)}
                  placeholder="経歴、エピソード、他職員との関係メモなど自由に記入してください..."
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:border-sky-500 resize-y"
                />
              </div>
            </div>
          )}

          {/* 下部保存ボタン（長いフォームでも押しやすいように） */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                if (isNew) {
                  onClose();
                } else {
                  setDraft(structuredClone(employee));
                  setIsEditing(false);
                }
              }}
              className="px-4 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm"
            >
              キャンセル
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm shadow-lg shadow-amber-500/15"
            >
              <Save className="w-4 h-4" />
              {saving ? '保存中...' : 'この内容で保存'}
            </button>
          </div>
        </div>
      )}

      {showShareModal && branch && (
        <ShareEmployeeModal
          employee={employee}
          branch={branch}
          onClose={() => setShowShareModal(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
