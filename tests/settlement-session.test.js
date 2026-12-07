'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const Content = require('../js/content.js');
const Rules = require('../js/rules.js');
const Session = require('../js/session.js');

test('a resumed settlement preserves blueprint options, undo, and unique command IDs', () => {
  const cfg = Content.SETTLEMENT.find((stage) => stage.id === 'settlement-workshop');
  const session = Session.createSession(cfg);
  const stamp = { type: 'stamp', option: 'hut', x: 0, y: 0 };
  const mark = { ...stamp, type: 'mark-room' };
  assert.equal(Session.execute(session, { ...stamp, x: -1 }, 50).ok, false);
  assert.equal(Session.execute(session, stamp, 100).ok, true);
  assert.equal(Session.execute(session, mark, 200).ok, true);
  const commands = JSON.parse(JSON.stringify(session.log));
  const resumed = Session.restoreSession(cfg, commands, session.invalid);

  assert.ok(resumed);
  assert.deepEqual(resumed.log, commands);
  assert.equal(resumed.invalid, 1);
  assert.equal(Rules.hashState(resumed.state), Rules.hashState(session.state));
  assert.equal(resumed.state.settlement.tiles[0][0].room, 'hut');
  assert.equal(Session.undo(resumed).ok, true);
  assert.equal(resumed.state.settlement.tiles[0][0].room, null);
  assert.equal(Session.execute(resumed, mark, 300).ok, true);
  assert.notEqual(resumed.log.at(-1).id, commands.at(-1).id);
  assert.equal(resumed.state.settlement.tiles[0][0].room, 'hut');
});
