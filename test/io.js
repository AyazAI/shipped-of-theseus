import fs from 'node:fs/promises';
import path from 'node:path';
export const folder = root => ({
  read: p => fs.readFile(path.join(root, p)).then(b => new Uint8Array(b.buffer, b.byteOffset, b.length), () => null),
  list: d => fs.readdir(path.join(root, d)).catch(() => []),
});
