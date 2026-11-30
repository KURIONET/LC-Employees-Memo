import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_CUSTOM_FIELD_PRESETS } from './data/lcMaster';
import {
  createEmptyEmployee,
  createId,
  db,
  getOrInitSettings,
  seedSampleData,
} from './db/database';
import type {
  AppSettings,
  Employee,
  EmployeeFilterState,
  ExportBundle,
  PageId,
} from './types/models';
import { createDefaultFilter } from './utils/search';
import {
  clearShareHashFromLocation,
  decodeShareInput,
  extractShareHashFromLocation,
} from './utils/shareCodec';
import { Sidebar } from './components/Sidebar';
import { ShareReceiveModal } from './components/ShareReceiveModal';
import { HomePage } from './pages/HomePage';
import { BranchesPage } from './pages/BranchesPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { EmployeeDetailView } from './pages/EmployeeDetailView';
import { RelationshipGraphPage } from './pages/RelationshipGraphPage';
import { ImportExportPage } from './pages/ImportExportPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const branches = useLiveQuery(() => db.branches.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const settingsRecord = useLiveQuery(() => db.settings.get('default'), []);

  const [currentPage, setCurrentPage] = useState<PageId>('home');
  const [filter, setFilter] = useState<EmployeeFilterState>(createDefaultFilter);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [graphBranchId, setGraphBranchId] = useState<string | null>(null);
  const [activeEmployeeId, setActiveEmployeeId] = useState<string | null>(null);
  const [creatingEmployee, setCreatingEmployee] = useState<Employee | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [incomingShare, setIncomingShare] = useState<{
    bundle: ExportBundle;
    sourceLabel: string;
    defaultAsOtherBranch?: boolean;
    warnings?: string[];
  } | null>(null);

  useEffect(() => {
    void getOrInitSettings().then((s) => {
      setViewMode(s.defaultViewMode);
    });
  }, []);

  // 共有URL (#share=...) の自動検知＆プレビュー起動
  useEffect(() => {
    async function checkShareHash() {
      const hash = extractShareHashFromLocation();
      if (!hash) return;
      try {
        const bundle = await decodeShareInput(hash);
        setIncomingShare({ bundle, sourceLabel: '共有URLリンク' });
      } catch {
        setToast('共有URLの読み込みに失敗しました。リンクが途中で切れていないかご確認ください。');
        clearShareHashFromLocation();
      }
    }

    void checkShareHash();
    const onHashChange = () => void checkShareHash();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const settings: AppSettings = settingsRecord ?? {
    id: 'default',
    customPresetLabels: DEFAULT_CUSTOM_FIELD_PRESETS.map((p) => p.label),
    defaultViewMode: 'grid',
  };

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const emp of employees) {
      for (const t of emp.profileData.tags) set.add(t);
    }
    return [...set];
  }, [employees]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3600);
  }

  function handleNavigate(page: PageId) {
    setCurrentPage(page);
    setActiveEmployeeId(null);
    setCreatingEmployee(null);
  }

  async function handleStartCreateEmployee() {
    let targetBranchId = filter.branchIds[0] ?? branches[0]?.id;
    if (!targetBranchId) {
      const now = new Date().toISOString();
      targetBranchId = createId();
      await db.branches.add({
        id: targetBranchId,
        name: 'マイ支部',
        manager: 'X',
        ownership: 'own',
        themeColor: '#f59e0b',
        note: '',
        createdAt: now,
        updatedAt: now,
      });
      notify('初期支部「マイ支部」を自動作成しました（後から編集できます）');
    }
    setCurrentPage('employees');
    setActiveEmployeeId(null);
    setCreatingEmployee(createEmptyEmployee(targetBranchId));
  }

  function handleOpenEmployee(employeeId: string) {
    setCurrentPage('employees');
    setCreatingEmployee(null);
    setActiveEmployeeId(employeeId);
  }

  async function handleSaveEmployee(emp: Employee) {
    await db.employees.put(emp);
    setCreatingEmployee(null);
    setActiveEmployeeId(emp.id);
    notify(`職員「${emp.gameData.name}」を保存しました`);
  }

  async function handleDeleteEmployee(employeeId: string) {
    await db.employees.delete(employeeId);
    setActiveEmployeeId(null);
    setCreatingEmployee(null);
    notify('職員を削除しました');
  }

  async function handleDuplicateEmployee(emp: Employee) {
    const now = new Date().toISOString();
    const copy: Employee = {
      ...structuredClone(emp),
      id: createId(),
      gameData: {
        ...structuredClone(emp.gameData),
        name: `${emp.gameData.name} (コピー)`,
      },
      createdAt: now,
      updatedAt: now,
    };
    await db.employees.add(copy);
    setActiveEmployeeId(copy.id);
    notify(`「${emp.gameData.name}」を複製しました`);
  }

  async function handleSeedSample() {
    await seedSampleData();
    notify('サンプル支部・職員データ（3名）を投入しました');
  }

  async function handleUpdateSettings(next: AppSettings) {
    await db.settings.put(next);
    setViewMode(next.defaultViewMode);
  }

  const activeEmployee = activeEmployeeId
    ? employees.find((e) => e.id === activeEmployeeId) ?? null
    : null;

  return (
    <div className="min-h-screen bg-[#0e0e11] text-[#e8e6e1] lc-grid-bg flex flex-col md:flex-row">
      <Sidebar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        branchCount={branches.length}
        employeeCount={employees.length}
      />

      <main className="flex-1 min-w-0 pb-24 md:pb-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
          {currentPage === 'home' && (
            <HomePage
              branches={branches}
              employees={employees}
              onNavigate={handleNavigate}
              onOpenEmployee={handleOpenEmployee}
              onCreateEmployee={() => void handleStartCreateEmployee()}
              onSeedSample={handleSeedSample}
            />
          )}

          {currentPage === 'branches' && (
            <BranchesPage
              branches={branches}
              employees={employees}
              onFilterByBranch={(branchId) => {
                setFilter({ ...createDefaultFilter(), branchIds: [branchId] });
                setCurrentPage('employees');
              }}
              onOpenBranchGraph={(branchId) => {
                setGraphBranchId(branchId);
                setCurrentPage('relations');
              }}
              onNotify={notify}
            />
          )}

          {currentPage === 'employees' &&
            (creatingEmployee ? (
              <EmployeeDetailView
                key={creatingEmployee.id}
                employee={creatingEmployee}
                isNew
                branches={branches}
                allEmployees={employees}
                allTags={allTags}
                presetFieldLabels={settings.customPresetLabels}
                onSave={handleSaveEmployee}
                onDelete={handleDeleteEmployee}
                onDuplicate={handleDuplicateEmployee}
                onClose={() => setCreatingEmployee(null)}
                onClickTag={(tag) => {
                  setCreatingEmployee(null);
                  setFilter({ ...createDefaultFilter(), tags: [tag] });
                }}
                onOpenEmployee={handleOpenEmployee}
                onNotify={notify}
              />
            ) : activeEmployee ? (
              <EmployeeDetailView
                key={activeEmployee.id}
                employee={activeEmployee}
                isNew={false}
                branches={branches}
                allEmployees={employees}
                allTags={allTags}
                presetFieldLabels={settings.customPresetLabels}
                onSave={handleSaveEmployee}
                onDelete={handleDeleteEmployee}
                onDuplicate={handleDuplicateEmployee}
                onClose={() => setActiveEmployeeId(null)}
                onClickTag={(tag) => {
                  setActiveEmployeeId(null);
                  setFilter({ ...createDefaultFilter(), tags: [tag] });
                }}
                onOpenEmployee={handleOpenEmployee}
                onNotify={notify}
              />
            ) : (
              <EmployeesPage
                branches={branches}
                employees={employees}
                filter={filter}
                viewMode={viewMode}
                onChangeFilter={setFilter}
                onChangeViewMode={setViewMode}
                onOpenEmployee={handleOpenEmployee}
                onCreateEmployee={() => void handleStartCreateEmployee()}
              />
            ))}

          {currentPage === 'relations' && (
            <RelationshipGraphPage
              branches={branches}
              employees={employees}
              initialBranchId={graphBranchId}
              onOpenEmployee={handleOpenEmployee}
              onNotify={notify}
            />
          )}

          {currentPage === 'io' && (
            <ImportExportPage
              branches={branches}
              employees={employees}
              onNotify={notify}
              onOpenReceiveModal={(bundle, sourceLabel, options) =>
                setIncomingShare({
                  bundle,
                  sourceLabel,
                  defaultAsOtherBranch: options?.defaultAsOtherBranch,
                  warnings: options?.warnings,
                })
              }
            />
          )}

          {currentPage === 'settings' && (
            <SettingsPage
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onSeedSample={handleSeedSample}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      {/* 共有URL / 共有データ 受信プレビューモーダル */}
      {incomingShare && (
        <ShareReceiveModal
          bundle={incomingShare.bundle}
          sourceLabel={incomingShare.sourceLabel}
          defaultAsOtherBranch={incomingShare.defaultAsOtherBranch}
          warnings={incomingShare.warnings}
          onClose={() => {
            setIncomingShare(null);
            clearShareHashFromLocation();
          }}
          onImported={(res) => {
            setIncomingShare(null);
            clearShareHashFromLocation();
            notify(
              `共有データを取り込みました（支部 ${res.branchesCount}件 / 職員 ${res.employeesCount}名）`
            );
            if (res.firstBranchId) {
              setFilter({ ...createDefaultFilter(), branchIds: [res.firstBranchId] });
              setActiveEmployeeId(null);
              setCreatingEmployee(null);
              setCurrentPage('employees');
            }
          }}
        />
      )}

      {/* トースト通知 */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 px-4 py-3 rounded-xl bg-[#1c1c26] border border-amber-500/50 text-xs sm:text-sm text-amber-100 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
