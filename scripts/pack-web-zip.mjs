import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');
const zipPath = path.join(releaseDir, 'lc-employees-memo-web.zip');

if (!fs.existsSync(distDir)) {
  console.error('dist/ が見つかりません。先に npm run build を実行してください。');
  process.exit(1);
}

fs.mkdirSync(releaseDir, { recursive: true });
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

if (process.platform === 'win32') {
  // PowerShell の Compress-Archive で dist/ の中身をフラットにZIP化（itch.io / Cloudflare Pages / Netlify Drop 対応）
  const psScript = [
    '$ErrorActionPreference = "Stop"',
    `$src = Join-Path '${distDir.replace(/'/g, "''")}' '*'`,
    `$dst = '${zipPath.replace(/'/g, "''")}'`,
    'Compress-Archive -Path $src -DestinationPath $dst -Force',
  ].join('; ');
  execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', zipPath, '.'], { cwd: distDir, stdio: 'inherit' });
}

const stat = fs.statSync(zipPath);
console.log(`Web投稿用ZIPを作成しました: ${zipPath} (${(stat.size / 1024).toFixed(1)} KiB)`);
