const assert = require('node:assert/strict');
const test = require('node:test');
const Content = require('../js/content.js');
const Rules = require('../js/rules.js');
const Session = require('../js/session.js');

const routes = {
  'settlement-millrace': [
    ['dam', 1, 2], ['dig', 2, 1], ['dig', 3, 1], ['bridge', 2, 1]
  ],
  'settlement-garden': [
    ['plant-crop', 3, 0], ['plant-crop', 3, 2], ['dig', 2, 1], ['dig', 3, 1],
    ['bridge', 2, 1], ['harvest', 3, 0], ['harvest', 3, 2]
  ],
  'settlement-quarry': [
    ['dig', 1, 1], ['dig', 1, 1], ['mine', 1, 1], ['place', 0, 1, 'stone'],
    ['place', 0, 1, 'stone'], ['place', 0, 1, 'metal']
  ],
  'settlement-workshop': [
    ['stamp', 0, 0, null, 'hut'], ['mark-room', 0, 0, null, 'hut'],
    ['stamp', 2, 1, null, 'store'], ['mark-room', 2, 1, null, 'store'],
    ['stamp', 0, 3, null, 'stair'], ['mark-room', 0, 3, null, 'stair']
  ],
  'settlement-neighbors': [
    ['stamp', 0, 0, null, 'hut'], ['mark-room', 0, 0, null, 'hut'],
    ['helper-gather', 4, 4], ['helper-place', 4, 3, 'wood'],
    ['stamp', 0, 2, null, 'hut'], ['mark-room', 0, 2, null, 'hut']
  ],
  'settlement-dry-season': [
    ['store-water', 1, 1], ['store-water', 1, 1], ['dig', 2, 1], ['dig', 3, 1],
    ['release-water', 0, 1]
  ],
  'settlement-monument': [
    ['stamp', 0, 0, null, 'hut'], ['mark-room', 0, 0, null, 'hut'],
    ['plant-crop', 4, 3], ['dig', 3, 2], ['dig', 4, 2],
    ['place', 2, 0, 'stone'], ['place', 2, 0, 'lamp'], ['place', 2, 0, 'plant'],
    ['place', 2, 0, 'cap'], ['harvest', 4, 3]
  ]
};

function play(session, steps) {
  for (const [type, x, y, block, option] of steps) {
    const command = { type, x, y, block, option };
    const result = Session.execute(session, command, 100 * (session.state.moves + 1));
    assert.ok(result.ok, `${session.cfg.id} ${JSON.stringify(command)}: ${result.reason}`);
  }
}

test('settlement stages have unique ids and leave the v1 catalog version unchanged', () => {
  const classic = [...Content.JOURNEY, ...Content.CHALLENGES, ...Content.PRACTICE, Content.SCORE_CHASE,
    Content.dailyConfig('2026-12-02'), ...Content.tutorialLessons().map((lesson) => lesson.cfg)];
  const ids = new Set(classic.map((stage) => stage.id));
  for (const stage of classic) {
    assert.equal(stage.version, 1);
    assert.equal(stage.settlement, undefined);
  }
  assert.equal(Content.JOURNEY.length, 40);
  assert.equal(Content.SETTLEMENT_VERSION, 2);
  assert.deepEqual(Content.SETTLEMENT.map((stage) => stage.id), Object.keys(routes));
  for (const [index, stage] of Content.SETTLEMENT.entries()) {
    assert.equal(stage.kind, 'settlement');
    assert.equal(stage.version, Content.SETTLEMENT_VERSION);
    assert.equal(stage.index, index);
    assert.ok(!ids.has(stage.id), stage.id);
    ids.add(stage.id);
  }
});

for (const cfg of Content.SETTLEMENT) {
  test(`${cfg.name} can clear within par and its replay verifies`, () => {
    const session = Session.createSession(cfg);
    play(session, routes[cfg.id]);
    assert.equal(session.terminal?.won, true, JSON.stringify(session.state.goalsDone));
    assert.ok(session.state.moves <= cfg.par.moves);
    assert.equal(Session.verify(cfg, Session.envelope(session)).ok, true);
  });
}

test('the bed must be wet under dry skies to finish Dry Season', () => {
  const cfg = Content.SETTLEMENT.find((stage) => stage.id === 'settlement-dry-season');
  const session = Session.createSession(cfg);
  play(session, [['dig', 2, 1], ['dig', 3, 1]]);
  assert.equal(session.state.settlement.tiles[2][3].wet, true);
  assert.equal(Rules.goalProgress(session.state, cfg.goals[0]).done, false);
  play(session, [['store-water', 1, 1], ['store-water', 1, 1]]);
  assert.equal(session.state.settlement.tiles[2][3].wet, false);
  assert.equal(session.terminal, null);
  play(session, [['release-water', 0, 1]]);
  assert.equal(session.terminal?.won, true);
});
