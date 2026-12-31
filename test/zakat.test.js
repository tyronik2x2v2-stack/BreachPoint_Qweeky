'use strict';
// Проверка симуляции «Закат: 5 на 5» в Node: загрузка модулей без DOM и прогон матча.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadZK() {
  const ctx = { console, Math, Date, setTimeout, clearTimeout };
  ctx.window = ctx;
  ctx.localStorage = { getItem: () => null, setItem: () => {} };
  vm.createContext(ctx);
  for (const f of ['config.js', 'town.js', 'sim.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'zakat', f), 'utf8');
    vm.runInContext(src, ctx, { filename: f });
  }
  return ctx.ZK;
}

test('город строится, точки и спавны на месте', () => {
  const ZK = loadZK();
  for (let i = 0; i < 5; i++) {
    const town = ZK.Town.generate(1000 + i * 17);
    assert.ok(town.boxes.length > 20, 'есть здания');
    assert.strictEqual(JSON.stringify(town.sites.map(s => s.id)), '["A","B"]');
    assert.strictEqual(town.spawns.t.length, 5);
    assert.strictEqual(town.spawns.ct.length, 5);
    assert.ok(town.pickups.length > 0, 'есть предметы');
  }
});

test('матч: раунды идут, управление не падает, счёт меняется', () => {
  const ZK = loadZK();
  const town = ZK.Town.generate(4242);
  const m = new ZK.Sim.Match(town, { difficulty: 'normal', playerTeam: 't' });
  let t = 0, endSeen = false, rounds = new Set();
  for (let step = 0; step < 60 * 150 && !m.matchOver; step++) {
    const c = { mx: Math.sin(step / 40), mz: Math.cos(step / 50), yaw: step * 0.01, pitch: 0,
      fire: step % 7 < 3, aim: step % 90 < 20, reload: step % 300 === 0, use: step % 200 < 40,
      jump: step % 150 === 0, crouch: step % 400 < 60, silent: step % 500 < 80 };
    m.tick(1 / 60, c);
    rounds.add(m.round);
    for (const e of m.drainEvents()) if (e.type === 'matchEnd') endSeen = true;
    t += 1 / 60;
  }
  assert.ok(rounds.size >= 2, 'прошло больше одного раунда');
  assert.ok(m.score.t + m.score.ct > 0, 'кто-то выиграл раунд');
  assert.ok(m.matchOver || rounds.size > 1);
  assert.ok(Number.isFinite(m.me.x) && Number.isFinite(m.me.z), 'координаты конечны');
  for (const p of m.players.values()) {
    assert.ok(p.x > -60 && p.x < 60 && p.z > -60 && p.z < 60, 'игрок внутри карты: ' + p.name);
  }
});

test('матч доигрывается до победы', () => {
  const ZK = loadZK();
  const town = ZK.Town.generate(77);
  const m = new ZK.Sim.Match(town, { difficulty: 'hard', playerTeam: 'ct' });
  let ended = false;
  for (let step = 0; step < 60 * 60 * 60 * 3 && !ended; step++) {
    m.tick(1 / 60, { mx: 0, mz: 0, yaw: 0, pitch: 0, fire: false });
    for (const e of m.drainEvents()) if (e.type === 'matchEnd') ended = true;
  }
  assert.ok(ended, 'матч должен завершиться');
  assert.ok(Math.max(m.score.t, m.score.ct) >= ZK.RULES.wins);
});
