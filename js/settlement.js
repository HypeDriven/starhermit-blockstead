/* The optional settlement simulation. Classic content never allocates this state. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BSSettlement = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TOOLS = ['dig', 'dam', 'bridge', 'plant-crop', 'harvest', 'store-water', 'release-water',
    'mine', 'mark-room', 'stamp', 'helper-place', 'helper-gather'];
  var BLUEPRINTS = {
    hut: { cells: [{ x: 0, y: 0, blocks: ['wood', 'wood', 'wood'] }, { x: 1, y: 0, blocks: ['wood'] }], cost: { wood: 4 } },
    store: { cells: [{ x: 0, y: 0, blocks: ['stone', 'wood'] }, { x: 1, y: 0, blocks: ['stone'] }], cost: { stone: 2, wood: 1 } },
    stair: { cells: [{ x: 0, y: 0, blocks: ['stone'] }, { x: 1, y: 0, blocks: ['stone', 'stone'] }], cost: { stone: 3 } }
  };
  var DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var RESERVE_LIMIT = 6;
  var RELEASE_COST = 2;
  var RELEASE_TURNS = 2;
  var CROP_READY = 2;
  var REASONS = {
    NO_TOOL: 'settlement-tool-disabled',
    TERRAIN: 'occupied-terrain',
    NO_CHANNEL: 'needs-channel',
    NO_WATER: 'needs-flowing-water',
    NO_BED: 'needs-soil-bed',
    NO_CROP: 'crop-not-ready',
    NO_ROOM: 'room-pattern-mismatch',
    NO_BLUEPRINT: 'blueprint-unavailable',
    NO_SPACE: 'blueprint-needs-space',
    NO_DEPTH: 'no-deeper-layer',
    MINED: 'layer-already-mined',
    NO_HELPER: 'no-helper',
    RESERVE_FULL: 'water-reserve-full',
    RESERVE_LOW: 'water-reserve-low',
    NOT_DRY: 'wait-for-dry-spell'
  };

  function hasOwn(table, key) { return Object.prototype.hasOwnProperty.call(table, key); }
  function tile(s, x, y) { return s.settlement.tiles[y] && s.settlement.tiles[y][x]; }
  function stack(s, x, y) { return s.grid[y][x]; }
  function maxDepth(cfg) { return Math.max(1, Math.min(3, cfg.depth || 1)); }
  function enabled(cfg, type) { return !cfg.tools || cfg.tools.indexOf(type) >= 0; }
  function scope(cfg, type) { return !cfg.blueprints || cfg.blueprints.indexOf(type) >= 0; }

  function init(s) {
    var cfg = s.cfg.settlement;
    s.settlement = {
      tiles: s.grid.map(function (row) {
        return row.map(function () {
          return {
            depth: 0, wet: false, spring: false, bed: false, minedDepth: 0,
            structure: null, crop: null, room: null, occupied: false, occupant: null
          };
        });
      }),
      dry: false, flowTurns: 0, storedWater: 0, harvests: 0, hearts: 0, orders: 0, metalMined: 0, lastOrder: null
    };
    (cfg.dug || []).forEach(function (cell) {
      var t = tile(s, cell.x, cell.y);
      if (t && !stack(s, cell.x, cell.y).length) t.depth = Math.max(1, Math.min(maxDepth(cfg), cell.depth || 1));
    });
    if (cfg.spring) {
      var source = tile(s, cfg.spring.x, cfg.spring.y);
      if (source) source.spring = true;
    }
    (cfg.beds || []).forEach(function (cell) {
      var t = tile(s, cell.x, cell.y);
      if (t && !t.spring) t.bed = true;
    });
    updateWater(s);
  }

  function isChannel(t) {
    return (t.spring || t.bed || t.depth > 0) && t.structure !== 'dam';
  }
  function updateWater(s) {
    var area = s.settlement, cfg = s.cfg.settlement;
    area.tiles.forEach(function (row) { row.forEach(function (t) { t.wet = false; }); });
    area.dry = !!(cfg.dryAfter && s.moves >= cfg.dryAfter);
    var source = cfg.spring && tile(s, cfg.spring.x, cfg.spring.y);
    if (!source || (area.dry && area.flowTurns === 0)) return;
    source.wet = true;
    var queue = [cfg.spring];
    for (var i = 0; i < queue.length; i++) {
      var cell = queue[i], current = tile(s, cell.x, cell.y);
      if (current.bed) continue;
      for (var j = 0; j < DIRECTIONS.length; j++) {
        var x = cell.x + DIRECTIONS[j][0], y = cell.y + DIRECTIONS[j][1];
        var next = tile(s, x, y);
        if (!next || next.wet || !isChannel(next) || stack(s, x, y).length) continue;
        next.wet = true;
        queue.push({ x: x, y: y });
      }
    }
  }

  function intactRoom(s, x, y, blockShape) {
    var floor = tile(s, x, y).depth;
    return blockShape.cells.every(function (cell) {
      var tx = x + cell.x, ty = y + cell.y, t = tile(s, tx, ty);
      if (!t || t.depth !== floor) return false;
      var blocks = stack(s, tx, ty);
      return blocks.length === cell.blocks.length && cell.blocks.every(function (block, i) { return blocks[i] === block; });
    });
  }
  function advance(s) {
    var area = s.settlement;
    updateWater(s);
    if (area.dry && area.flowTurns) area.flowTurns--;
    area.tiles.forEach(function (row, y) {
      row.forEach(function (t, x) {
        if (t.crop && t.wet) t.crop.growth = Math.min(CROP_READY, t.crop.growth + 1);
        if (t.room && !intactRoom(s, x, y, BLUEPRINTS[t.room])) {
          t.room = null;
          t.occupied = false;
          t.occupant = null;
        }
      });
    });
  }

  function terrainBlocked(s, x, y) {
    var t = tile(s, x, y);
    return t.spring || t.wet || t.structure || t.crop;
  }
  function removable(s, x, y) {
    var t = tile(s, x, y);
    return !!(t && (t.structure || t.crop));
  }
  function remove(s, x, y) {
    var t = tile(s, x, y);
    var feature = t.structure || 'crop';
    t.structure = null;
    t.crop = null;
    return feature;
  }
  function standardStock(s, block) { return s.inv[block] || 0; }
  function dryEmpty(s, x, y) { return !terrainBlocked(s, x, y) && !stack(s, x, y).length; }

  function checkMine(s, cmd, api) {
    var t = tile(s, cmd.x, cmd.y);
    if (t.depth === 0) return REASONS.NO_CHANNEL;
    if (t.minedDepth >= t.depth) return REASONS.MINED;
    if (t.bed || !dryEmpty(s, cmd.x, cmd.y)) return REASONS.TERRAIN;
    if (standardStock(s, 'stone') >= api.cap &&
        (t.depth < 2 || !s.cfg.blocks.includes('metal') || standardStock(s, 'metal') >= api.cap)) return api.invalid.NO_STOCK;
    return s.cfg.blocks.includes('stone') ? null : api.invalid.BAD_BLOCK;
  }

  function checkBlueprint(s, cmd, api) {
    var cfg = s.cfg.settlement, t = tile(s, cmd.x, cmd.y);
    if (!hasOwn(BLUEPRINTS, cmd.option) || !scope(cfg, cmd.option)) return REASONS.NO_BLUEPRINT;
    var blueprint = BLUEPRINTS[cmd.option];
    for (var i = 0; i < blueprint.cells.length; i++) {
      var part = blueprint.cells[i], px = cmd.x + part.x, py = cmd.y + part.y, at = tile(s, px, py);
      if (!at || at.depth !== t.depth || part.blocks.length > s.cfg.plot.maxH || !dryEmpty(s, px, py)) return REASONS.NO_SPACE;
    }
    for (var block in blueprint.cost) {
      if (!s.cfg.blocks.includes(block)) return api.invalid.BAD_BLOCK;
      if (standardStock(s, block) < blueprint.cost[block]) return api.invalid.NO_STOCK;
    }
    return null;
  }

  function check(s, cmd, api) {
    var cfg = s.cfg.settlement, area = s.settlement;
    if (!cfg || !area || !enabled(cfg, cmd.type)) return REASONS.NO_TOOL;
    var x = cmd.x, y = cmd.y, t = tile(s, x, y);
    switch (cmd.type) {
      case 'dig':
        if (t.bed || t.spring || t.structure || t.crop || stack(s, x, y).length) return REASONS.TERRAIN;
        return t.depth < maxDepth(cfg) ? null : REASONS.NO_DEPTH;
      case 'dam':
      case 'bridge':
        if (t.bed || t.spring || t.structure || t.crop || stack(s, x, y).length) return REASONS.TERRAIN;
        if (!t.depth) return REASONS.NO_CHANNEL;
        if (cmd.type === 'bridge' && !t.wet) return REASONS.NO_WATER;
        return standardStock(s, cmd.type === 'dam' ? 'stone' : 'wood') > 0 ? null : api.invalid.NO_STOCK;
      case 'plant-crop':
        if (!t.bed) return REASONS.NO_BED;
        return !t.crop && stack(s, x, y).length === 0 ? null : REASONS.TERRAIN;
      case 'harvest':
        return t.crop && t.crop.growth === CROP_READY ? null : REASONS.NO_CROP;
      case 'store-water':
        if (!t.wet || area.dry) return REASONS.NO_WATER;
        return area.storedWater < RESERVE_LIMIT ? null : REASONS.RESERVE_FULL;
      case 'release-water':
        if (!area.dry) return REASONS.NOT_DRY;
        if (!t.spring) return REASONS.NO_WATER;
        return area.storedWater >= RELEASE_COST ? null : REASONS.RESERVE_LOW;
      case 'mine':
        return checkMine(s, cmd, api);
      case 'mark-room':
        if (!hasOwn(BLUEPRINTS, cmd.option) || t.room || !intactRoom(s, x, y, BLUEPRINTS[cmd.option])) return REASONS.NO_ROOM;
        return null;
      case 'stamp':
        return checkBlueprint(s, cmd, api);
      case 'helper-place':
        return cfg.helpers > 0 ? api.checkPlace(s, x, y, cmd.block) : REASONS.NO_HELPER;
      case 'helper-gather':
        if (!(cfg.helpers > 0)) return REASONS.NO_HELPER;
        if (!dryEmpty(s, x, y) || t.bed) return REASONS.TERRAIN;
        return t.depth ? checkMine(s, cmd, api) : api.checkGather(s);
    }
    return api.invalid.BAD_CMD;
  }

  function mine(s, cmd, api) {
    var area = s.settlement, t = tile(s, cmd.x, cmd.y), gains = {};
    var stone = Math.min(api.cap - standardStock(s, 'stone'), t.depth + 1);
    if (stone > 0) {
      gains.stone = stone;
      s.inv.stone = standardStock(s, 'stone') + stone;
    }
    if (t.depth >= 2 && s.cfg.blocks.includes('metal') && standardStock(s, 'metal') < api.cap) {
      gains.metal = 1;
      s.inv.metal = standardStock(s, 'metal') + 1;
      area.metalMined++;
    }
    t.minedDepth = t.depth;
    s.gathered++;
    s.events.push({ type: 'gather', x: cmd.x, y: cmd.y, gains: gains });
  }

  function use(s, cmd, api) {
    var area = s.settlement, t = tile(s, cmd.x, cmd.y);
    switch (cmd.type) {
      case 'dig':
        t.depth++;
        break;
      case 'dam':
      case 'bridge':
        s.inv[cmd.type === 'dam' ? 'stone' : 'wood']--;
        t.structure = cmd.type;
        break;
      case 'plant-crop':
        t.crop = { growth: 0 };
        break;
      case 'harvest':
        t.crop = null;
        area.harvests++;
        break;
      case 'store-water':
        area.storedWater++;
        break;
      case 'release-water':
        area.storedWater -= RELEASE_COST;
        // An early refill adds to a half-full release without losing turns.
        area.flowTurns += RELEASE_TURNS;
        break;
      case 'mine':
        mine(s, cmd, api);
        break;
      case 'mark-room':
        t.room = cmd.option;
        if (t.room === 'hut') {
          var used = new Set(area.tiles.flat().filter(function (cell) { return cell.occupied; })
            .map(function (cell) { return cell.occupant; }));
          var resident = 0;
          while (used.has(resident)) resident++;
          if (resident < (s.cfg.settlement.helpers || 0)) {
            t.occupied = true;
            t.occupant = resident;
            if (resident === area.hearts) {
              area.hearts++;
              s.events.push({ type: 'heart', x: cmd.x, y: cmd.y });
            }
          }
        }
        break;
      case 'stamp':
        BLUEPRINTS[cmd.option].cells.forEach(function (part) {
          part.blocks.forEach(function (block) { api.place(s, cmd.x + part.x, cmd.y + part.y, block); });
        });
        break;
      case 'helper-place':
      case 'helper-gather':
        area.orders++;
        area.lastOrder = { x: cmd.x, y: cmd.y };
        if (cmd.type === 'helper-place') api.place(s, cmd.x, cmd.y, cmd.block);
        else if (t.depth) mine(s, cmd, api);
        else api.gather(s);
        break;
    }
    var event = { type: cmd.type, x: cmd.x, y: cmd.y };
    if (cmd.option != null) event.option = cmd.option;
    s.events.push(event);
  }

  function countFeatures(s, goal) {
    var area = s.settlement;
    if (!area) return 0;
    if (goal.kind === 'harvest') return area.harvests;
    if (goal.kind === 'metal') return area.metalMined;
    if (goal.kind === 'heart') return area.hearts;
    if (goal.kind === 'helper') return area.orders;
    var count = 0;
    area.tiles.forEach(function (row, y) {
      row.forEach(function (t, x) {
        if (goal.kind === 'water' && t.bed && t.wet && (goal.option !== 'after-dry' || area.dry)) count++;
        if (goal.kind === t.structure) count++;
        if (goal.kind === 'room' && t.room && (!goal.option || t.room === goal.option)) count++;
        if (goal.kind === 'monument') {
          var blocks = stack(s, x, y);
          if (blocks.at(-1) === 'cap' && blocks.includes('lamp') && blocks.includes('plant') &&
              blocks.filter(function (block) { return block !== 'rock'; }).length >= (goal.h || 4)) count++;
        }
      });
    });
    return count;
  }

  function eachAction(s, api, visit) {
    var cfg = s.cfg.settlement;
    for (var i = 0; i < TOOLS.length; i++) {
      var type = TOOLS[i];
      if (!enabled(cfg, type)) continue;
      var options = null;
      if (type === 'mark-room' || type === 'stamp') options = Object.keys(BLUEPRINTS);
      else if (type === 'helper-place') options = s.cfg.blocks;
      for (var y = 0; y < s.cfg.plot.rows; y++) {
        for (var x = 0; x < s.cfg.plot.cols; x++) {
          var cmd = { type: type, x: x, y: y };
          if (!options) {
            if (!check(s, cmd, api) && visit(cmd)) return true;
          } else {
            for (var j = 0; j < options.length; j++) {
              var choice = Object.assign({}, cmd);
              if (type === 'helper-place') choice.block = options[j];
              else choice.option = options[j];
              if (!check(s, choice, api) && visit(choice)) return true;
            }
          }
        }
      }
    }
    return false;
  }

  // Find the least digging needed to reach a currently dry bed. Existing
  // channels cost only their distance, so hints use the available sluices
  // and do not tell the player to discard an already useful route.
  function nextChannelCut(s, digActions) {
    var cfg = s.cfg.settlement;
    if (!cfg.spring || !digActions.length) return null;
    var cuts = new Map(digActions.map(function (act) { return [act.x + ',' + act.y, act]; }));
    var queue = [{ x: cfg.spring.x, y: cfg.spring.y, cost: 0, firstCut: null }];
    var seen = new Set();
    while (queue.length) {
      var current = queue.shift(), key = current.x + ',' + current.y;
      if (seen.has(key)) continue;
      seen.add(key);
      var t = tile(s, current.x, current.y);
      if (t.bed) {
        if (!t.wet && current.firstCut) return current.firstCut;
        continue;
      }
      DIRECTIONS.forEach(function (direction) {
        var x = current.x + direction[0], y = current.y + direction[1], next = tile(s, x, y);
        if (!next || stack(s, x, y).length || next.structure === 'dam') return;
        var existing = isChannel(next), cut = cuts.get(x + ',' + y);
        if (existing || cut) queue.push({
          x: x, y: y, cost: current.cost + (existing ? 1 : 40), firstCut: current.firstCut || (existing ? null : cut)
        });
      });
      queue.sort(function (a, b) { return a.cost - b.cost; });
    }
    return null;
  }

  function monumentAction(s, goal, api) {
    var best = null, bestHeight = -1;
    for (var y = 0; y < s.cfg.plot.rows; y++) {
      for (var x = 0; x < s.cfg.plot.cols; x++) {
        var blocks = stack(s, x, y), top = blocks.at(-1);
        if (top === 'cap' || blocks.includes('rock')) continue;
        var height = goal.h || 4, block;
        var remaining = Math.max(0, height - 3 - blocks.length) + 1;
        if (!blocks.includes('lamp')) remaining++;
        if (!blocks.includes('plant')) remaining++;
        if (blocks.length + remaining > s.cfg.plot.maxH) continue;
        if (blocks.length < height - 3) block = standardStock(s, 'stone') ? 'stone' : 'wood';
        else if (!blocks.includes('lamp')) block = 'lamp';
        else if (!blocks.includes('plant')) block = 'plant';
        else block = 'cap';
        if (blocks.length > bestHeight && !api.checkPlace(s, x, y, block)) {
          best = { type: 'place', x: x, y: y, block: block };
          bestHeight = blocks.length;
        }
      }
    }
    return best;
  }

  function goalHint(s, goal, api) {
    var actions = [];
    eachAction(s, api, function (cmd) { actions.push(cmd); return false; });
    function first(type, opt) {
      return actions.find(function (cmd) { return cmd.type === type && (!opt || cmd.option === opt); });
    }
    var area = s.settlement;
    var dig = actions.filter(function (cmd) { return cmd.type === 'dig'; });
    var kind = goal.kind;
    if (kind === 'dam') {
      var dams = actions.filter(function (cmd) { return cmd.type === 'dam'; });
      function wetNeighbors(cmd) {
        return DIRECTIONS.filter(function (dir) {
          var near = tile(s, cmd.x + dir[0], cmd.y + dir[1]);
          return near && near.wet;
        }).length;
      }
      return dams.sort(function (a, b) { return wetNeighbors(a) - wetNeighbors(b); })[0];
    }
    if (kind === 'bridge') return first('bridge') || nextChannelCut(s, dig);
    if (kind === 'water') {
      if (goal.option === 'after-dry' && !area.dry && area.storedWater < RELEASE_COST) return first('store-water');
      var plant = first('plant-crop');
      if (plant && s.cfg.goals.some(function (g) { return g.kind === 'harvest'; })) return plant;
      return nextChannelCut(s, dig) || first('release-water');
    }
    if (kind === 'harvest') return first('harvest') || first('plant-crop') || nextChannelCut(s, dig) || first('release-water') || first('bridge');
    if (kind === 'metal' || (kind === 'count' && !standardStock(s, goal.type) && (goal.type === 'stone' || goal.type === 'metal'))) {
      var mining = actions.filter(function (cmd) { return cmd.type === 'mine'; });
      function deepest(a, b) { return tile(s, b.x, b.y).depth - tile(s, a.x, a.y).depth; }
      mining.sort(deepest);
      if (mining.length && (kind === 'count' && goal.type === 'stone' || tile(s, mining[0].x, mining[0].y).depth >= 2)) return mining[0];
      return dig.sort(deepest)[0] || mining[0];
    }
    if (kind === 'room' || kind === 'heart') {
      var room = kind === 'heart' ? 'hut' : goal.option;
      return first('mark-room', room) || first('stamp', room);
    }
    if (kind === 'helper') return first('helper-gather') || first('helper-place');
    if (kind === 'monument') return monumentAction(s, goal, api);
    return null;
  }

  return { tools: TOOLS, blueprints: BLUEPRINTS, reasons: REASONS, init: init, advance: advance, terrainBlocked: terrainBlocked,
    removable: removable, remove: remove, check: check, use: use, countFeatures: countFeatures, eachAction: eachAction, goalHint: goalHint };
});
