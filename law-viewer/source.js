// Keep the full e-Gov structure alongside the viewer's normalized blocks.
// Source text and attachment paths only. No request metadata or binaries.
const fs = require('node:fs');
const path = require('node:path');
module.exports = function saveSource(dir, id, revision, response) {
  if (!/^[A-Z0-9]{15}$/.test(id) || response.law_info.law_id !== id ||
      !revision.startsWith(id + '_') || response.revision_info.law_revision_id !== revision ||
      response.law_full_text?.tag !== 'Law') throw Error('Invalid e-Gov source ' + id);
  const folder = path.join(dir, 'source');
  fs.mkdirSync(folder, {recursive:true});
  const file = path.join(folder, id + '.json');
  const json = JSON.stringify({law_id:id, revision_id:revision,
    source:'https://laws.e-gov.go.jp/law/' + id + '/' + revision.slice(16),
    law_full_text:response.law_full_text}) + '\n';
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== json) fs.writeFileSync(file, json);
};
