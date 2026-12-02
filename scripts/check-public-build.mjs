import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
const privateValue =
  /(?:APP_USR-\d{10,}-[\w-]{15,}|sb_secret_[\w-]{20,}|(?:ghp_|github_pat_)[\w]{25,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk_(?:live|test)_[\w]{24,}|sk-(?:proj-|svcacct-)[\w-]{30,})/;
async function check(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await check(path);
      continue;
    }
    if (/^\.env(?:\.|$)|\.(?:pem|p12|pfx|key)$/i.test(entry.name))
      throw Error('Arquivo privado no build: ' + path);
    if (!/\.(?:js|json|map|css|html|txt|svg)$/i.test(path)) continue;
    const source = await readFile(path, 'utf8');
    let sensitive = privateValue.test(source);
    for (const token of source.matchAll(/eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]{15,}/g)) {
      try {
        sensitive ||= JSON.parse(Buffer.from(token[1], 'base64url')).role === 'service_role';
      } catch {}
    }
    if (sensitive) throw Error('Credencial privada no arquivo publicado: ' + path);
  }
}
await check('dist');
console.log('Arquivos públicos verificados.');
