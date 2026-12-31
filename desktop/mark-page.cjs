// Says on every screen that this is the test version, also when the released app shows it. See beside.cjs.
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, 'console/index.html');
const page = fs.readFileSync(file, 'utf8');
if (page.includes('NEW ENGINE')) process.exit();
const style = '<style>body::after{content:"NEW ENGINE, TEST";position:fixed;z-index:9999;top:0;left:50%;transform:translateX(-50%);padding:1px 10px;border-radius:0 0 6px 6px;background:#ff9800;color:#000;font:700 11px/16px system-ui;pointer-events:none}</style>';
fs.writeFileSync(file, page.replace('</head>', () => `${style}</head>`));
