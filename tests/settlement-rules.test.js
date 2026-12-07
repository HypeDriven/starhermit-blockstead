const assert = require('node:assert/strict');
const test = require('node:test');
const Rules = require('../js/rules.js');
const Content = require('../js/content.js');

const stage = (id) => Content.SETTLEMENT.find((cfg) => cfg.id === 'settlement-' + id);
const cell = (state, x, y) => state.settlement.tiles[y][x];

function play(state, type, x, y, option) {
  const result = Rules.applyCommand(state, { type, x, y, option });
  assert.ok(result.ok, JSON.stringify({ type, x, y, option, reason: result.reason }));
  return result.state;
}

test('dams divert flow and bridges preserve it until the channel is blocked', () => {
  const cfg = Object.assign({}, stage('millrace'), { goals: [{ kind: 'harvest', n: 1 }] });
  let state = Rules.createGame(cfg);
  assert.equal(cell(state, 1, 2).wet, true);
  assert.equal(cell(state, 3, 2).wet, false);
  state = play(state, 'dam', 1, 2);
  assert.equal(cell(state, 1, 2).wet, false);
  state = play(state, 'dig', 2, 1);
  state = play(state, 'dig', 3, 1);
  state = play(state, 'bridge', 2, 1);
  assert.equal(state.inv.wood, 0);
  assert.equal(cell(state, 2, 1).structure, 'bridge');
  assert.equal(cell(state, 3, 2).wet, true);
  state = play(state, 'remove', 2, 1);
  assert.equal(cell(state, 2, 1).structure, null);
  assert.equal(cell(state, 3, 2).wet, true);
});

test('dry soil retains a planted seed until two turns of irrigation', () => {
  let state = Rules.createGame(stage('garden'));
  state = play(state, 'plant-crop', 3, 0);
  assert.equal(cell(state, 3, 0).crop.growth, 0);
  state = play(state, 'dig', 2, 1);
  assert.equal(cell(state, 3, 0).crop.growth, 0);
  state = play(state, 'dig', 3, 1);
  assert.equal(cell(state, 3, 0).crop.growth, 1);
  assert.equal(Rules.checkAction(state, { type: 'harvest', x: 3, y: 0 }), Rules.INVALID.NO_CROP);
  state = play(state, 'bridge', 2, 1);
  assert.equal(cell(state, 3, 0).crop.growth, 2);
  state = play(state, 'harvest', 3, 0);
  assert.equal(cell(state, 3, 0).crop, null);
  assert.equal(state.settlement.harvests, 1);
});

test('deeper mining yields more stone and metal; a worked layer cannot be mined again', () => {
  let state = Rules.createGame(stage('quarry'));
  state = play(state, 'dig', 1, 1);
  state = play(state, 'mine', 1, 1);
  assert.equal(state.inv.stone, 2);
  assert.equal(state.inv.metal, 0);
  assert.equal(Rules.checkAction(state, { type: 'mine', x: 1, y: 1 }), Rules.INVALID.MINED);
  state = play(state, 'dig', 1, 1);
  state = play(state, 'mine', 1, 1);
  assert.equal(state.inv.stone, 5);
  assert.equal(state.inv.metal, 1);
  assert.equal(state.settlement.metalMined, 1);
});

test('blueprints reject uneven terrain and inventory shortages without spending a move', () => {
  const state = Rules.createGame(stage('workshop'));
  const initial = Rules.hashState(state);
  const uneven = Rules.applyCommand(state, { type: 'stamp', x: 0, y: 1, option: 'hut' });
  assert.equal(uneven.reason, Rules.INVALID.NO_SPACE);
  assert.equal(Rules.hashState(uneven.state), initial);
  const next = play(state, 'stamp', 0, 0, 'hut');
  assert.deepEqual(next.grid[0].slice(0, 2), [['wood', 'wood', 'wood'], ['wood']]);
  assert.equal(next.moves, 1);
  assert.equal(next.inv.wood, 1);
  const unaffordable = Rules.applyCommand(next, { type: 'stamp', x: 0, y: 3, option: 'hut' });
  assert.equal(unaffordable.reason, Rules.INVALID.NO_STOCK);
  assert.equal(unaffordable.state, next);
});

test('sheltering a returning helper does not award a second heart', () => {
  let state = Rules.createGame(stage('neighbors'));
  state = play(state, 'stamp', 0, 0, 'hut');
  state = play(state, 'mark-room', 0, 0, 'hut');
  assert.equal(state.settlement.hearts, 1);
  assert.equal(cell(state, 0, 0).occupied, true);
  state = play(state, 'remove', 0, 0);
  assert.equal(cell(state, 0, 0).occupied, false);
  const repair = Rules.applyCommand(state, { type: 'place', x: 0, y: 0, block: 'wood' });
  assert.equal(repair.ok, true);
  state = play(repair.state, 'mark-room', 0, 0, 'hut');
  assert.equal(state.settlement.hearts, 1);
  assert.equal(cell(state, 0, 0).occupied, true);
});

test('first hints identify the side channel, the next connected cut, and then the bridge', () => {
  let state = Rules.createGame(stage('millrace'));
  const expected = [['dam', 1, 2], ['dig', 2, 1], ['dig', 3, 1], ['bridge', 1, 1]];
  for (const [type, x, y] of expected) {
    const hint = Rules.hint(state);
    assert.deepEqual([hint.type, hint.x, hint.y], [type, x, y]);
    state = play(state, type, x, y);
  }
  assert.equal(state.terminal.won, true);
});

test('each authored settlement can be completed by following move hints', () => {
  for (const cfg of Content.SETTLEMENT) {
    let state = Rules.createGame(cfg);
    const steps = [];
    while (!state.terminal && state.moves < cfg.moveLimit) {
      const command = Rules.hint(state);
      assert.ok(command, `${cfg.id}: no hint after ${JSON.stringify(steps)}`);
      const next = Rules.applyCommand(state, command);
      steps.push(command);
      assert.ok(next.ok, `${cfg.id}: ${next.reason} after ${JSON.stringify(steps)}`);
      state = next.state;
    }
    assert.equal(state.terminal?.won, true, `${cfg.id}: ${JSON.stringify(steps)}`);
  }
});
