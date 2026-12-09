// node scripts/make-key.mjs  -> writes key.pem (private, never commit) and key.pub (public, commit)
import crypto from 'node:crypto';
import fs from 'node:fs';

if (fs.existsSync('key.pub') || fs.existsSync('key.pem')) throw new Error('key.pub hoặc key.pem đã có; xoá thủ công nếu thật sự muốn tạo lại (ID extension sẽ đổi)');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
fs.writeFileSync('key.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }));
fs.writeFileSync('key.pub', publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
console.log('Đã tạo key.pem (giữ kín) và key.pub. Chạy: node scripts/extension-id.mjs');
