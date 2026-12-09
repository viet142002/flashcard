const fs = require('fs');
const f = 'src/lib/sentence.ts';
let s = fs.readFileSync(f, 'utf8');
const a = "return t.length > 0 && t.length <= 64 && !t.includes('\n') && /[A-Za-z]/.test(t);";
if (!s.includes(a)) throw new Error('anchor');
s = s.replace(a, () => "// Vietnamese and other non-ASCII letters mean the text is not an English word to look up.\n  return t.length > 0 && t.length <= 64 && !t.includes('\n') && /[A-Za-z]/.test(t) && !/(?![A-Za-z])\p{L}/u.test(t);");
fs.writeFileSync(f, s);
