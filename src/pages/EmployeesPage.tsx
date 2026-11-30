import { useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Filter,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Sword,
  Tag,
  Users,
} from 'lucide-react';
import {
  DEPARTMENT_MAP,
  DEPARTMENTS,
  formatPlaythrough,
  GENDER_LABELS,
  getDepartmentDisplayName,
  PANIC_MAP,
  PANIC_TYPES,
  RANK_LABELS,
} from '../data/lcMaster';
import type {
  Branch,
  DepartmentId,
  Employee,
  EmployeeFilterState,
  EmployeeRank,
  GenderType,
  PanicType,
  SortKey,
} from '../types/models';
import { createDefaultFilter, filterAndSortEmployees } from '../utils/search';
import { EgoItemPill } from '../components/RiskBadge';

interface EmployeesPageProps {
  branches: Branch[];
  employees: Employee[];
  filter: EmployeeFilterState;
  viewMode: 'grid' | 'list';
  onChangeFilter: (next: EmployeeFilterState) => void;
  onChangeViewMode: (mode: 'grid' | 'list') => void;
  onOpenEmployee: (employeeId: string) => void;
  onCreateEmployee: () => void;
}

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'updatedAt', label: '更新日時' },
  { value: 'createdAt', label: '登録日時' },
  { value: 'name', label: '名前' },
  { value: 'department', label: '所属部門（上層→下層）' },
  { value: 'playthrough', label: '支部内の周回' },
  { value: 'rank', label: '職員ランク' },
  { value: 'age', label: '年齢' },
  { value: 'height', label: '身長' },
  { value: 'birthday', label: '誕生日（月日）' },
];

function toggleItem<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function EmployeesPage({
  branches,
  employees,
  filter,
  viewMode,
  onChangeFilter,
  onChangeViewMode,
  onOpenEmployee,
  onCreateEmployee,
}: EmployeesPageProps) {
  const [showFilters, setShowFilters] = useState(false);

  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const emp of employees) {
      for (const tag of emp.profileData.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  }, [employees]);

  const allPlaythroughs = useMemo(() => {
    const set = new Set<string>();
    for (const emp of employees) {
      const pt = formatPlaythrough(
        emp.gameData.playthrough ?? null,
        emp.gameData.playthroughLabel ?? ''
      );
      if (pt) set.add(pt);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
  }, [employees]);

  const results = useMemo(
    () => filterAndSortEmployees(employees, branches, filter),
    [employees, branches, filter]
  );

  const activeFilterCount =
    (filter.ownership !== 'all' ? 1 : 0) +
    filter.branchIds.length +
    filter.departments.length +
    (filter.playthroughs?.length ?? 0) +
    filter.ranks.length +
    filter.panicTypes.length +
    filter.genders.length +
    filter.tags.length +
    (filter.egoOrAbnormalityQuery.trim() ? 1 : 0);

  function resetAllFilters() {
    onChangeFilter({
      ...createDefaultFilter(),
      sortKey: filter.sortKey,
      sortOrder: filter.sortOrder,
    });
  }

  return (
    <div className="space-y-5">
      {/* ヘッダー */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-jp text-2xl font-bold text-zinc-100">職員を管理</h2>
          <p className="text-sm text-zinc-400 mt-1">
            登録済み <span className="font-mono-code text-zinc-200">{employees.length}</span> 名中{' '}
            <span className="font-mono-code text-amber-300 font-bold">{results.length}</span> 名を表示
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateEmployee}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          職員を新規登録
        </button>
      </div>

      {/* 検索・ソート・表示切替バー */}
      <div className="rounded-xl bg-[#16161c] border border-zinc-800 p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          {/* キーワード検索 */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filter.query}
              onChange={(e) => onChangeFilter({ ...filter, query: e.target.value })}
              placeholder="名前・英語名・E.G.O.・幻想体・性格・タグ・カスタム項目を横断検索..."
              className="w-full pl-10 pr-4 py-2 rounded-lg bg-zinc-900 border border-zinc-700/80 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* フィルター開閉ボタン */}
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                showFilters || activeFilterCount > 0
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/45'
                  : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:bg-zinc-800'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              詳細フィルター
              {activeFilterCount > 0 && (
                <span className="font-mono-code px-1.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-bold">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {/* ソート選択 */}
            <div className="flex items-center rounded-lg bg-zinc-900 border border-zinc-700 overflow-hidden">
              <select
                value={filter.sortKey}
                onChange={(e) => onChangeFilter({ ...filter, sortKey: e.target.value as SortKey })}
                className="bg-transparent text-xs text-zinc-200 px-3 py-2 focus:outline-none"
                aria-label="ソート項目"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-zinc-900 text-zinc-100">
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  onChangeFilter({
                    ...filter,
                    sortOrder: filter.sortOrder === 'asc' ? 'desc' : 'asc',
                  })
                }
                className="px-2.5 py-2 border-l border-zinc-700 text-zinc-300 hover:text-amber-300 hover:bg-zinc-800"
                title={filter.sortOrder === 'asc' ? '昇順（クリックで降順）' : '降順（クリックで昇順）'}
              >
                {filter.sortOrder === 'asc' ? (
                  <ArrowUpNarrowWide className="w-4 h-4" />
                ) : (
                  <ArrowDownWideNarrow className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* 表示モード切替 */}
            <div className="flex items-center rounded-lg bg-zinc-900 border border-zinc-700 p-0.5">
              <button
                type="button"
                onClick={() => onChangeViewMode('grid')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'grid' ? 'bg-zinc-700 text-amber-300' : 'text-zinc-500 hover:text-zinc-200'
                }`}
                title="カード表示"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('list')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'list' ? 'bg-zinc-700 text-amber-300' : 'text-zinc-500 hover:text-zinc-200'
                }`}
                title="リスト表示"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* 折りたたみ詳細フィルター */}
        {showFilters && (
          <div className="pt-3 border-t border-zinc-800 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 支部区分 & 支部選択 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-300">所属支部</span>
                  <div className="flex gap-1">
                    {(
                      [
                        { id: 'all', label: '全て' },
                        { id: 'own', label: '自支部' },
                        { id: 'other', label: '他管理人' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeFilter({ ...filter, ownership: opt.id })}
                        className={`px-2 py-0.5 rounded text-[11px] border ${
                          filter.ownership === opt.id
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/45'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {branches.map((b) => {
                    const selected = filter.branchIds.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() =>
                          onChangeFilter({ ...filter, branchIds: toggleItem(filter.branchIds, b.id) })
                        }
                        className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                          selected
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700/80 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1.5"
                          style={{ backgroundColor: b.themeColor }}
                        />
                        {b.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* E.G.O. / 幻想体フィルター */}
              <div className="space-y-2">
                <span className="block text-xs font-bold text-zinc-300">E.G.O. / 担当幻想体で絞り込み</span>
                <input
                  type="text"
                  value={filter.egoOrAbnormalityQuery}
                  onChange={(e) =>
                    onChangeFilter({ ...filter, egoOrAbnormalityQuery: e.target.value })
                  }
                  placeholder="例）黄昏、崇高な誓い、絶望の騎士..."
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* 部門 */}
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-zinc-300">所属部門</span>
              <div className="flex flex-wrap gap-1.5">
                {DEPARTMENTS.map((dept) => {
                  const selected = filter.departments.includes(dept.id);
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() =>
                        onChangeFilter({
                          ...filter,
                          departments: toggleItem<DepartmentId>(filter.departments, dept.id),
                        })
                      }
                      className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                        selected
                          ? 'text-zinc-100 font-medium'
                          : 'bg-zinc-900 text-zinc-400 border-zinc-700/80 hover:text-zinc-200'
                      }`}
                      style={
                        selected
                          ? { backgroundColor: dept.bgTint, borderColor: dept.color }
                          : undefined
                      }
                    >
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-1.5"
                        style={{ backgroundColor: dept.color }}
                      />
                      {dept.shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 周回フィルター */}
            {allPlaythroughs.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-zinc-300">支部内の周回</span>
                <div className="flex flex-wrap gap-1.5">
                  {allPlaythroughs.map((pt) => {
                    const selected = (filter.playthroughs ?? []).includes(pt);
                    return (
                      <button
                        key={pt}
                        type="button"
                        onClick={() =>
                          onChangeFilter({
                            ...filter,
                            playthroughs: toggleItem(filter.playthroughs ?? [], pt),
                          })
                        }
                        className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                          selected
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400 font-bold'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700/80 hover:text-zinc-200'
                        }`}
                      >
                        {pt}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ランク・パニック性質・性別 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-zinc-300">職員ランク</span>
                <div className="flex flex-wrap gap-1.5">
                  {([1, 2, 3, 4, 5] as EmployeeRank[]).map((rank) => {
                    const selected = filter.ranks.includes(rank);
                    return (
                      <button
                        key={rank}
                        type="button"
                        onClick={() =>
                          onChangeFilter({ ...filter, ranks: toggleItem(filter.ranks, rank) })
                        }
                        className={`px-3 py-1 rounded-md font-mono-code text-xs border ${
                          selected
                            ? 'bg-amber-500/20 text-amber-300 border-amber-400 font-bold'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {RANK_LABELS[rank]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-zinc-300">パニック性質</span>
                <div className="flex flex-wrap gap-1.5">
                  {PANIC_TYPES.map((p) => {
                    const selected = filter.panicTypes.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          onChangeFilter({
                            ...filter,
                            panicTypes: toggleItem<PanicType>(filter.panicTypes, p.id),
                          })
                        }
                        className={`px-2.5 py-1 rounded-md text-xs border ${
                          selected
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-zinc-300">性別</span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(GENDER_LABELS) as GenderType[]).map((g) => {
                    const selected = filter.genders.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          onChangeFilter({ ...filter, genders: toggleItem(filter.genders, g) })
                        }
                        className={`px-2.5 py-1 rounded-md text-xs border ${
                          selected
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {GENDER_LABELS[g]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* タグ */}
            {allTags.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-300 inline-flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-amber-400" /> タグ
                  </span>
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-zinc-500">一致条件:</span>
                    {(['and', 'or'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangeFilter({ ...filter, tagMatchMode: mode })}
                        className={`px-2 py-0.5 rounded border uppercase font-mono-code ${
                          filter.tagMatchMode === mode
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/45'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allTags.map(([tag, count]) => {
                    const selected = filter.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          onChangeFilter({ ...filter, tags: toggleItem(filter.tags, tag) })
                        }
                        className={`px-2.5 py-1 rounded-full text-xs border ${
                          selected
                            ? 'bg-amber-500/25 text-amber-200 border-amber-400'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700/80 hover:text-zinc-200'
                        }`}
                      >
                        #{tag} <span className="text-[10px] opacity-70">({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-300"
              >
                <RotateCcw className="w-3.5 h-3.5" /> フィルターをリセット
              </button>
            </div>
          </div>
        )}

        {/* 選択中のタグ・条件チップ */}
        {(activeFilterCount > 0 || filter.query.trim()) && !showFilters && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
            <span className="text-zinc-500">絞り込み中:</span>
            {filter.branchIds.map((bid) => (
              <span key={bid} className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-200">
                支部: {branchMap.get(bid)?.name ?? '不明'}
              </span>
            ))}
            {filter.tags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onChangeFilter({ ...filter, tags: filter.tags.filter((x) => x !== t) })}
                className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-500/40"
              >
                #{t} ×
              </button>
            ))}
            <button
              type="button"
              onClick={resetAllFilters}
              className="ml-auto text-zinc-400 hover:text-amber-300 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> クリア
            </button>
          </div>
        )}
      </div>

      {/* 検索結果一覧 */}
      {results.length === 0 ? (
        <div className="rounded-xl bg-[#16161c] border border-zinc-800 p-12 text-center">
          <Users className="w-10 h-10 text-zinc-600 mx-auto" />
          <p className="mt-3 text-sm text-zinc-300">
            {employees.length === 0
              ? 'まだ職員が登録されていません。'
              : '条件に一致する職員が見つかりませんでした。'}
          </p>
          {employees.length > 0 && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-4 px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-medium"
            >
              検索条件をリセット
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {results.map((emp) => {
            const dept = DEPARTMENT_MAP[emp.gameData.department];
            const branch = branchMap.get(emp.branchId);
            const panic = PANIC_MAP[emp.gameData.panicType];
            const deptName = getDepartmentDisplayName(
              emp.gameData.department,
              emp.gameData.customDepartment,
              true
            );

            return (
              <div
                key={emp.id}
                onClick={() => onOpenEmployee(emp.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onOpenEmployee(emp.id);
                }}
                className="group cursor-pointer rounded-xl bg-[#16161c] hover:bg-[#1c1c25] border border-zinc-800 hover:border-amber-500/45 overflow-hidden transition-all flex flex-col shadow-sm"
              >
                {/* 上部：部門カラー帯 */}
                <div
                  className="px-4 py-1.5 flex items-center justify-between gap-2 text-[11px] border-b border-zinc-800/80"
                  style={{ backgroundColor: dept?.bgTint }}
                >
                  <span className="font-bold tracking-wide flex items-center gap-1.5 shrink-0" style={{ color: dept?.color }}>
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dept?.color }} />
                    {deptName}
                  </span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    {formatPlaythrough(
                      emp.gameData.playthrough ?? null,
                      emp.gameData.playthroughLabel ?? ''
                    ) && (
                      <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-zinc-950/75 text-amber-300 border border-amber-500/35 shrink-0">
                        {formatPlaythrough(
                          emp.gameData.playthrough ?? null,
                          emp.gameData.playthroughLabel ?? ''
                        )}
                      </span>
                    )}
                    <span className="text-zinc-300 truncate max-w-[140px]">
                      {branch?.name ?? '支部未設定'}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col gap-3">
                  {/* プロフィールヘッダー */}
                  <div className="flex items-start gap-3.5">
                    <div
                      className="w-16 h-16 rounded-lg shrink-0 overflow-hidden border border-zinc-700/90 flex items-center justify-center bg-zinc-900"
                      style={{ borderColor: `${dept?.color}66` }}
                    >
                      {emp.profileData.avatarDataUrl ? (
                        <img
                          src={emp.profileData.avatarDataUrl}
                          alt={emp.gameData.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="font-serif-jp font-bold text-2xl" style={{ color: dept?.color }}>
                          {(emp.gameData.name || '?').slice(0, 1)}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-base text-zinc-100 group-hover:text-amber-200 truncate transition-colors">
                          {emp.gameData.name || '名称未設定'}
                        </h3>
                        <span className="font-mono-code text-xs font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 shrink-0">
                          {RANK_LABELS[emp.gameData.rank]}
                        </span>
                      </div>
                      {emp.gameData.englishName && (
                        <p className="font-mono-code text-[11px] text-zinc-500 truncate">
                          {emp.gameData.englishName}
                        </p>
                      )}
                      {(emp.profileData.title || emp.profileData.role) && (
                        <p className="text-xs text-amber-300/80 truncate mt-1">
                          {[emp.profileData.title, emp.profileData.role].filter(Boolean).join(' ／ ')}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-zinc-400">
                        <span>
                          {emp.profileData.gender === 'other' && emp.profileData.customGender
                            ? emp.profileData.customGender
                            : GENDER_LABELS[emp.profileData.gender]}
                        </span>
                        {emp.gameData.panicType !== 'unset' && (
                          <span>
                            ・パニック:{' '}
                            <strong style={{ color: panic?.color }}>
                              {emp.gameData.panicType === 'other' && emp.gameData.customPanicType
                                ? emp.gameData.customPanicType
                                : panic?.label}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* E.G.O. 抜粋表示 */}
                  {(emp.gameData.egoWeapons.length > 0 || emp.gameData.egoSuits.length > 0) && (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-800/70">
                      {emp.gameData.egoWeapons.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Sword className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          {emp.gameData.egoWeapons.slice(0, 2).map((w, idx) => (
                            <EgoItemPill key={`${w.name}-${idx}`} item={w} compact />
                          ))}
                          {emp.gameData.egoWeapons.length > 2 && (
                            <span className="text-[11px] text-zinc-500">+{emp.gameData.egoWeapons.length - 2}</span>
                          )}
                        </div>
                      )}
                      {emp.gameData.egoSuits.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Shield className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                          {emp.gameData.egoSuits.slice(0, 2).map((s, idx) => (
                            <EgoItemPill key={`${s.name}-${idx}`} item={s} compact />
                          ))}
                          {emp.gameData.egoSuits.length > 2 && (
                            <span className="text-[11px] text-zinc-500">+{emp.gameData.egoSuits.length - 2}</span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* タグ */}
                  {emp.profileData.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1 mt-auto">
                      {emp.profileData.tags.slice(0, 5).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!filter.tags.includes(tag)) {
                              onChangeFilter({ ...filter, tags: [...filter.tags, tag] });
                            }
                          }}
                          className="px-2 py-0.5 rounded-full text-[11px] bg-zinc-800/90 hover:bg-amber-500/20 text-zinc-400 hover:text-amber-200 transition-colors"
                        >
                          #{tag}
                        </button>
                      ))}
                      {emp.profileData.tags.length > 5 && (
                        <span className="text-[11px] text-zinc-500 px-1">
                          +{emp.profileData.tags.length - 5}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* コンパクトリスト表示 */
        <div className="rounded-xl bg-[#16161c] border border-zinc-800 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] text-zinc-400 uppercase tracking-wider bg-zinc-900/50">
                <th className="py-3 px-4">職員名</th>
                <th className="py-3 px-3">支部</th>
                <th className="py-3 px-3">部門</th>
                <th className="py-3 px-3 text-center">ランク</th>
                <th className="py-3 px-3">E.G.O. (武器 / 防具)</th>
                <th className="py-3 px-4">タグ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-sm">
              {results.map((emp) => {
                const dept = DEPARTMENT_MAP[emp.gameData.department];
                const branch = branchMap.get(emp.branchId);
                return (
                  <tr
                    key={emp.id}
                    onClick={() => onOpenEmployee(emp.id)}
                    className="hover:bg-zinc-800/50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-md overflow-hidden border border-zinc-700 bg-zinc-900 flex items-center justify-center shrink-0">
                          {emp.profileData.avatarDataUrl ? (
                            <img
                              src={emp.profileData.avatarDataUrl}
                              alt={emp.gameData.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="font-serif-jp font-bold text-sm" style={{ color: dept?.color }}>
                              {(emp.gameData.name || '?').slice(0, 1)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-zinc-100">{emp.gameData.name || '名称未設定'}</div>
                          {emp.gameData.englishName && (
                            <div className="font-mono-code text-[11px] text-zinc-500">
                              {emp.gameData.englishName}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-300">
                      <div>{branch?.name ?? '-'}</div>
                      {formatPlaythrough(
                        emp.gameData.playthrough ?? null,
                        emp.gameData.playthroughLabel ?? ''
                      ) && (
                        <div className="text-[10px] text-amber-300/85 font-mono-code mt-0.5">
                          {formatPlaythrough(
                            emp.gameData.playthrough ?? null,
                            emp.gameData.playthroughLabel ?? ''
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <span className="inline-flex items-center gap-1.5" style={{ color: dept?.color }}>
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dept?.color }} />
                        {getDepartmentDisplayName(
                          emp.gameData.department,
                          emp.gameData.customDepartment,
                          true
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="font-mono-code text-xs font-bold px-2 py-0.5 rounded bg-zinc-800 text-amber-300">
                        {RANK_LABELS[emp.gameData.rank]}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-300">
                      {[
                        emp.gameData.egoWeapons[0]?.name,
                        emp.gameData.egoSuits[0]?.name,
                      ]
                        .filter(Boolean)
                        .join(' / ') || '-'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {emp.profileData.tags.slice(0, 3).map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded-full text-[11px] bg-zinc-800 text-zinc-400"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
