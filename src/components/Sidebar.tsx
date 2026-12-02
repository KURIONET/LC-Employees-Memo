import { Building2, Download, Home, Network, Settings, Users } from 'lucide-react';
import type { PageId } from '../types/models';

interface SidebarProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  branchCount: number;
  employeeCount: number;
}

const NAV_ITEMS: { id: PageId; label: string; shortLabel: string; icon: typeof Home }[] = [
  { id: 'home', label: 'ホーム', shortLabel: 'ホーム', icon: Home },
  { id: 'branches', label: '支部を管理', shortLabel: '支部', icon: Building2 },
  { id: 'employees', label: '職員を管理', shortLabel: '職員', icon: Users },
  { id: 'relations', label: '相関図', shortLabel: '相関図', icon: Network },
  { id: 'io', label: '読み込み / 書き出し', shortLabel: '入出力', icon: Download },
  { id: 'settings', label: '設定', shortLabel: '設定', icon: Settings },
];

export function Sidebar({ currentPage, onNavigate, branchCount, employeeCount }: SidebarProps) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 bg-[#131318] border-r border-zinc-800/90 min-h-screen sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-md bg-amber-500/15 border border-amber-500/50 flex items-center justify-center font-mono-code font-bold text-amber-400 text-sm tracking-tight">
              LC
            </div>
            <div>
              <h1 className="font-serif-jp text-base font-bold text-zinc-100 tracking-wide leading-tight">
                LC 職員名簿
              </h1>
              <p className="text-[11px] font-mono-code text-amber-500/80 tracking-wider uppercase">
                Employee Registry
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentPage === item.id;
            const badge =
              item.id === 'branches' ? branchCount : item.id === 'employees' ? employeeCount : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  active
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${active ? 'text-amber-400' : 'text-zinc-500'}`} />
                  <span>{item.label}</span>
                </span>
                {badge !== null && (
                  <span
                    className={`font-mono-code text-xs px-2 py-0.5 rounded-full ${
                      active ? 'bg-amber-500/20 text-amber-300' : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3.5 border-t border-zinc-800/80 text-[11px] text-zinc-500">
          <div className="flex items-center justify-between">
            <span>ローカル端末保存</span>
            <span className="font-mono-code text-emerald-400/90">● IndexedDB</span>
          </div>
          <p className="mt-1 text-[10px] text-zinc-500 flex items-center justify-between gap-2">
            <span>非公式二次創作支援ツール</span>
            <span className="font-mono-code text-zinc-400">v{__APP_VERSION__}</span>
          </p>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#131318]/95 backdrop-blur border-t border-zinc-800 flex items-center justify-around px-1 py-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = currentPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center px-2 py-1 rounded-md min-w-[58px] transition-colors ${
                active ? 'text-amber-400' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 font-medium">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
