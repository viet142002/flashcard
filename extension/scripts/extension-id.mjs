// node scripts/extension-id.mjs  -> prints the extension id derived from key.pub
import fs from 'node:fs';
import { extensionId } from '../src/manifest.ts';

console.log(extensionId(fs.readFileSync('key.pub', 'utf8').trim()));
