// Match the generated label to the review record, never infer a person's
// approval from a citation. core_review.py checks the digest against the source.
'use strict';
const assert = require('node:assert/strict');
const decisions = require('../law-viewer/core-confirmations.json');

function checkReview(n, note, machineStatus, records = decisions) {
  const record = records[n];
  if (record === undefined) {
    assert.equal(note[0], machineStatus);
    assert.match(note[1], /人手確認前/);
    return false;
  }
  assert.equal(record.human_confirmed, true);
  assert.equal(record.decision, '対応条文');
  assert.match(record.evidence_sha256, /^[a-f0-9]{64}$/);
  assert.match(record.reviewed_by, /\S/);
  assert.match(record.reviewed_at, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(record.rationale, /\S/);
  assert.deepEqual(note.slice(0, 2), [record.decision, record.rationale]);
  return true;
}

if (require.main === module) {
  // Fictional in-memory fixture, not an occurrence or a decision in the Deck.
  const id = 'fixture-only', initial = ['条項の明示引用','機械照合。人手確認前です。'];
  const fixture = Object.freeze({
    decision: '対応条文', human_confirmed: true, evidence_sha256: '0'.repeat(64),
    reviewed_by: 'test-fixture', reviewed_at: '2000-01-01', rationale: 'テスト専用の説明'
  });
  const note = [fixture.decision, fixture.rationale];
  const check = (value, records) => checkReview(id, value, initial[0], records);
  assert.equal(check(initial, {}), false);
  assert.equal(check(note, {[id]: fixture}), true);
  assert.throws(() => check(note, {}), assert.AssertionError);
  assert.throws(() => check(initial, {[id]: fixture}), assert.AssertionError);
  assert.throws(() => check([note[0],'別の説明'], {[id]: fixture}), assert.AssertionError);
  for (const field of Object.keys(fixture)) {
    const incomplete = {...fixture};
    delete incomplete[field];
    assert.throws(() => check(note, {[id]: incomplete}), assert.AssertionError);
  }
  assert.throws(() => check(note, {[id]: {...fixture, human_confirmed: false}}), assert.AssertionError);
  console.log('OK review labels in both states and 10 rejection checks');
}
module.exports = { checkReview, decisions };
