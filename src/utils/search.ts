import { DEPARTMENT_MAP, formatPlaythrough, LC_OFFICIAL_CHARACTER_MAP } from '../data/lcMaster';
import type { Branch, Employee, EmployeeFilterState } from '../types/models';

/** ひらがな→カタカナ、全角英数→半角、小文字化で検索表記ゆれを吸収 */
export function normalizeText(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .trim();
}

export function createDefaultFilter(): EmployeeFilterState {
  return {
    query: '',
    branchIds: [],
    ownership: 'all',
    departments: [],
    playthroughs: [],
    ranks: [],
    panicTypes: [],
    genders: [],
    tags: [],
    tagMatchMode: 'and',
    egoOrAbnormalityQuery: '',
    sortKey: 'updatedAt',
    sortOrder: 'desc',
  };
}

export function filterAndSortEmployees(
  employees: Employee[],
  branches: Branch[],
  filter: EmployeeFilterState
): Employee[] {
  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const queryNorm = normalizeText(filter.query);
  const egoQueryNorm = normalizeText(filter.egoOrAbnormalityQuery);

  const filtered = employees.filter((emp) => {
    const branch = branchMap.get(emp.branchId);

    if (filter.ownership !== 'all') {
      if (!branch || branch.ownership !== filter.ownership) return false;
    }

    if (filter.branchIds.length > 0 && !filter.branchIds.includes(emp.branchId)) {
      return false;
    }

    if (filter.departments.length > 0 && !filter.departments.includes(emp.gameData.department)) {
      return false;
    }

    if (filter.playthroughs.length > 0) {
      const ptText = formatPlaythrough(
        emp.gameData.playthrough ?? null,
        emp.gameData.playthroughLabel ?? ''
      );
      if (!ptText || !filter.playthroughs.includes(ptText)) return false;
    }

    if (filter.ranks.length > 0 && !filter.ranks.includes(emp.gameData.rank)) {
      return false;
    }

    if (filter.panicTypes.length > 0 && !filter.panicTypes.includes(emp.gameData.panicType)) {
      return false;
    }

    if (filter.genders.length > 0 && !filter.genders.includes(emp.profileData.gender)) {
      return false;
    }

    if (filter.tags.length > 0) {
      const empTags = emp.profileData.tags;
      if (filter.tagMatchMode === 'and') {
        if (!filter.tags.every((t) => empTags.includes(t))) return false;
      } else {
        if (!filter.tags.some((t) => empTags.includes(t))) return false;
      }
    }

    if (egoQueryNorm) {
      const egoTexts = [
        ...emp.gameData.egoWeapons.map((i) => i.name),
        ...emp.gameData.egoSuits.map((i) => i.name),
        ...emp.gameData.egoGifts.map((i) => i.name),
        ...emp.gameData.assignedAbnormalities.map((i) => i.name),
      ].map(normalizeText);
      if (!egoTexts.some((t) => t.includes(egoQueryNorm))) return false;
    }

    if (queryNorm) {
      const deptMeta = DEPARTMENT_MAP[emp.gameData.department];
      const searchable = [
        emp.gameData.name,
        emp.gameData.englishName,
        deptMeta?.name ?? '',
        emp.gameData.customDepartment,
        formatPlaythrough(emp.gameData.playthrough ?? null, emp.gameData.playthroughLabel ?? ''),
        branch?.name ?? '',
        branch?.manager ?? '',
        emp.profileData.personality,
        emp.profileData.role,
        emp.profileData.title,
        emp.profileData.memo,
        ...emp.profileData.tags,
        ...emp.profileData.customFields.flatMap((cf) => [cf.label, cf.value]),
        ...(emp.profileData.relationships ?? []).flatMap((r) => [
          r.label,
          r.note,
          r.reverseLabel ?? '',
          r.reverseNote ?? '',
          LC_OFFICIAL_CHARACTER_MAP[r.targetEmployeeId]?.name ?? '',
        ]),
        ...emp.gameData.egoWeapons.map((i) => i.name),
        ...emp.gameData.egoSuits.map((i) => i.name),
        ...emp.gameData.egoGifts.map((i) => i.name),
        ...emp.gameData.assignedAbnormalities.map((i) => i.name),
      ]
        .map(normalizeText)
        .join(' ');
      if (!searchable.includes(queryNorm)) return false;
    }

    return true;
  });

  const dir = filter.sortOrder === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    switch (filter.sortKey) {
      case 'name':
        return a.gameData.name.localeCompare(b.gameData.name, 'ja') * dir;
      case 'department': {
        const orderA = DEPARTMENT_MAP[a.gameData.department]?.order ?? 99;
        const orderB = DEPARTMENT_MAP[b.gameData.department]?.order ?? 99;
        if (orderA !== orderB) return (orderA - orderB) * dir;
        return a.gameData.name.localeCompare(b.gameData.name, 'ja');
      }
      case 'playthrough': {
        const pa = a.gameData.playthrough ?? null;
        const pb = b.gameData.playthrough ?? null;
        if (pa === null && pb === null) {
          return (a.gameData.playthroughLabel ?? '').localeCompare(b.gameData.playthroughLabel ?? '', 'ja') * dir;
        }
        if (pa === null) return 1;
        if (pb === null) return -1;
        if (pa !== pb) return (pa - pb) * dir;
        return a.gameData.name.localeCompare(b.gameData.name, 'ja');
      }
      case 'rank':
        if (a.gameData.rank !== b.gameData.rank) return (a.gameData.rank - b.gameData.rank) * dir;
        return a.gameData.name.localeCompare(b.gameData.name, 'ja');
      case 'age': {
        const va = a.profileData.ageValue;
        const vb = b.profileData.ageValue;
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return (va - vb) * dir;
      }
      case 'height': {
        const va = a.profileData.heightValue;
        const vb = b.profileData.heightValue;
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return (va - vb) * dir;
      }
      case 'birthday': {
        const ba = a.profileData.birthday;
        const bb = b.profileData.birthday;
        if (!ba && !bb) return 0;
        if (!ba) return 1;
        if (!bb) return -1;
        const numA = ba.month * 100 + ba.day;
        const numB = bb.month * 100 + bb.day;
        return (numA - numB) * dir;
      }
      case 'createdAt':
        return a.createdAt.localeCompare(b.createdAt) * dir;
      case 'updatedAt':
      default:
        return a.updatedAt.localeCompare(b.updatedAt) * dir;
    }
  });
}
