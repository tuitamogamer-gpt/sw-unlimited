'use strict';
// Retain only printing identifiers and verified links to the existing local library.
// No card art, names or rules from the external response are written to this index.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../data');
const snapshot = code => require(path.join(root, 'card-api', code.toLowerCase() + '.json'));
const norm = s => String(s ?? '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
const key = c => JSON.stringify([c.Name, c.Subtitle, c.Type, c.Cost, c.HP, c.Power,
  ...['Aspects','Arenas','Traits'].map(k => (c[k] || []).map(norm).sort().join(',')), !!c.Unique].map(norm));
const code = c => c.Set + '_' + String(c.Number).padStart(3, '0');
const identities = require('../vendor/forceteki/test/json/_setCodeMap.json');
// Tokens are referenced by their engine IDs, outside the deck code map.
for (const c of snapshot('sor').data) {
  if (c.Type === 'Token Upgrade' && c.VariantType === 'Normal') identities[code(c)] = c.cid;
}
async function build() {
  const url = 'https://api.swu-db.com/cards/ic27';
  const response = await fetch(url, {signal:AbortSignal.timeout(45000)});
  if (!response.ok) throw new Error('Printing index HTTP ' + response.status);
  const {data} = await response.json();
  const local = snapshot('sets').filter(s => s.isBaseSet && s.setId !== 'IC27')
    .flatMap(s => snapshot(s.setId).data).filter(c => c.VariantType === 'Normal' && identities[code(c)]);
  const normals = data.filter(c => c.VariantType === 'Normal').sort((a,b) => code(a).localeCompare(code(b)));
  assert.equal(normals.length, 196);
  const entries = normals.map(c => {
    assert.match(c.Number, /^(\d{3}|T0[12])$/);
    const matches = local.filter(x => key(x) === key(c));
    const known = new Set(matches.map(m => identities[code(m)])).size === 1 && !identities[code(c)] ? code(matches[0]) : undefined;
    const variants = data.filter(x => key(x) === key(c)).map(x => ({ number: x.Number, id: x.cid, variant: x.VariantType }))
      .sort((a,b) => a.number.localeCompare(b.number));
    assert.equal(variants.filter(x => x.variant === 'Normal').length,1);
    return { number: c.Number, type: c.Type, known, variants };
  });
  const variants = entries.flatMap(e => e.variants);
  assert.equal(variants.length,data.length);
  assert.equal(new Set(variants.map(v => v.number)).size, data.length);
  fs.writeFileSync(path.join(root, 'ic27-index.json'), JSON.stringify({ url, entries },null,2)+'\n');
  console.log(entries.length, 'numbers,',variants.length,'printings,', entries.filter(e=>e.known).length, 'verified local matches');
}
build().catch(error=>{ console.error(error); process.exitCode=1; });
