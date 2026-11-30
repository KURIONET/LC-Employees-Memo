import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Link2,
  Network,
  Plus,
  RotateCcw,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEPARTMENT_MAP,
  formatPlaythrough,
  getDepartmentDisplayName,
  isOfficialCharacterId,
  LC_OFFICIAL_CHARACTER_MAP,
  LC_OFFICIAL_CHARACTERS,
  RANK_LABELS,
  type LcOfficialCharacter,
} from '../data/lcMaster';
import type { Branch, Employee } from '../types/models';

interface RelationshipGraphPageProps {
  branches: Branch[];
  employees: Employee[];
  initialBranchId: string | null;
  onOpenEmployee: (employeeId: string) => void;
  onNotify: (message: string) => void;
}

type GraphNode =
  | {
      id: string;
      kind: 'employee';
      employee: Employee;
      isExternal: boolean;
    }
  | {
      id: string;
      kind: 'official';
      official: LcOfficialCharacter;
      isPinned: boolean;
    };

interface GraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  note: string;
  isReversePair: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface GroupBucket {
  key: string;
  label: string;
  color: string;
  bgTint: string;
  order: number;
  isExternal: boolean;
  showBox: boolean;
  nodes: GraphNode[];
}

const VIEW_W = 960;
const VIEW_H = 620;
const NODE_RADIUS = 34;

function getNodeName(node: GraphNode): string {
  return node.kind === 'official' ? node.official.name : node.employee.gameData.name;
}

function getNodeOrder(node: GraphNode): number {
  if (node.kind === 'official') {
    return node.official.department
      ? (DEPARTMENT_MAP[node.official.department]?.order ?? 50) - 0.1
      : 0;
  }
  return DEPARTMENT_MAP[node.employee.gameData.department]?.order ?? 99;
}

function buildGroupBuckets(nodes: GraphNode[]): GroupBucket[] {
  const map = new Map<string, GroupBucket>();

  for (const node of nodes) {
    if (node.kind === 'official') {
      if (node.official.department) {
        const dept = DEPARTMENT_MAP[node.official.department];
        const key = node.official.department;
        const existing = map.get(key) ?? {
          key,
          label: dept?.name || 'その他',
          color: dept?.color ?? node.official.color,
          bgTint: dept?.bgTint ?? node.official.bgTint,
          order: dept?.order ?? 99,
          isExternal: false,
          showBox: true,
          nodes: [],
        };
        existing.nodes.push(node);
        map.set(key, existing);
      } else {
        // 担当部門を持たない公式キャラ（アンジェラ・管理人X等）は枠に入れず独立配置
        const key = '__unassigned__';
        const existing = map.get(key) ?? {
          key,
          label: '',
          color: '#71717a',
          bgTint: 'transparent',
          order: 0,
          isExternal: false,
          showBox: false,
          nodes: [],
        };
        existing.nodes.push(node);
        map.set(key, existing);
      }
      continue;
    }

    if (node.isExternal) {
      const key = '__external__';
      const existing = map.get(key) ?? {
        key,
        label: '他支部交流',
        color: '#38bdf8',
        bgTint: 'rgba(56, 189, 248, 0.07)',
        order: 999,
        isExternal: true,
        showBox: true,
        nodes: [],
      };
      existing.nodes.push(node);
      map.set(key, existing);
    } else {
      const deptId = node.employee.gameData.department;
      const dept = DEPARTMENT_MAP[deptId];
      const customName =
        deptId === 'other' ? (node.employee.gameData.customDepartment ?? '').trim() : '';

      // 所属部門が「所属なし」/ 未設定 / 「その他」でカスタム部門名も空の場合は枠に入れない
      if (!dept || deptId === 'unassigned' || (deptId === 'other' && !customName)) {
        const key = '__unassigned__';
        const existing = map.get(key) ?? {
          key,
          label: '',
          color: '#71717a',
          bgTint: 'transparent',
          order: 998,
          isExternal: false,
          showBox: false,
          nodes: [],
        };
        existing.nodes.push(node);
        map.set(key, existing);
        continue;
      }

      const key = customName ? `other:${customName}` : deptId;
      const existing = map.get(key) ?? {
        key,
        label: customName || dept.name,
        color: dept.color,
        bgTint: dept.bgTint,
        order: dept.order,
        isExternal: false,
        showBox: true,
        nodes: [],
      };
      existing.nodes.push(node);
      map.set(key, existing);
    }
  }

  return [...map.values()].sort((a, b) => a.order - b.order);
}

function computeGroupedPositions(nodes: GraphNode[]): Record<string, Point> {
  const pos: Record<string, Point> = {};
  const buckets = buildGroupBuckets(nodes);
  if (buckets.length === 0) return pos;

  const cols = buckets.length <= 2 ? buckets.length : buckets.length <= 4 ? 2 : 3;
  const rows = Math.ceil(buckets.length / cols);
  const cellW = (VIEW_W - 100) / cols;
  const cellH = (VIEW_H - 90) / rows;

  buckets.forEach((bucket, bIdx) => {
    const col = bIdx % cols;
    const row = Math.floor(bIdx / cols);
    const cx = 50 + cellW * (col + 0.5);
    const cy = 50 + cellH * (row + 0.5);
    const mCount = bucket.nodes.length;

    if (mCount === 1) {
      pos[bucket.nodes[0].id] = { x: cx, y: cy };
    } else if (mCount === 2) {
      const dx = Math.min(104, cellW * 0.28);
      pos[bucket.nodes[0].id] = { x: cx - dx, y: cy };
      pos[bucket.nodes[1].id] = { x: cx + dx, y: cy };
    } else {
      const rx = Math.min(cellW * 0.32, 98);
      const ry = Math.min(cellH * 0.28, 74);
      bucket.nodes.forEach((n, idx) => {
        const angle = (idx / mCount) * Math.PI * 2 - Math.PI / 2;
        pos[n.id] = {
          x: cx + Math.cos(angle) * rx,
          y: cy + Math.sin(angle) * ry,
        };
      });
    }
  });

  return pos;
}

function computeInitialPositions(nodes: GraphNode[]): Record<string, Point> {
  const pos: Record<string, Point> = {};
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const count = nodes.length;

  if (count === 0) return pos;
  if (count === 1) {
    pos[nodes[0].id] = { x: cx, y: cy };
    return pos;
  }
  if (count === 2) {
    pos[nodes[0].id] = { x: cx - 190, y: cy };
    pos[nodes[1].id] = { x: cx + 190, y: cy };
    return pos;
  }

  const sorted = [...nodes].sort((a, b) => {
    const extA = a.kind === 'employee' && a.isExternal ? 1 : 0;
    const extB = b.kind === 'employee' && b.isExternal ? 1 : 0;
    if (extA !== extB) return extA - extB;
    const oa = getNodeOrder(a);
    const ob = getNodeOrder(b);
    if (oa !== ob) return oa - ob;
    return getNodeName(a).localeCompare(getNodeName(b), 'ja');
  });

  if (count <= 10) {
    const rx = Math.min(350, 175 + count * 22);
    const ry = Math.min(225, 130 + count * 14);
    sorted.forEach((n, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      pos[n.id] = {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      };
    });
  } else {
    const innerCount = Math.ceil(count / 2);
    const outerCount = count - innerCount;
    sorted.forEach((n, idx) => {
      if (idx < innerCount) {
        const angle = (idx / innerCount) * Math.PI * 2 - Math.PI / 2;
        pos[n.id] = {
          x: cx + Math.cos(angle) * 185,
          y: cy + Math.sin(angle) * 130,
        };
      } else {
        const oIdx = idx - innerCount;
        const angle = (oIdx / outerCount) * Math.PI * 2 - Math.PI / 2 + Math.PI / outerCount;
        pos[n.id] = {
          x: cx + Math.cos(angle) * 380,
          y: cy + Math.sin(angle) * 245,
        };
      }
    });
  }

  return pos;
}

export function RelationshipGraphPage({
  branches,
  employees,
  initialBranchId,
  onOpenEmployee,
  onNotify,
}: RelationshipGraphPageProps) {
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () => initialBranchId || branches[0]?.id || 'all'
  );
  const [selectedPlaythrough, setSelectedPlaythrough] = useState<string>('all');
  const [includeExternalLinks, setIncludeExternalLinks] = useState(true);
  const [includeOfficialChars, setIncludeOfficialChars] = useState(true);
  const [pinnedOfficialIds, setPinnedOfficialIds] = useState<string[]>([]);
  const [onlyConnected, setOnlyConnected] = useState(false);
  const [showDepartmentGroups, setShowDepartmentGroups] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [positions, setPositions] = useState<Record<string, Point>>({});

  const svgRef = useRef<SVGSVGElement>(null);
  const dragStateRef = useRef<{ nodeId: string; offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    if (initialBranchId) {
      setSelectedBranchId(initialBranchId);
    }
  }, [initialBranchId]);

  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const employeeMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const playthroughOptions = useMemo(() => {
    const base =
      selectedBranchId === 'all'
        ? employees
        : employees.filter((e) => e.branchId === selectedBranchId);
    const set = new Set<string>();
    for (const emp of base) {
      const pt = formatPlaythrough(
        emp.gameData.playthrough ?? null,
        emp.gameData.playthroughLabel ?? ''
      );
      if (pt) set.add(pt);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
  }, [employees, selectedBranchId]);

  // 表示するノード＆エッジを構築（職員 ＋ LC公式キャラクター）
  const { nodes, edges } = useMemo(() => {
    const primaryEmployees = employees.filter((emp) => {
      if (selectedBranchId !== 'all' && emp.branchId !== selectedBranchId) return false;
      if (selectedPlaythrough !== 'all') {
        const pt = formatPlaythrough(
          emp.gameData.playthrough ?? null,
          emp.gameData.playthroughLabel ?? ''
        );
        if (pt !== selectedPlaythrough) return false;
      }
      return true;
    });

    const primaryIds = new Set(primaryEmployees.map((e) => e.id));
    const nodeMap = new Map<string, GraphNode>(
      primaryEmployees.map((e) => [e.id, { id: e.id, kind: 'employee', employee: e, isExternal: false }])
    );

    // 1. 他支部職員への交流リンクノードを追加
    if (includeExternalLinks) {
      for (const emp of primaryEmployees) {
        for (const rel of emp.profileData.relationships ?? []) {
          if (!isOfficialCharacterId(rel.targetEmployeeId) && !primaryIds.has(rel.targetEmployeeId)) {
            const target = employeeMap.get(rel.targetEmployeeId);
            if (target && !nodeMap.has(target.id)) {
              nodeMap.set(target.id, {
                id: target.id,
                kind: 'employee',
                employee: target,
                isExternal: true,
              });
            }
          }
        }
      }
      for (const other of employees) {
        if (primaryIds.has(other.id)) continue;
        for (const rel of other.profileData.relationships ?? []) {
          if (primaryIds.has(rel.targetEmployeeId)) {
            if (!nodeMap.has(other.id)) {
              nodeMap.set(other.id, {
                id: other.id,
                kind: 'employee',
                employee: other,
                isExternal: true,
              });
            }
          }
        }
      }
    }

    // 2. LC登場キャラクター（セフィラ等）：リンクされているキャラ＋手動ピン留めキャラを追加
    if (includeOfficialChars) {
      for (const node of [...nodeMap.values()]) {
        if (node.kind !== 'employee') continue;
        for (const rel of node.employee.profileData.relationships ?? []) {
          if (isOfficialCharacterId(rel.targetEmployeeId)) {
            const npc = LC_OFFICIAL_CHARACTER_MAP[rel.targetEmployeeId];
            if (npc && !nodeMap.has(npc.id)) {
              nodeMap.set(npc.id, {
                id: npc.id,
                kind: 'official',
                official: npc,
                isPinned: pinnedOfficialIds.includes(npc.id),
              });
            }
          }
        }
      }

      for (const npcId of pinnedOfficialIds) {
        const npc = LC_OFFICIAL_CHARACTER_MAP[npcId];
        if (npc && !nodeMap.has(npc.id)) {
          nodeMap.set(npc.id, {
            id: npc.id,
            kind: 'official',
            official: npc,
            isPinned: true,
          });
        }
      }
    }

    // 3. エッジ収集（職員同士 ＋ 職員↔LC公式キャラの順方向＆逆方向）
    const rawEdges: { id: string; sourceId: string; targetId: string; label: string; note: string }[] = [];
    for (const node of nodeMap.values()) {
      if (node.kind !== 'employee') continue;
      for (const rel of node.employee.profileData.relationships ?? []) {
        if (!nodeMap.has(rel.targetEmployeeId) || rel.targetEmployeeId === node.id) continue;
        const targetNode = nodeMap.get(rel.targetEmployeeId)!;
        if (
          node.isExternal &&
          targetNode.kind === 'employee' &&
          targetNode.isExternal
        ) {
          continue;
        }
        rawEdges.push({
          id: `${node.id}->${rel.targetEmployeeId}-${rel.id}`,
          sourceId: node.id,
          targetId: rel.targetEmployeeId,
          label: rel.label,
          note: rel.note,
        });
        if (
          targetNode.kind === 'official' &&
          (rel.reverseLabel?.trim() || rel.reverseNote?.trim())
        ) {
          rawEdges.push({
            id: `${rel.targetEmployeeId}->${node.id}-${rel.id}-rev`,
            sourceId: rel.targetEmployeeId,
            targetId: node.id,
            label: rel.reverseLabel?.trim() || '関係',
            note: rel.reverseNote?.trim() || '',
          });
        }
      }
    }

    let finalNodes = [...nodeMap.values()];
    if (onlyConnected) {
      const connectedIds = new Set<string>();
      for (const e of rawEdges) {
        connectedIds.add(e.sourceId);
        connectedIds.add(e.targetId);
      }
      finalNodes = finalNodes.filter(
        (n) => connectedIds.has(n.id) || (n.kind === 'official' && n.isPinned)
      );
    }

    const pairKeySet = new Set(rawEdges.map((e) => `${e.sourceId}|${e.targetId}`));
    const finalEdges: GraphEdge[] = rawEdges.map((e) => ({
      ...e,
      isReversePair: pairKeySet.has(`${e.targetId}|${e.sourceId}`),
    }));

    return { nodes: finalNodes, edges: finalEdges };
  }, [
    employees,
    employeeMap,
    includeExternalLinks,
    includeOfficialChars,
    onlyConnected,
    pinnedOfficialIds,
    selectedBranchId,
    selectedPlaythrough,
  ]);

  const nodeMapById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const nodeSignature = nodes.map((n) => n.id).join(',');
  useEffect(() => {
    setPositions(
      showDepartmentGroups ? computeGroupedPositions(nodes) : computeInitialPositions(nodes)
    );
    setSelectedNodeId((prev) => (prev && nodes.some((n) => n.id === prev) ? prev : null));
  }, [nodeSignature, showDepartmentGroups]);

  function resetLayout() {
    setPositions(
      showDepartmentGroups ? computeGroupedPositions(nodes) : computeInitialPositions(nodes)
    );
    setZoom(1);
  }

  function addPinnedOfficial(npcId: string) {
    if (!npcId) return;
    setIncludeOfficialChars(true);
    setPinnedOfficialIds((prev) => (prev.includes(npcId) ? prev : [...prev, npcId]));
  }

  function removePinnedOfficial(npcId: string) {
    setPinnedOfficialIds((prev) => prev.filter((id) => id !== npcId));
  }

  // 部門グループ枠のバウンディングボックスを現在ノード位置からリアルタイム算出
  const groupBoxes = useMemo(() => {
    if (!showDepartmentGroups) return [];
    const buckets = buildGroupBuckets(nodes).filter((b) => b.showBox);
    return buckets
      .map((bucket) => {
        const pts = bucket.nodes
          .map((n) => positions[n.id])
          .filter((p): p is Point => Boolean(p));
        if (pts.length === 0) return null;
        const minX = Math.min(...pts.map((p) => p.x));
        const maxX = Math.max(...pts.map((p) => p.x));
        const minY = Math.min(...pts.map((p) => p.y));
        const maxY = Math.max(...pts.map((p) => p.y));
        const padX = 68;
        const padTop = 86;
        const padBottom = 64;
        const badgeText = `${bucket.label} (${bucket.nodes.length})`;
        const badgeW = Math.max(92, badgeText.length * 10.5 + 28);
        const rawW = maxX - minX + padX * 2;
        const finalW = Math.max(rawW, badgeW + 24);
        const centerX = (minX + maxX) / 2;
        return {
          ...bucket,
          badgeText,
          badgeW,
          x: centerX - finalW / 2,
          y: minY - padTop,
          width: finalW,
          height: maxY - minY + padTop + padBottom,
        };
      })
      .filter((b): b is NonNullable<typeof b> => Boolean(b));
  }, [nodes, positions, showDepartmentGroups]);

  function clientToSvgPoint(clientX: number, clientY: number): Point {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scaleX = VIEW_W / rect.width;
    const scaleY = VIEW_H / rect.height;
    const rawX = (clientX - rect.left) * scaleX;
    const rawY = (clientY - rect.top) * scaleY;
    return {
      x: (rawX - VIEW_W / 2) / zoom + VIEW_W / 2,
      y: (rawY - VIEW_H / 2) / zoom + VIEW_H / 2,
    };
  }

  function handleNodePointerDown(e: React.PointerEvent, nodeId: string) {
    e.stopPropagation();
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    const cur = positions[nodeId] ?? { x: VIEW_W / 2, y: VIEW_H / 2 };
    dragStateRef.current = {
      nodeId,
      offsetX: cur.x - pt.x,
      offsetY: cur.y - pt.y,
    };
    setSelectedNodeId(nodeId);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function handleSvgPointerMove(e: React.PointerEvent) {
    const drag = dragStateRef.current;
    if (!drag) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    const nextX = Math.max(48, Math.min(VIEW_W - 48, pt.x + drag.offsetX));
    const nextY = Math.max(48, Math.min(VIEW_H - 64, pt.y + drag.offsetY));
    setPositions((prev) => ({
      ...prev,
      [drag.nodeId]: { x: nextX, y: nextY },
    }));
  }

  function handleSvgPointerUp() {
    dragStateRef.current = null;
  }

  async function handleExportGraphPng() {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    try {
      const clone = svgEl.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', String(VIEW_W * 2));
      clone.setAttribute('height', String(VIEW_H * 2));
      const svgStr = new XMLSerializer().serializeToString(clone);
      const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('相関図のPNG変換に失敗しました'));
        img.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = VIEW_W * 2;
      canvas.height = VIEW_H * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas初期化失敗');
      ctx.fillStyle = '#0e0e13';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      const pngBlob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
      if (!pngBlob) throw new Error('PNG生成失敗');
      const dlUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      const bName =
        selectedBranchId === 'all'
          ? 'all-branches'
          : (branchMap.get(selectedBranchId)?.name ?? 'branch').replace(/[\\/:*?"<>|]/g, '_');
      a.href = dlUrl;
      a.download = `lc-relations-${bName}.png`;
      a.click();
      URL.revokeObjectURL(dlUrl);
      onNotify('相関図をPNG画像として保存しました');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '相関図の画像保存に失敗しました');
    }
  }

  const selectedNode = selectedNodeId ? nodeMapById.get(selectedNodeId) ?? null : null;

  const selectedPairs = useMemo(() => {
    if (!selectedNode) return [];
    const map = new Map<
      string,
      {
        targetNode: GraphNode;
        outgoing: { label: string; note: string }[];
        incoming: { label: string; note: string }[];
      }
    >();

    for (const e of edges) {
      if (e.sourceId === selectedNode.id) {
        const target = nodeMapById.get(e.targetId);
        if (!target) continue;
        const entry = map.get(target.id) ?? { targetNode: target, outgoing: [], incoming: [] };
        entry.outgoing.push({ label: e.label, note: e.note });
        map.set(target.id, entry);
      } else if (e.targetId === selectedNode.id) {
        const source = nodeMapById.get(e.sourceId);
        if (!source) continue;
        const entry = map.get(source.id) ?? { targetNode: source, outgoing: [], incoming: [] };
        entry.incoming.push({ label: e.label, note: e.note });
        map.set(source.id, entry);
      }
    }
    return [...map.values()];
  }, [edges, nodeMapById, selectedNode]);

  const highlightedNodeIds = useMemo(() => {
    if (!selectedNodeId) return null;
    const set = new Set<string>([selectedNodeId]);
    for (const e of edges) {
      if (e.sourceId === selectedNodeId) set.add(e.targetId);
      if (e.targetId === selectedNodeId) set.add(e.sourceId);
    }
    return set;
  }, [edges, selectedNodeId]);

  const availableOfficialToPin = LC_OFFICIAL_CHARACTERS.filter(
    (c) => !nodes.some((n) => n.id === c.id)
  );

  return (
    <div className="space-y-5">
      {/* ヘッダー */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif-jp text-2xl font-bold text-zinc-100 flex items-center gap-2.5">
            <Network className="w-6 h-6 text-amber-400" />
            支部内の相関図
          </h2>
          <p className="text-sm text-zinc-400 mt-1">
            自職員同士や、セフィラ・アンジェラ等のLC登場キャラクターとの相互関係をビジュアル図で確認できます。
          </p>
        </div>

        <button
          type="button"
          disabled={nodes.length === 0}
          onClick={() => void handleExportGraphPng()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold text-xs shrink-0"
        >
          <Download className="w-4 h-4" />
          相関図をPNG保存
        </button>
      </div>

      {/* コントロールバー */}
      <div className="rounded-xl bg-[#16161c] border border-zinc-800 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-zinc-400">表示支部</label>
            <select
              value={selectedBranchId}
              onChange={(e) => {
                setSelectedBranchId(e.target.value);
                setSelectedPlaythrough('all');
              }}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
            >
              <option value="all" className="bg-zinc-900">すべての支部</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id} className="bg-zinc-900">
                  {b.name} ({b.ownership === 'own' ? '自支部' : '他管理人'})
                </option>
              ))}
            </select>
          </div>

          {playthroughOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-zinc-400">周回</label>
              <select
                value={selectedPlaythrough}
                onChange={(e) => setSelectedPlaythrough(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
              >
                <option value="all" className="bg-zinc-900">全周回</option>
                {playthroughOptions.map((pt) => (
                  <option key={pt} value={pt} className="bg-zinc-900">{pt}</option>
                ))}
              </select>
            </div>
          )}

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeOfficialChars}
              onChange={(e) => setIncludeOfficialChars(e.target.checked)}
              className="accent-amber-500"
            />
            <span>LC登場キャラ（セフィラ等）</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeExternalLinks}
              onChange={(e) => setIncludeExternalLinks(e.target.checked)}
              className="accent-amber-500"
            />
            <span>他支部リンク</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyConnected}
              onChange={(e) => setOnlyConnected(e.target.checked)}
              className="accent-amber-500"
            />
            <span>関係ありのみ</span>
          </label>

          <label
            className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border cursor-pointer select-none transition-colors ${
              showDepartmentGroups
                ? 'bg-amber-500/15 text-amber-200 border-amber-500/45 font-bold'
                : 'bg-zinc-900/70 text-zinc-300 border-zinc-700/80 hover:border-zinc-600'
            }`}
            title="所属部門ごとに色分けされた枠で囲んで表示します（所属がないキャラクターは枠外に配置）"
          >
            <input
              type="checkbox"
              checked={showDepartmentGroups}
              onChange={(e) => setShowDepartmentGroups(e.target.checked)}
              className="accent-amber-500"
            />
            <span>部門グループ枠</span>
          </label>

          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300"
              title="縮小"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono-code text-[11px] text-zinc-400 w-11 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300"
              title="拡大"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetLayout}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-300 ml-1"
              title="配置とズームを初期状態に戻す"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 整列
            </button>
          </div>
        </div>

        {/* LC登場キャラ（セフィラ等）を図へ直接追加・ピン留め */}
        <div className="pt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[11px] font-bold text-amber-300/90 inline-flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" /> セフィラ・LCキャラを図に追加:
          </span>
          <select
            value=""
            onChange={(e) => addPinnedOfficial(e.target.value)}
            className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
          >
            <option value="" className="bg-zinc-900">
              追加するキャラクターを選択...
            </option>
            {availableOfficialToPin.map((c) => (
              <option key={c.id} value={c.id} className="bg-zinc-900">
                {c.name}（{c.role}）
              </option>
            ))}
          </select>

          {pinnedOfficialIds.map((npcId) => {
            const npc = LC_OFFICIAL_CHARACTER_MAP[npcId];
            if (!npc) return null;
            return (
              <span
                key={npcId}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border text-[11px] text-zinc-200"
                style={{ borderColor: `${npc.color}88` }}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: npc.color }} />
                {npc.name}
                <button
                  type="button"
                  onClick={() => removePinnedOfficial(npcId)}
                  className="text-zinc-400 hover:text-white"
                  aria-label={`${npc.name}を図から外す`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      </div>

      {/* メイン：相関図キャンバス ＋ インスペクター */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 items-start">
        <div className="rounded-2xl bg-[#111117] border border-zinc-800 overflow-hidden relative shadow-xl">
          {nodes.length === 0 ? (
            <div className="h-[460px] flex flex-col items-center justify-center text-center p-6">
              <Users className="w-10 h-10 text-zinc-600" />
              <p className="mt-3 text-sm text-zinc-300">表示できるキャラクターがいません。</p>
              <p className="mt-1 text-xs text-zinc-500">
                別の支部を選ぶか、「関係ありのみ」のチェックを外してください。
              </p>
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              className="w-full h-[460px] sm:h-[580px] select-none touch-none cursor-default"
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerLeave={handleSvgPointerUp}
              onClick={() => setSelectedNodeId(null)}
            >
              <defs>
                <pattern id="lc-graph-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path
                    d="M 32 0 L 0 0 0 32"
                    fill="none"
                    stroke="rgba(245, 158, 11, 0.05)"
                    strokeWidth="1"
                  />
                </pattern>
                <marker
                  id="arrow-sky"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#38bdf8" />
                </marker>
                <marker
                  id="arrow-amber"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#f59e0b" />
                </marker>
                <marker
                  id="arrow-muted"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#52525b" />
                </marker>

                {nodes.map((n) => (
                  <clipPath key={`clip-${n.id}`} id={`node-clip-${n.id}`}>
                    <circle cx="0" cy="0" r={NODE_RADIUS - 3} />
                  </clipPath>
                ))}
              </defs>

              <rect width={VIEW_W} height={VIEW_H} fill="#111117" />
              <rect width={VIEW_W} height={VIEW_H} fill="url(#lc-graph-grid)" />

              <g
                transform={`translate(${VIEW_W / 2}, ${VIEW_H / 2}) scale(${zoom}) translate(${-VIEW_W / 2}, ${-VIEW_H / 2})`}
              >
                {/* 部門グループ枠（所属ありグループのみ描画） */}
                {groupBoxes.map((box) => {
                  return (
                    <g key={`group-${box.key}`}>
                      <rect
                        x={box.x}
                        y={box.y}
                        width={box.width}
                        height={box.height}
                        rx={20}
                        fill={box.bgTint}
                        stroke={box.color}
                        strokeOpacity={box.isExternal ? 0.45 : 0.6}
                        strokeWidth={1.6}
                        strokeDasharray={box.isExternal ? '6 5' : undefined}
                      />
                      <g transform={`translate(${box.x + 12}, ${box.y + 10})`}>
                        <rect
                          x={0}
                          y={0}
                          width={box.badgeW}
                          height={22}
                          rx={11}
                          fill="#121219"
                          stroke={box.color}
                          strokeOpacity={0.75}
                          strokeWidth={1}
                        />
                        <circle cx={11} cy={11} r={3.5} fill={box.color} />
                        <text
                          x={20}
                          y={11}
                          dominantBaseline="central"
                          fill={box.color}
                          fontSize="10.5"
                          fontWeight="700"
                          fontFamily="'Noto Sans JP', sans-serif"
                        >
                          {box.badgeText}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* エッジ（関係線） */}
                {edges.map((edge) => {
                  const p1 = positions[edge.sourceId];
                  const p2 = positions[edge.targetId];
                  if (!p1 || !p2) return null;

                  const dx = p2.x - p1.x;
                  const dy = p2.y - p1.y;
                  const dist = Math.hypot(dx, dy) || 1;
                  const ux = dx / dist;
                  const uy = dy / dist;
                  const nx = -uy;
                  const ny = ux;

                  const isRelatedToSelection =
                    !selectedNodeId ||
                    edge.sourceId === selectedNodeId ||
                    edge.targetId === selectedNodeId;
                  const isOutgoingFromSelected = selectedNodeId === edge.sourceId;
                  const isIncomingToSelected = selectedNodeId === edge.targetId;

                  const strokeColor = !isRelatedToSelection
                    ? '#3f3f46'
                    : isIncomingToSelected
                      ? '#f59e0b'
                      : isOutgoingFromSelected
                        ? '#38bdf8'
                        : edge.isReversePair
                          ? edge.sourceId < edge.targetId
                            ? '#38bdf8'
                            : '#f59e0b'
                          : '#38bdf8';

                  const markerId = !isRelatedToSelection
                    ? 'url(#arrow-muted)'
                    : strokeColor === '#f59e0b'
                      ? 'url(#arrow-amber)'
                      : 'url(#arrow-sky)';

                  const padStart = NODE_RADIUS + 5;
                  const padEnd = NODE_RADIUS + 10;

                  let pathD = '';
                  let labelX = (p1.x + p2.x) / 2;
                  let labelY = (p1.y + p2.y) / 2;

                  if (edge.isReversePair) {
                    const curveOffset = Math.min(54, Math.max(30, dist * 0.18));
                    const ctrlX = (p1.x + p2.x) / 2 + nx * curveOffset;
                    const ctrlY = (p1.y + p2.y) / 2 + ny * curveOffset;

                    const sDx = ctrlX - p1.x;
                    const sDy = ctrlY - p1.y;
                    const sDist = Math.hypot(sDx, sDy) || 1;
                    const startX = p1.x + (sDx / sDist) * padStart;
                    const startY = p1.y + (sDy / sDist) * padStart;

                    const eDx = p2.x - ctrlX;
                    const eDy = p2.y - ctrlY;
                    const eDist = Math.hypot(eDx, eDy) || 1;
                    const endX = p2.x - (eDx / eDist) * padEnd;
                    const endY = p2.y - (eDy / eDist) * padEnd;

                    pathD = `M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`;
                    labelX = 0.25 * startX + 0.5 * ctrlX + 0.25 * endX;
                    labelY = 0.25 * startY + 0.5 * ctrlY + 0.25 * endY;
                  } else {
                    const startX = p1.x + ux * padStart;
                    const startY = p1.y + uy * padStart;
                    const endX = p2.x - ux * padEnd;
                    const endY = p2.y - uy * padEnd;
                    pathD = `M ${startX} ${startY} L ${endX} ${endY}`;
                  }

                  const labelW = Math.max(44, edge.label.length * 11 + 16);

                  return (
                    <g
                      key={edge.id}
                      opacity={isRelatedToSelection ? 1 : 0.22}
                      className="cursor-pointer transition-opacity"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setSelectedNodeId(edge.sourceId);
                      }}
                    >
                      <path
                        d={pathD}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={selectedNodeId && isRelatedToSelection ? 2.6 : 1.9}
                        markerEnd={markerId}
                      />
                      <g transform={`translate(${labelX}, ${labelY})`}>
                        <rect
                          x={-labelW / 2}
                          y={-11}
                          width={labelW}
                          height={22}
                          rx={11}
                          fill="#14141c"
                          stroke={strokeColor}
                          strokeWidth="1"
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#f4f4f5"
                          fontSize="10.5"
                          fontWeight="600"
                          fontFamily="'Noto Sans JP', sans-serif"
                        >
                          {edge.label}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* ノード（職員 ＆ LC登場キャラクター） */}
                {nodes.map((node) => {
                  const pt = positions[node.id];
                  if (!pt) return null;
                  const isSelected = selectedNodeId === node.id;
                  const isDimmed = highlightedNodeIds !== null && !highlightedNodeIds.has(node.id);

                  if (node.kind === 'official') {
                    const npc = node.official;
                    const hexR = NODE_RADIUS + 2;
                    const hexPoints = Array.from({ length: 6 }, (_, i) => {
                      const a = (Math.PI / 3) * i - Math.PI / 2;
                      return `${Math.cos(a) * hexR},${Math.sin(a) * hexR}`;
                    }).join(' ');

                    return (
                      <g
                        key={node.id}
                        transform={`translate(${pt.x}, ${pt.y})`}
                        opacity={isDimmed ? 0.28 : 1}
                        className="cursor-grab active:cursor-grabbing transition-opacity"
                        onPointerDown={(e) => handleNodePointerDown(e, node.id)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(node.id);
                        }}
                      >
                        {isSelected && (
                          <circle
                            cx="0"
                            cy="0"
                            r={NODE_RADIUS + 9}
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth="2.5"
                            opacity="0.9"
                          />
                        )}
                        {/* LC公式キャラ専用の六角形フレーム */}
                        <polygon
                          points={hexPoints}
                          fill="#171722"
                          stroke={npc.color}
                          strokeWidth={isSelected ? 3.5 : 2.4}
                        />
                        <circle cx="0" cy="0" r={NODE_RADIUS - 7} fill={npc.bgTint} />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={npc.color}
                          fontSize="22"
                          fontWeight="700"
                          fontFamily="'Noto Serif JP', serif"
                        >
                          {npc.name.slice(0, 1)}
                        </text>

                        {/* 上部 LC / SEPHIRAH バッジ */}
                        <g transform={`translate(0, ${-NODE_RADIUS - 6})`}>
                          <rect
                            x="-26"
                            y="-8"
                            width="52"
                            height="16"
                            rx="8"
                            fill="#0e0e13"
                            stroke={npc.color}
                            strokeWidth="1.2"
                          />
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill={npc.color}
                            fontSize="8.5"
                            fontWeight="700"
                            fontFamily="'JetBrains Mono', monospace"
                          >
                            {npc.category === 'sephirah' ? 'SEPHIRAH' : 'LC STAFF'}
                          </text>
                        </g>

                        {/* キャラ名・役職 */}
                        <g transform={`translate(0, ${NODE_RADIUS + 18})`}>
                          <text
                            textAnchor="middle"
                            fill="#fafafa"
                            fontSize="12.5"
                            fontWeight="700"
                            fontFamily="'Noto Sans JP', sans-serif"
                            stroke="#0e0e13"
                            strokeWidth="3.5"
                            paintOrder="stroke"
                          >
                            {npc.name}
                          </text>
                          <text
                            y="14"
                            textAnchor="middle"
                            fill={npc.color}
                            fontSize="9.5"
                            fontWeight="600"
                            fontFamily="'Noto Sans JP', sans-serif"
                            stroke="#0e0e13"
                            strokeWidth="3"
                            paintOrder="stroke"
                          >
                            {npc.englishName}
                          </text>
                        </g>
                      </g>
                    );
                  }

                  const emp = node.employee;
                  const dept = DEPARTMENT_MAP[emp.gameData.department];
                  const deptColor = dept?.color ?? '#f59e0b';
                  const ptText = formatPlaythrough(
                    emp.gameData.playthrough ?? null,
                    emp.gameData.playthroughLabel ?? ''
                  );
                  const branch = branchMap.get(emp.branchId);

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      opacity={isDimmed ? 0.28 : 1}
                      className="cursor-grab active:cursor-grabbing transition-opacity"
                      onPointerDown={(e) => handleNodePointerDown(e, node.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(node.id);
                      }}
                    >
                      {isSelected && (
                        <circle
                          cx="0"
                          cy="0"
                          r={NODE_RADIUS + 7}
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="2.5"
                          opacity="0.85"
                        />
                      )}

                      <circle
                        cx="0"
                        cy="0"
                        r={NODE_RADIUS}
                        fill="#181822"
                        stroke={deptColor}
                        strokeWidth={isSelected ? 3.5 : 2.5}
                        strokeDasharray={node.isExternal ? '5 4' : undefined}
                      />

                      {emp.profileData.avatarDataUrl ? (
                        <image
                          href={emp.profileData.avatarDataUrl}
                          x={-(NODE_RADIUS - 3)}
                          y={-(NODE_RADIUS - 3)}
                          width={(NODE_RADIUS - 3) * 2}
                          height={(NODE_RADIUS - 3) * 2}
                          preserveAspectRatio="xMidYMid slice"
                          clipPath={`url(#node-clip-${node.id})`}
                        />
                      ) : (
                        <>
                          <circle cx="0" cy="0" r={NODE_RADIUS - 3} fill={dept?.bgTint ?? '#27272a'} />
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill={deptColor}
                            fontSize="24"
                            fontWeight="700"
                            fontFamily="'Noto Serif JP', serif"
                          >
                            {(emp.gameData.name || '?').slice(0, 1)}
                          </text>
                        </>
                      )}

                      <g transform={`translate(${NODE_RADIUS - 6}, ${-NODE_RADIUS + 6})`}>
                        <circle r="11" fill="#0e0e13" stroke="#f59e0b" strokeWidth="1.2" />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#fcd34d"
                          fontSize="9.5"
                          fontWeight="700"
                          fontFamily="'JetBrains Mono', monospace"
                        >
                          {RANK_LABELS[emp.gameData.rank]}
                        </text>
                      </g>

                      <g transform={`translate(0, ${NODE_RADIUS + 18})`}>
                        <text
                          textAnchor="middle"
                          fill="#f4f4f5"
                          fontSize="12.5"
                          fontWeight="700"
                          fontFamily="'Noto Sans JP', sans-serif"
                          stroke="#0e0e13"
                          strokeWidth="3.5"
                          paintOrder="stroke"
                        >
                          {emp.gameData.name}
                        </text>
                        {(ptText || node.isExternal) && (
                          <text
                            y="15"
                            textAnchor="middle"
                            fill={node.isExternal ? '#7dd3fc' : '#fcd34d'}
                            fontSize="10"
                            fontWeight="500"
                            fontFamily="'Noto Sans JP', sans-serif"
                            stroke="#0e0e13"
                            strokeWidth="3"
                            paintOrder="stroke"
                          >
                            {node.isExternal ? `${branch?.name ?? '他支部'}` : ptText}
                          </text>
                        )}
                      </g>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}

          {/* 凡例 */}
          <div className="px-4 py-2.5 bg-zinc-950/80 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                表示中: ノード <strong className="font-mono-code text-zinc-200">{nodes.length}</strong> / 関係線{' '}
                <strong className="font-mono-code text-zinc-200">{edges.length}</strong> 本
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-sky-400 inline-block" />
                <span className="w-3 h-0.5 bg-amber-400 inline-block" />
                相互は2本カーブ
              </span>
              <span>六角形＝セフィラ等LCキャラ ／ 破線円＝他支部職員</span>
            </div>
            <span className="text-zinc-500">ドラッグで移動 / クリックで関係詳細</span>
          </div>
        </div>

        {/* 右サイド：選択ノードの相互関係インスペクター */}
        <aside className="rounded-2xl bg-[#16161d] border border-zinc-800 p-5 space-y-4">
          {!selectedNode ? (
            <div className="py-10 text-center space-y-2">
              <Link2 className="w-8 h-8 text-zinc-600 mx-auto" />
              <p className="text-sm font-bold text-zinc-300">キャラクターを選択</p>
              <p className="text-xs text-zinc-500 leading-relaxed">
                図上の職員やセフィラをクリックすると、双方の関係ラベルとメモがここに表示されます。
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-zinc-800 pb-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor:
                          selectedNode.kind === 'official'
                            ? selectedNode.official.color
                            : DEPARTMENT_MAP[selectedNode.employee.gameData.department]?.color,
                      }}
                    />
                    <h3 className="font-bold text-base text-zinc-100 truncate">
                      {getNodeName(selectedNode)}
                    </h3>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 truncate">
                    {selectedNode.kind === 'official'
                      ? selectedNode.official.role
                      : `${branchMap.get(selectedNode.employee.branchId)?.name ?? '支部未設定'} ／ ${getDepartmentDisplayName(
                          selectedNode.employee.gameData.department,
                          selectedNode.employee.gameData.customDepartment,
                          true
                        )}`}
                  </p>
                </div>

                {selectedNode.kind === 'employee' ? (
                  <button
                    type="button"
                    onClick={() => onOpenEmployee(selectedNode.employee.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-bold shrink-0"
                  >
                    詳細 <ExternalLink className="w-3 h-3" />
                  </button>
                ) : (
                  <span className="text-[10px] px-2 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40 font-bold shrink-0">
                    {selectedNode.official.category === 'sephirah' ? 'セフィラ' : 'LCキャラ'}
                  </span>
                )}
              </div>

              <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-0.5">
                <h4 className="text-xs font-bold text-zinc-400">
                  表示中の相互関係（{selectedPairs.length}名）
                </h4>

                {selectedPairs.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4 text-center bg-zinc-900/50 rounded-xl border border-zinc-800">
                    この図に表示されている他のキャラクターとの関係リンクはまだありません。
                  </p>
                ) : (
                  selectedPairs.map((pair) => {
                    const selfName = getNodeName(selectedNode);
                    const targetName = getNodeName(pair.targetNode);
                    return (
                      <div
                        key={pair.targetNode.id}
                        className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedNodeId(pair.targetNode.id)}
                            className="font-bold text-xs text-zinc-100 hover:text-amber-300 truncate text-left"
                          >
                            {targetName}
                          </button>
                          {pair.outgoing.length > 0 && pair.incoming.length > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 shrink-0">
                              相互
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] bg-zinc-950/70 rounded-lg px-2.5 py-1.5 border border-sky-500/20">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sky-300 font-bold">
                              {selfName} → {targetName}
                            </span>
                            {pair.outgoing.length > 0 ? (
                              pair.outgoing.map((r, i) => (
                                <span key={i} className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-200">
                                  {r.label}
                                </span>
                              ))
                            ) : (
                              <span className="text-zinc-600">未設定</span>
                            )}
                          </div>
                          {pair.outgoing.map(
                            (r, i) =>
                              r.note && (
                                <p key={i} className="text-zinc-300 mt-1 leading-relaxed">
                                  {r.note}
                                </p>
                              )
                          )}
                        </div>

                        <div className="text-[11px] bg-zinc-950/70 rounded-lg px-2.5 py-1.5 border border-amber-500/20">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-amber-300 font-bold">
                              {targetName} → {selfName}
                            </span>
                            {pair.incoming.length > 0 ? (
                              pair.incoming.map((r, i) => (
                                <span key={i} className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200">
                                  {r.label}
                                </span>
                              ))
                            ) : (
                              <span className="text-zinc-600">未設定</span>
                            )}
                          </div>
                          {pair.incoming.map(
                            (r, i) =>
                              r.note && (
                                <p key={i} className="text-zinc-300 mt-1 leading-relaxed">
                                  {r.note}
                                </p>
                              )
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
