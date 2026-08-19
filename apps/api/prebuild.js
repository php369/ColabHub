// The API is built as part of the root pnpm workspace. Keep workspace metadata intact.
const fs = require('fs');
const path = require('path');

console.log('✅ Workspace metadata preserved');

const markSrc = path.join(__dirname, 'src', 'assets', 'colabhub-mark.png');
const markDestDir = path.join(__dirname, 'dist', 'assets');
if (fs.existsSync(markSrc)) {
  fs.mkdirSync(markDestDir, { recursive: true });
  fs.copyFileSync(markSrc, path.join(markDestDir, 'colabhub-mark.png'));
}
