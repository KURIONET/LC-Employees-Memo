import { ArrowRight, Building2, Plus, Sparkles, Tag, Users } from 'lucide-react';
import { DEPARTMENT_MAP, getDepartmentDisplayName, RANK_LABELS } from '../data/lcMaster';
import type { Branch, Employee, PageId } from '../types/models';

interface HomePageProps {
  branches: Branch[];
  employees: Employee[];
  onNavigate: (page: PageId) => void;
  onOpenEmployee: (employeeId: string) => void;
  onCreateEmployee: () => void;
  onSeedSample: () => Promise<void>;
}

export function HomePage({
  branches,
  employees,
  onNavigate,
  onOpenEmployee,
  onCreateEmployee,
  onSeedSample,
}: HomePageProps) {
  const ownBranches = branches.filter((b) => b.ownership === 'own');
  const otherBranches = branches.filter((b) => b.ownership === 'other');
  const branchMap = new Map(branches.map((b) => [b.id, b]));

  const recentEmployees = [...employees]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6);

  const uniqueTags = new Set(employees.flatMap((e) => e.profileData.tags));

  return (
    <div className="space-y-8">
      {/* Hero Banner (既存Unity Title.unityのコンセプトを継承) */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#191820] via-[#14141a] to-[#1a1510] border border-amber-500/25 p-6 md:p-8 shadow-xl">
        <div className="absolute -right-10 -top-10 w-52 h-52 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <p className="font-mono-code text-xs tracking-[0.25em] text-amber-400/90 uppercase">
              Lobotomy Corporation — Fan Database Terminal
            </p>
            <h2 className="mt-2 font-serif-jp text-2xl md:text-3xl font-bold text-zinc-100 tracking-wide">
              職員名簿 <span className="text-base md:text-lg font-normal text-zinc-400">in Lobotomy Corporation</span>
            </h2>
            <p className="mt-2 text-amber-200/85 text-sm md:text-base font-medium">
              ようこそ、管理人。
            </p>
            <p className="mt-2 text-xs md:text-sm text-zinc-400 max-w-2xl leading-relaxed">
              自支部や交流先支部の「自職員」の記録を、公式準拠データ（部門・ランク・E.G.O.等）と創作設定に分けて整理・検索できるデータベースです。入力内容は端末内に自動保存されます。
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={onCreateEmployee}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition-colors shadow-lg shadow-amber-500/15"
            >
              <Plus className="w-4 h-4" />
              職員を登録
            </button>
            <button
              type="button"
              onClick={() => onNavigate('branches')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-medium text-sm border border-zinc-700 transition-colors"
            >
              <Building2 className="w-4 h-4 text-amber-400" />
              支部を管理
            </button>
          </div>
        </div>
      </section>

      {/* 空状態：サンプルデータ投入の案内 */}
      {branches.length === 0 && employees.length === 0 && (
        <section className="rounded-xl bg-[#16161d] border border-dashed border-amber-500/40 p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-amber-500/15 text-amber-400 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-zinc-100">はじめてのご利用ですか？</h3>
              <p className="text-sm text-zinc-400 mt-1">
                「支部を管理」からご自身の支部を作成して始めるか、動作イメージを確認するためにサンプル支部・職員（3名）を一括投入できます。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSeedSample()}
            className="px-4 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-sm font-medium shrink-0 transition-colors"
          >
            サンプルデータを入れて試す
          </button>
        </section>
      )}

      {/* 統計カード */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('branches')}
          className="text-left rounded-xl bg-[#16161c] hover:bg-[#1a1a22] border border-zinc-800 p-5 transition-colors group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">登録支部数</span>
            <Building2 className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 font-mono-code text-3xl font-bold text-zinc-100">{branches.length}</div>
          <p className="mt-1.5 text-xs text-zinc-500">
            自支部 {ownBranches.length} / 他管理人支部 {otherBranches.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('employees')}
          className="text-left rounded-xl bg-[#16161c] hover:bg-[#1a1a22] border border-zinc-800 p-5 transition-colors group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">登録職員数</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono-code text-3xl font-bold text-zinc-100">{employees.length}</div>
          <p className="mt-1.5 text-xs text-zinc-500 flex items-center gap-1 group-hover:text-amber-300 transition-colors">
            名簿を検索・閲覧する <ArrowRight className="w-3.5 h-3.5" />
          </p>
        </button>

        <div className="rounded-xl bg-[#16161c] border border-zinc-800 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">使用中のタグ種類</span>
            <Tag className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-mono-code text-3xl font-bold text-zinc-100">{uniqueTags.size}</div>
          <p className="mt-1.5 text-xs text-zinc-500">職員の特徴・関係性タグ</p>
        </div>
      </section>

      {/* 最近更新した職員 */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-zinc-200 tracking-wide">最近更新された職員</h3>
          {employees.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('employees')}
              className="text-xs text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
            >
              すべて見る <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentEmployees.length === 0 ? (
          <div className="rounded-xl bg-[#16161c] border border-zinc-800 p-8 text-center text-sm text-zinc-500">
            まだ職員が登録されていません。「職員を登録」ボタンから追加してください。
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {recentEmployees.map((emp) => {
              const dept = DEPARTMENT_MAP[emp.gameData.department];
              const branch = branchMap.get(emp.branchId);
              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => onOpenEmployee(emp.id)}
                  className="text-left rounded-xl bg-[#16161c] hover:bg-[#1c1c25] border border-zinc-800 hover:border-zinc-700 overflow-hidden transition-all flex"
                >
                  <div className="w-1.5 shrink-0" style={{ backgroundColor: dept?.color ?? '#71717a' }} />
                  <div className="p-4 flex items-center gap-3.5 min-w-0 flex-1">
                    <div
                      className="w-12 h-12 rounded-lg shrink-0 overflow-hidden border border-zinc-700/80 flex items-center justify-center bg-zinc-900"
                      style={{ backgroundColor: dept?.bgTint }}
                    >
                      {emp.profileData.avatarDataUrl ? (
                        <img
                          src={emp.profileData.avatarDataUrl}
                          alt={emp.gameData.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="font-serif-jp font-bold text-lg" style={{ color: dept?.color }}>
                          {(emp.gameData.name || '?').slice(0, 1)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-zinc-100 truncate">{emp.gameData.name || '名称未設定'}</span>
                        <span className="font-mono-code text-[11px] px-1.5 py-0.5 rounded bg-zinc-800 text-amber-300 shrink-0">
                          Rank {RANK_LABELS[emp.gameData.rank]}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {branch?.name ?? '支部未設定'} ／ {getDepartmentDisplayName(emp.gameData.department, emp.gameData.customDepartment, true)}
                      </p>
                      {emp.gameData.egoWeapons[0] && (
                        <p className="text-[11px] text-zinc-500 truncate mt-1">
                          E.G.O.: {emp.gameData.egoWeapons[0].name}
                          {emp.gameData.egoSuits[0] ? ` / ${emp.gameData.egoSuits[0].name}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
