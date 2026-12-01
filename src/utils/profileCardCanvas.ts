import {
  DEPARTMENT_MAP,
  formatPlaythrough,
  GENDER_LABELS,
  getDepartmentDisplayName,
  RANK_LABELS,
  RISK_LEVEL_META,
} from '../data/lcMaster';
import type { Branch, Employee, MasterOrCustomItem } from '../types/models';
import { formatColorAsRgb, parseColorToRgb, toPickerHexColor } from './color';
import { embedBundleIntoPng } from './pngMetadata';
import { buildShareBundle } from './shareCodec';

const CARD_W = 960;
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
  const ellipsis = '...';
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}${ellipsis}`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  ctx.fillText(`${s}${ellipsis}`, x, y);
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
  const allLines: string[] = [];

  for (const para of paragraphs) {
    let current = '';
    for (const ch of para) {
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current) {
        allLines.push(current);
        current = ch;
      } else {
        current = test;
      }
    }
    if (current || para === '') allLines.push(current);
  }

  const truncated = allLines.length > maxLines;
  const visible = allLines.slice(0, maxLines);

  visible.forEach((line, idx) => {
    const isLast = idx === visible.length - 1;
    if (isLast && truncated) {
      const ellipsis = '...';
      let s = line;
      while (s.length > 1 && ctx.measureText(`${s}${ellipsis}`).width > maxWidth) {
        s = s.slice(0, -1);
      }
      ctx.fillText(`${s}${ellipsis}`, x, y + idx * lineHeight);
    } else {
      ctx.fillText(line, x, y + idx * lineHeight);
    }
  });

  return visible.length;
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
  ctx.font = '700 12px "Noto Sans JP", sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText(label, x, y + 15);

  let cx = x + 88;
  const maxX = x + maxWidth;
  const ellipsisW = 22;

  if (items.length === 0) {
    ctx.font = '400 12px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#52525b';
    ctx.fillText('未登録', cx, y + 15);
    return;
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const hasMore = i < items.length - 1;
    const risk = item.riskLevel ? RISK_LEVEL_META[item.riskLevel] : null;

    let badgeW = 0;
    if (risk) {
      ctx.font = '700 10px "JetBrains Mono", monospace';
      badgeW = ctx.measureText(`${risk.label} `).width;
    } else if (item.isCustom) {
      ctx.font = '700 10px "Noto Sans JP", sans-serif';
      badgeW = ctx.measureText('独自 ').width;
    }

    ctx.font = '500 12.5px "Noto Sans JP", sans-serif';
    const nameW = ctx.measureText(item.name).width;
    const idealW = badgeW + nameW + 16;

    const reserveRight = hasMore ? ellipsisW + 6 : 0;
    const availW = maxX - cx - reserveRight;

    // この項目自体が収まらない場合（2件目以降）は「...」で省略
    if (i > 0 && (availW < Math.min(idealW, 74) || cx + Math.min(idealW, 74) > maxX - reserveRight)) {
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillStyle = '#a1a1aa';
      ctx.fillText('...', cx, y + 16);
      break;
    }

    const pillW = Math.min(idealW, Math.max(48, maxX - cx - (hasMore ? ellipsisW + 6 : 0)));

    roundRectPath(ctx, cx, y, pillW, 23, 5);
    ctx.fillStyle = risk ? risk.bg : 'rgba(63, 63, 70, 0.55)';
    ctx.fill();
    ctx.strokeStyle = risk ? risk.border : 'rgba(113, 113, 122, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    let tx = cx + 8;
    if (risk) {
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = risk.color;
      ctx.fillText(risk.label, tx, y + 15);
      tx += ctx.measureText(`${risk.label} `).width;
    } else if (item.isCustom) {
      ctx.font = '700 10px "Noto Sans JP", sans-serif';
      ctx.fillStyle = '#fcd34d';
      ctx.fillText('独自', tx, y + 15);
      tx += ctx.measureText('独自 ').width;
    }

    ctx.font = '500 12.5px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#f4f4f5';
    drawTruncatedText(ctx, item.name, tx, y + 15.5, Math.max(16, cx + pillW - tx - 6));

    cx += pillW + 7;
    if (hasMore && cx >= maxX - ellipsisW - 4) {
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillStyle = '#a1a1aa';
      ctx.fillText('...', Math.min(cx, maxX - ellipsisW), y + 16);
      break;
    }
  }
}

/**
 * 職員プロフィールカード(960x675 PNG)を生成し、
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
  const hairRgb = parseColorToRgb(employee.gameData.appearance?.hairColor);
  const hairHex = hairRgb ? toPickerHexColor(employee.gameData.appearance?.hairColor) : '';
  const hairRgbLabel = hairRgb ? formatColorAsRgb(employee.gameData.appearance?.hairColor) : '-';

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
  roundRectPath(ctx, 16, 16, CARD_W - 32, 54, 16);
  ctx.clip();
  ctx.fillStyle = dept?.bgTint ?? 'rgba(245, 158, 11, 0.16)';
  ctx.fillRect(16, 16, CARD_W - 32, 54);
  ctx.fillStyle = deptColor;
  ctx.fillRect(16, 16, 8, 54);
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(16, 70);
  ctx.lineTo(CARD_W - 16, 70);
  ctx.strokeStyle = `${deptColor}55`;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 部門名・支部名
  ctx.font = '700 17px "Noto Sans JP", sans-serif';
  ctx.fillStyle = deptColor;
  ctx.fillText(deptName, 36, 49);
  const deptNameW = ctx.measureText(deptName).width;

  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(228, 228, 231, 0.6)';
  ctx.fillText((dept?.englishName ?? '').toUpperCase(), 46 + deptNameW, 48);

  const playthroughText = formatPlaythrough(
    employee.gameData.playthrough ?? null,
    employee.gameData.playthroughLabel ?? ''
  );
  const branchText = `${branch.name}${playthroughText ? ` [${playthroughText}]` : ''}${branch.manager ? `  /  管理人: ${branch.manager}` : ''}`;
  ctx.font = '600 14px "Noto Sans JP", sans-serif';
  ctx.fillStyle = '#e4e4e7';
  const maxBranchW = 460;
  const actualBranchW = Math.min(ctx.measureText(branchText).width, maxBranchW);
  drawTruncatedText(ctx, branchText, CARD_W - 36 - actualBranchW, 48, maxBranchW);

  // 3. 左カラム（ポートレート＋ステータス＋基本スペック＆髪色丸アイコン）
  const leftX = 34;
  const portraitSize = 248;
  const portraitY = 90;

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
    ctx.font = '700 88px "Noto Serif JP", serif';
    ctx.fillStyle = deptColor;
    ctx.textAlign = 'center';
    ctx.fillText((employee.gameData.name || '?').slice(0, 1), leftX + portraitSize / 2, portraitY + 148);
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#71717a';
    ctx.fillText('AGENT PORTRAIT', leftX + portraitSize / 2, portraitY + 202);
    ctx.textAlign = 'left';
  }

  // ランクバッジ（ポートレート右下）
  const rankBadgeW = 86;
  const rankBadgeH = 28;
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
  ctx.font = '700 12.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#fcd34d';
  ctx.textAlign = 'center';
  ctx.fillText(
    `RANK ${RANK_LABELS[employee.gameData.rank]}`,
    leftX + portraitSize - rankBadgeW / 2 - 10,
    portraitY + portraitSize - 19
  );
  ctx.textAlign = 'left';

  // ステータスボックス（勇気・慎重・自制・正義）
  const virtuesY = portraitY + portraitSize + 12;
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

  // 基本スペック枠（髪色[丸アイコン]・性別・年齢・身長・誕生日）
  const specY = virtuesY + 60;
  const specH = 186;
  roundRectPath(ctx, leftX, specY, portraitSize, specH, 10);
  ctx.fillStyle = '#1b1b24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 1行目: 髪色（丸いカラーアイコン＋RGB表記）
  const hairRowY = specY + 30;
  ctx.font = '600 12px "Noto Sans JP", sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('髪色', leftX + 14, hairRowY);

  if (hairRgb) {
    const circleX = leftX + 78;
    const circleY = hairRowY - 4.5;
    ctx.beginPath();
    ctx.arc(circleX, circleY, 8, 0, Math.PI * 2);
    ctx.fillStyle = hairHex;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#e4e4e7';
    drawTruncatedText(ctx, hairRgbLabel, circleX + 15, hairRowY, portraitSize - 106);
  } else {
    ctx.font = '600 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#52525b';
    ctx.fillText('-', leftX + 72, hairRowY);
  }

  const specRows: [string, string][] = [
    ['性別', displayGender],
    ['年齢', displayAge],
    ['身長', displayHeight],
    ['誕生日', displayBirthday],
  ];
  specRows.forEach(([k, v], idx) => {
    const ry = specY + 30 + (idx + 1) * 34;
    ctx.font = '600 12px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(k, leftX + 14, ry);

    ctx.font = '600 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = v === '-' ? '#52525b' : '#e4e4e7';
    drawTruncatedText(ctx, v, leftX + 72, ry, portraitSize - 86);
  });

  // 4. 右カラム（名前・E.G.O.・性格・備考・カスタム項目・タグ）
  const rightX = 304;
  const rightW = CARD_W - rightX - 34; // 622px — 無駄な余白を詰めたバランス幅

  // 名前＆英語名＆肩書
  ctx.font = '700 32px "Noto Serif JP", serif';
  ctx.fillStyle = '#fafafa';
  drawTruncatedText(ctx, employee.gameData.name || '名称未設定', rightX, 122, rightW);

  let headerBottomY = 144;
  if (employee.gameData.englishName) {
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillStyle = '#a1a1aa';
    drawTruncatedText(ctx, employee.gameData.englishName, rightX, 144, rightW);
    headerBottomY = 160;
  }

  const subTitle = [employee.profileData.title, employee.profileData.role].filter(Boolean).join(' ／ ');
  if (subTitle) {
    ctx.font = '600 13px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#fcd34d';
    drawTruncatedText(ctx, subTitle, rightX, headerBottomY + 4, rightW);
    headerBottomY += 16;
  }

  // E.G.O. ＆ 担当幻想体ボックス
  const egoBoxY = Math.max(headerBottomY + 8, 168);
  const egoBoxH = 144;
  roundRectPath(ctx, rightX, egoBoxY, rightW, egoBoxH, 12);
  ctx.fillStyle = '#1b1b24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();

  drawEgoRow(ctx, 'E.G.O. 武器', employee.gameData.egoWeapons, rightX + 14, egoBoxY + 12, rightW - 28);
  drawEgoRow(ctx, 'E.G.O. 防具', employee.gameData.egoSuits, rightX + 14, egoBoxY + 44, rightW - 28);
  drawEgoRow(ctx, 'E.G.O. ギフト', employee.gameData.egoGifts, rightX + 14, egoBoxY + 76, rightW - 28);
  drawEgoRow(ctx, '担当幻想体', employee.gameData.assignedAbnormalities, rightX + 14, egoBoxY + 108, rightW - 28);

  // E.G.O.の下：性格 ＋ 備考 ＋（あればカスタム項目）
  const visibleCustom = employee.profileData.customFields
    .filter((cf) => cf.label.trim() || cf.value.trim())
    .slice(0, 2);
  const hasTags = employee.profileData.tags.length > 0;
  const contentBottomLimit = hasTags ? 572 : 602;

  let curY = egoBoxY + egoBoxH + 12;

  // 性格ボックス（必ずE.G.O.のすぐ下に表示）
  const personalityText = employee.profileData.personality.trim();
  const pBoxH = visibleCustom.length > 0 ? 74 : 84;
  const pMaxLines = visibleCustom.length > 0 ? 2 : 3;
  roundRectPath(ctx, rightX, curY, rightW, pBoxH, 10);
  ctx.fillStyle = '#1b1b24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = '700 11px "Noto Sans JP", sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText('性格', rightX + 14, curY + 19);

  ctx.font = '400 13px "Noto Sans JP", sans-serif';
  ctx.fillStyle = personalityText ? '#e4e4e7' : '#52525b';
  drawWrappedLines(ctx, personalityText || '未設定', rightX + 14, curY + 39, rightW - 28, 19, pMaxLines);
  curY += pBoxH + 10;

  // 備考ボックス（性格の下に必ず表示）
  const memoText = employee.profileData.memo.trim();
  const customReserve = visibleCustom.length > 0 ? 64 : 0;
  const memoH = Math.max(76, contentBottomLimit - curY - customReserve);
  const memoMaxLines = Math.max(2, Math.floor((memoH - 28) / 19));

  roundRectPath(ctx, rightX, curY, rightW, memoH, 10);
  ctx.fillStyle = '#1b1b24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = '700 11px "Noto Sans JP", sans-serif';
  ctx.fillStyle = '#fcd34d';
  ctx.fillText('備考', rightX + 14, curY + 19);

  ctx.font = '400 12.5px "Noto Sans JP", sans-serif';
  ctx.fillStyle = memoText ? '#d4d4d8' : '#52525b';
  drawWrappedLines(ctx, memoText || '未設定', rightX + 14, curY + 39, rightW - 28, 19, memoMaxLines);
  curY += memoH + 10;

  // カスタム項目（登録がある場合は備考の下に最大2件コンパクト表示）
  if (visibleCustom.length > 0 && curY + 52 <= contentBottomLimit) {
    const colW = (rightW - 10) / 2;
    const itemH = 52;
    visibleCustom.forEach((cf, idx) => {
      const cx = rightX + idx * (colW + 10);
      roundRectPath(ctx, cx, curY, colW, itemH, 9);
      ctx.fillStyle = '#1b1b24';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = '700 10.5px "Noto Sans JP", sans-serif';
      ctx.fillStyle = '#a1a1aa';
      drawTruncatedText(ctx, cf.label || '項目', cx + 12, curY + 18, colW - 24);

      ctx.font = '400 12.5px "Noto Sans JP", sans-serif';
      ctx.fillStyle = '#e4e4e7';
      drawTruncatedText(ctx, cf.value.replace(/\n/g, ' '), cx + 12, curY + 38, colW - 24);
    });
  }

  // 下部タグ行（はみ出す場合は ... で省略）
  if (hasTags) {
    let tx = rightX;
    const ty = 582;
    const maxTagX = rightX + rightW;
    for (let i = 0; i < employee.profileData.tags.length; i++) {
      const label = `#${employee.profileData.tags[i]}`;
      ctx.font = '500 12px "Noto Sans JP", sans-serif';
      const w = ctx.measureText(label).width + 16;
      const hasMore = i < employee.profileData.tags.length - 1;
      if (tx + w > maxTagX - (hasMore ? 24 : 0)) {
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillStyle = '#a1a1aa';
        ctx.fillText('...', tx, ty + 16);
        break;
      }

      roundRectPath(ctx, tx, ty, w, 23, 11.5);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.fillText(label, tx + 8, ty + 15.5);
      tx += w + 7;
    }
  }

  // 5. フッターバー
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#71717a';
  ctx.fillText('LC 職員名簿  //  LOBOTOMY CORPORATION FAN DATABASE', 34, CARD_H - 26);

  if (embedData) {
    const rightNote = '● PNGデータ埋め込み済（アプリへドロップして読込可）';
    ctx.font = '500 11px "Noto Sans JP", sans-serif';
    ctx.fillStyle = '#34d399';
    const nw = ctx.measureText(rightNote).width;
    ctx.fillText(rightNote, CARD_W - 34 - nw, CARD_H - 26);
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
