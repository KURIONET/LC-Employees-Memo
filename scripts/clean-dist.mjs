import { existsSync, readdirSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Node.js v24 + Windows の一部パスで fs.rmSync(recursive) が異常終了する問題を回避し、
 * 安全に dist ディレクトリを削除する
 */
function removeDirSafe(targetPath) {
  if (!existsSync(targetPath)) return;
  for (const entry of readdirSync(targetPath)) {
    const full = join(targetPath, entry);
    if (statSync(full).isDirectory()) {
      removeDirSafe(full);
    } else {
      unlinkSync(full);
    }
  }
  rmdirSync(targetPath);
}

removeDirSafe('dist');
