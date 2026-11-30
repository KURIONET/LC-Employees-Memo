import {
  DEPARTMENT_MAP,
  formatPlaythrough,
  GENDER_LABELS,
  getDepartmentDisplayName,
  PANIC_MAP,
  RANK_LABELS,
  RISK_LEVEL_META,
} from '../data/lcMaster';
import type { Branch, Employee, MasterOrCustomItem } from '../types/models';
import { embedBundleIntoPng } from './pngMetadata';
import { buildShareBundle } from './shareCodec';

const CARD_W = 1200;
const CARD_H = 675;

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
) {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  ctx.fillText(`${s}…`, x, y);
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const paragraphs = text.replace(/\r/g, '').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    let current = '';
    for (const ch of para) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = test;
      }
    }
    if (lines.length >= maxLines) break;
    if (current) lines.push(current);
    if (lines.length >= maxLines) break;
  }

  lines.slice(0, maxLines).forEach((line, idx) => {
    const isLast = idx === maxLines - 1 && lines.length >= maxLines;
    if (isLast) {
      drawTruncatedText(ctx, line, x, y + idx * lineHeight, maxWidth);
    } else {
      ctx.fillText(line, x, y + idx * lineHeight);
    }
  });

  return Math.min(lines.length, maxLines);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('サムネイル画像の読み込みに失敗しました。'));
    img.src = src;
  });
}

function drawEgoRow(
  ctx: CanvasRenderingContext2D,
  label: string,
  items: MasterOrCustomItem[],
  x: number,
  y: number,
  maxWidth: number
) {
  ctx.font = '700 13px "Noto Sans JP", sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText(label, x, y + 15);

  let cx = x + 94;
  const maxX = x + maxWidth;

  if (items.length === 0) {
    ctx.font = '400 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#52525b';
    ctx.fillText('未登録', cx, y + 15);
    return;
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const risk = item.riskLevel ? RISK_LEVEL_META[item.riskLevel] : null;
    const badgeText = risk ? `${risk.label} ` : item.isCustom ? '独自 ' : '';
    const fullText = `${badgeText}${item.name}`;

    ctx.font = '600 13px "Noto Sans JP", sans-serif';
    const textW = ctx.measureText(fullText).width;
    const pillW = Math.min(textW + 18, maxX - cx);

    if (pillW < 48) {
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#a1a1aa';
      ctx.fillText(`+${items.length - i}`, cx, y + 15);
      break;
    }

    roundRectPath(ctx, cx, y, pillW, 24, 5);
    ctx.fillStyle = risk ? risk.bg : 'rgba(63, 63, 70, 0.55)';
    ctx.fill();
    ctx.strokeStyle = risk ? risk.border : 'rgba(113, 113, 122, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    let tx = cx + 8;
    if (risk) {
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillStyle = risk.color;
      ctx.fillText(risk.label, tx, y + 16);
      tx += ctx.measureText(`${risk.label} `).width;
    } else if (item.isCustom) {
      ctx.font = '700 11px "Noto Sans JP", sans-serif';
      ctx.fillStyle = '#fcd34d';
      ctx.fillText('独自', tx, y + 16);
      tx += ctx.measureText('独自 ').width;
    }

    ctx.font = '500 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#f4f4f5';
    drawTruncatedText(ctx, item.name, tx, y + 16, cx + pillW - tx - 6);

    cx += pillW + 8;
    if (cx > maxX - 30 && i < items.length - 1) {
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#a1a1aa';
      ctx.fillText(`+${items.length - i - 1}`, cx, y + 16);
      break;
    }
  }
}

/**
 * 職員プロフィールカード(1200x675 PNG)を生成し、
 * tEXt チャンクに職員＋所属支部のJSONデータを埋め込んで返す
 */
export async function generateEmployeeCardPng(
  employee: Employee,
  branch: Branch,
  options: { embedData?: boolean } = {}
): Promise<Blob> {
  const { embedData = true } = options;

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvasコンテキストを初期化できませんでした。');
  }

  const dept = DEPARTMENT_MAP[employee.gameData.department];
  const deptColor = dept?.color ?? '#f59e0b';
  const deptName = getDepartmentDisplayName(
    employee.gameData.department,
    employee.gameData.customDepartment
  );
  const panic = PANIC_MAP[employee.gameData.panicType];
  const displayPanic =
    employee.gameData.panicType === 'other' && employee.gameData.customPanicType
      ? employee.gameData.customPanicType
      : panic?.label ?? '未設定';
  const displayGender =
    employee.profileData.gender === 'other' && employee.profileData.customGender
      ? employee.profileData.customGender
      : GENDER_LABELS[employee.profileData.gender];
  const displayAge =
    employee.profileData.ageDisplay ||
    (employee.profileData.ageValue !== null ? `${employee.profileData.ageValue}歳` : '-');
  const displayHeight =
    employee.profileData.heightDisplay ||
    (employee.profileData.heightValue !== null ? `${employee.profileData.heightValue} cm` : '-');
  const displayBirthday = employee.profileData.birthday
    ? `${employee.profileData.birthday.month}月${employee.profileData.birthday.day}日`
    : '-';

  // 1. 背景＆微細グリッド
  ctx.fillStyle = '#0e0e12';
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.045)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < CARD_W; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, CARD_H);
    ctx.stroke();
  }
  for (let gy = 0; gy < CARD_H; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(CARD_W, gy);
    ctx.stroke();
  }

  // 外枠
  roundRectPath(ctx, 16, 16, CARD_W - 32, CARD_H - 32, 16);
  ctx.fillStyle = '#15151c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2. 上部部門カラーヘッダー
  ctx.save();
  roundRectPath(ctx, 16, 16, CARD_W - 32, 56, 16);
  ctx.clip();
  ctx.fillStyle = dept?.bgTint ?? 'rgba(245, 158, 11, 0.16)';
  ctx.fillRect(16, 16, CARD_W - 32, 56);
  ctx.fillStyle = deptColor;
  ctx.fillRect(16, 16, 8, 56);
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(16, 72);
  ctx.lineTo(CARD_W - 16, 72);
  ctx.strokeStyle = `${deptColor}55`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 部門名・支部名
  ctx.font = '700 18px "Noto Sans JP", sans-serif';
  ctx.fillStyle = deptColor;
  ctx.fillText(deptName, 40, 51);
  const deptNameW = ctx.measureText(deptName).width;

  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(228, 228, 231, 0.65)';
  ctx.fillText((dept?.englishName ?? '').toUpperCase(), 52 + deptNameW, 50);

  const playthroughText = formatPlaythrough(
    employee.gameData.playthrough ?? null,
    employee.gameData.playthroughLabel ?? ''
  );
  const branchText = `${branch.name}${playthroughText ? ` [${playthroughText}]` : ''}${branch.manager ? `  /  管理人: ${branch.manager}` : ''}`;
  ctx.font = '600 15px "Noto Sans JP", sans-serif';
  ctx.fillStyle = '#e4e4e7';
  const branchW = ctx.measureText(branchText).width;
  ctx.fillText(branchText, CARD_W - 40 - Math.min(branchW, 520), 50);

  // 3. 左カラム（ポートレート＋基本スペック）
  const leftX = 40;
  const portraitSize = 264;
  const portraitY = 96;

  roundRectPath(ctx, leftX, portraitY, portraitSize, portraitSize, 14);
  ctx.fillStyle = '#0d0d12';
  ctx.fill();
  ctx.strokeStyle = `${deptColor}88`;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (employee.profileData.avatarDataUrl) {
    try {
      const img = await loadImage(employee.profileData.avatarDataUrl);
      ctx.save();
      roundRectPath(ctx, leftX + 2, portraitY + 2, portraitSize - 4, portraitSize - 4, 12);
      ctx.clip();
      const ratio = Math.max(portraitSize / img.width, portraitSize / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(
        img,
        leftX + (portraitSize - dw) / 2,
        portraitY + (portraitSize - dh) / 2,
        dw,
        dh
      );
      ctx.restore();
    } catch {
      // 画像描画失敗時はフォールバック
    }
  } else {
    ctx.fillStyle = dept?.bgTint ?? 'rgba(245, 158, 11, 0.12)';
    roundRectPath(ctx, leftX + 2, portraitY + 2, portraitSize - 4, portraitSize - 4, 12);
    ctx.fill();
    ctx.font = '700 96px "Noto Serif JP", serif';
    ctx.fillStyle = deptColor;
    ctx.textAlign = 'center';
    ctx.fillText((employee.gameData.name || '?').slice(0, 1), leftX + portraitSize / 2, portraitY + 158);
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#71717a';
    ctx.fillText('AGENT PORTRAIT', leftX + portraitSize / 2, portraitY + 214);
    ctx.textAlign = 'left';
  }

  // ランクバッジ（ポートレート右下）
  const rankBadgeW = 92;
  const rankBadgeH = 30;
  roundRectPath(
    ctx,
    leftX + portraitSize - rankBadgeW - 10,
    portraitY + portraitSize - rankBadgeH - 10,
    rankBadgeW,
    rankBadgeH,
    6
  );
  ctx.fillStyle = 'rgba(14, 14, 18, 0.9)';
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillStyle = '#fcd34d';
  ctx.textAlign = 'center';
  ctx.fillText(
    `RANK ${RANK_LABELS[employee.gameData.rank]}`,
    leftX + portraitSize - rankBadgeW / 2 - 10,
    portraitY + portraitSize - 20
  );
  ctx.textAlign = 'left';

  // 4つの美徳ボックス
  const virtuesY = portraitY + portraitSize + 14;
  const virtues = [
    { label: '勇気', val: employee.gameData.virtues.fortitude || '-', color: '#f87171' },
    { label: '慎重', val: employee.gameData.virtues.prudence || '-', color: '#e2e8f0' },
    { label: '自制', val: employee.gameData.virtues.temperance || '-', color: '#c084fc' },
    { label: '正義', val: employee.gameData.virtues.justice || '-', color: '#38bdf8' },
  ];
  const vBoxW = (portraitSize - 18) / 4;
  virtues.forEach((v, idx) => {
    const vx = leftX + idx * (vBoxW + 6);
    roundRectPath(ctx, vx, virtuesY, vBoxW, 48, 8);
    ctx.fillStyle = '#1d1d26';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '600 10px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#a1a1aa';
    ctx.fillText(v.label, vx + vBoxW / 2, virtuesY + 17);
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillStyle = v.val === '-' ? '#52525b' : v.color;
    ctx.fillText(v.val, vx + vBoxW / 2, virtuesY + 38);
  });
  ctx.textAlign = 'left';

  // 基本スペック枠（性別・年齢・身長・誕生日・パニック）
  const specY = virtuesY + 60;
  roundRectPath(ctx, leftX, specY, portraitSize, 174, 10);
  ctx.fillStyle = '#1b1b24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const specRows: [string, string, string?][] = [
    ['パニック性質', displayPanic, panic?.color],
    ['性別', displayGender],
    ['年齢', displayAge],
    ['身長', displayHeight],
    ['誕生日', displayBirthday],
  ];
  specRows.forEach(([k, v, color], idx) => {
    const ry = specY + 30 + idx * 31;
    ctx.font = '600 12px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(k, leftX + 14, ry);

    ctx.font = '600 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = color && v !== '未設定' ? color : '#e4e4e7';
    drawTruncatedText(ctx, v, leftX + 106, ry, portraitSize - 120);
  });

  // 4. 右カラム（名前・E.G.O.・性格・カスタム項目・タグ）
  const rightX = 334;
  const rightW = CARD_W - rightX - 40;

  // 名前＆英語名＆肩書
  ctx.font = '700 36px "Noto Serif JP", serif';
  ctx.fillStyle = '#fafafa';
  drawTruncatedText(ctx, employee.gameData.name || '名称未設定', rightX, 134, rightW - 20);

  let headerBottomY = 158;
  if (employee.gameData.englishName) {
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillStyle = '#a1a1aa';
    drawTruncatedText(ctx, employee.gameData.englishName, rightX, 158, rightW);
    headerBottomY = 176;
  }

  const subTitle = [employee.profileData.title, employee.profileData.role].filter(Boolean).join(' ／ ');
  if (subTitle) {
    ctx.font = '600 14px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#fcd34d';
    drawTruncatedText(ctx, subTitle, rightX, headerBottomY + 4, rightW);
    headerBottomY += 24;
  } else {
    headerBottomY += 8;
  }

  // E.G.O. ＆ 担当幻想体ボックス
  const egoBoxY = Math.max(headerBottomY, 186);
  const egoBoxH = 152;
  roundRectPath(ctx, rightX, egoBoxY, rightW, egoBoxH, 12);
  ctx.fillStyle = '#1b1b24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  drawEgoRow(ctx, 'E.G.O. 武器', employee.gameData.egoWeapons, rightX + 16, egoBoxY + 14, rightW - 32);
  drawEgoRow(ctx, 'E.G.O. 防具', employee.gameData.egoSuits, rightX + 16, egoBoxY + 48, rightW - 32);
  drawEgoRow(ctx, 'E.G.O. ギフト', employee.gameData.egoGifts, rightX + 16, egoBoxY + 82, rightW - 32);
  drawEgoRow(ctx, '担当幻想体', employee.gameData.assignedAbnormalities, rightX + 16, egoBoxY + 116, rightW - 32);

  // 性格＆追加プロフィール領域
  let curY = egoBoxY + egoBoxH + 16;

  if (employee.profileData.personality) {
    const pBoxH = 74;
    roundRectPath(ctx, rightX, curY, rightW, pBoxH, 10);
    ctx.fillStyle = '#1b1b24';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '700 11px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('性格', rightX + 14, curY + 20);

    ctx.font = '400 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#e4e4e7';
    drawWrappedLines(ctx, employee.profileData.personality, rightX + 14, curY + 41, rightW - 28, 20, 2);
    curY += pBoxH + 12;
  }

  // カスタム項目（最大4件を2列表示）
  const visibleCustom = employee.profileData.customFields
    .filter((cf) => cf.label.trim() || cf.value.trim())
    .slice(0, 4);

  if (visibleCustom.length > 0 && curY < 540) {
    const colW = (rightW - 12) / 2;
    const itemH = 56;
    visibleCustom.forEach((cf, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = rightX + col * (colW + 12);
      const cy = curY + row * (itemH + 10);
      if (cy + itemH > 578) return;

      roundRectPath(ctx, cx, cy, colW, itemH, 9);
      ctx.fillStyle = '#1b1b24';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = '700 11px "Noto Sans JP", sans-serif';
      ctx.fillStyle = '#fcd34d';
      drawTruncatedText(ctx, cf.label || '項目', cx + 12, cy + 20, colW - 24);

      ctx.font = '400 13px "Noto Sans JP", sans-serif';
      ctx.fillStyle = '#e4e4e7';
      drawTruncatedText(ctx, cf.value.replace(/\n/g, ' '), cx + 12, cy + 41, colW - 24);
    });
  } else if (employee.profileData.memo && curY < 540) {
    const memoH = Math.min(118, 574 - curY);
    roundRectPath(ctx, rightX, curY, rightW, memoH, 10);
    ctx.fillStyle = '#1b1b24';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = '700 11px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText('備考・メモ', rightX + 14, curY + 20);
    ctx.font = '400 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#d4d4d8';
    drawWrappedLines(ctx, employee.profileData.memo, rightX + 14, curY + 41, rightW - 28, 20, 3);
  }

  // 下部タグ行
  if (employee.profileData.tags.length > 0) {
    let tx = rightX;
    const ty = 590;
    for (const tag of employee.profileData.tags.slice(0, 7)) {
      const label = `#${tag}`;
      ctx.font = '500 12px "Noto Sans JP", sans-serif';
      const w = ctx.measureText(label).width + 18;
      if (tx + w > rightX + rightW) break;

      roundRectPath(ctx, tx, ty, w, 24, 12);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.fillText(label, tx + 9, ty + 16);
      tx += w + 8;
    }
  }

  // 5. フッターバー
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#71717a';
  ctx.fillText('LC 職員名簿  //  LOBOTOMY CORPORATION FAN DATABASE', 40, CARD_H - 28);

  if (embedData) {
    const rightNote = '● PNGデータ埋め込み済（アプリへドロップして読込可）';
    ctx.font = '500 11px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#34d399';
    const nw = ctx.measureText(rightNote).width;
    ctx.fillText(rightNote, CARD_W - 40 - nw, CARD_H - 28);
  }

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG画像の生成に失敗しました。'));
    }, 'image/png');
  });

  if (!embedData) {
    return rawBlob;
  }

  const bundle = buildShareBundle([branch], [employee], { includeImages: true });
  return embedBundleIntoPng(rawBlob, bundle);
}
