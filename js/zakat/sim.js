/* Закат: 5 на 5 — симуляция матча: игроки, стрельба, бомба, боты, экономика */
(function (ZK) {
  'use strict';

  const R = ZK.RULES;
  const W = ZK.WEAPONS;

  function rayBox(ox, oy, oz, dx, dy, dz, b) {
    let tmin = 0, tmax = Infinity;
    const axes = [
      [ox, dx, b.x0, b.x1],
      [oy, dy, 0, b.h],
      [oz, dz, b.z0, b.z1]
    ];
    for (let i = 0; i < 3; i++) {
      const [o, d, lo, hi] = axes[i];
      if (Math.abs(d) < 1e-8) {
        if (o < lo || o > hi) return Infinity;
      } else {
        let t1 = (lo - o) / d, t2 = (hi - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return Infinity;
      }
    }
    return tmin;
  }

  function rayCylinder(ox, oy, oz, dx, dy, dz, cx, cz, y0, y1, rad) {
    const px = ox - cx, pz = oz - cz;
    const a = dx * dx + dz * dz;
    if (a < 1e-9) return Infinity;
    const b = 2 * (px * dx + pz * dz);
    const c = px * px + pz * pz - rad * rad;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return Infinity;
    const sq = Math.sqrt(disc);
    let t = (-b - sq) / (2 * a);
    if (t < 0) t = (-b + sq) / (2 * a);
    if (t < 0) return Infinity;
    const y = oy + dy * t;
    if (y < y0 || y > y1) return Infinity;
    return t;
  }

  function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, rad) {
    const px = ox - cx, py = oy - cy, pz = oz - cz;
    const b = px * dx + py * dy + pz * dz;
    const c = px * px + py * py + pz * pz - rad * rad;
    const disc = b * b - c;
    if (disc < 0) return Infinity;
    const t = -b - Math.sqrt(disc);
    return t >= 0 ? t : Infinity;
  }

  class Match {
    constructor(town, opts) {
      opts = opts || {};
      this.town = town;
      this.difficulty = ZK.BOTS[opts.difficulty] ? opts.difficulty : 'normal';
      this.botCfg = ZK.BOTS[this.difficulty];
      this.playerTeam = opts.playerTeam === 't' || opts.playerTeam === 'ct' ? opts.playerTeam : (Math.random() < 0.5 ? 't' : 'ct');
      this.events = [];
      this.time = 0;
      this.round = 0;
      this.score = { t: 0, ct: 0 };
      this.losses = { t: 0, ct: 0 };
      this.phase = 'buy';
      this.phaseT = R.buyTime;
      this.roundT = R.roundTime;
      this.plantT = 0;
      this.bomb = { carrier: null, x: 0, z: 0, planted: false, defused: false, site: null, timer: 0, dropId: null };
      this.drops = [];
      this.killfeed = [];
      this.roundLog = [];
      this.roundWinner = null;
      this.roundEndReason = '';
      this.matchOver = false;
      this.winner = null;
      this.targetSite = Math.random() < 0.5 ? 'A' : 'B';
      this.players = new Map();
      this.nextId = 1;

      const names = ZK.BOT_NAMES.slice().sort(() => Math.random() - 0.5);
      let ni = 0;
      for (const team of ['t', 'ct']) {
        for (let i = 0; i < R.teamSize; i++) {
          const isPlayer = team === this.playerTeam && i === 0;
          const p = this.makePlayer(isPlayer ? 1 : ++this.nextId, isPlayer ? 'Вы' : names[ni++], team, !isPlayer, i);
          this.players.set(p.id, p);
        }
      }
      this.me = this.players.get(1);
      this.startRound(true);
    }

    makePlayer(id, name, team, bot, spawnIndex) {
      const sp = this.town.spawns[team][spawnIndex % R.teamSize];
      return {
        id, name, team, bot, spawnIndex,
        x: sp.x, y: 0, z: sp.z, vx: 0, vy: 0, vz: 0,
        yaw: team === 't' ? Math.PI : 0, pitch: 0,
        hp: 100, armor: 0, helmet: false, alive: true,
        crouch: false, silent: false, ground: true,
        money: R.startMoney, kills: 0, deaths: 0, assists: 0, heads: 0, dmg: 0,
        plants: 0, defuses: 0,
        inv: [null, team === 't' ? 'grom' : 'p9', 'knife', null, null],
        grenades: 0, slot: 0,
        ammo: {}, nextShot: 0, reloadT: 0, recoil: 0, flashT: 0, inspectT: 0,
        plantProgress: 0, defuseProgress: 0,
        lastAttacker: null, lastHitT: 0,
        hasBomb: false,
        ai: {
          path: [], pathT: 0, target: null, seeT: 0, reactT: 0,
          goal: null, strafeDir: Math.random() < 0.5 ? -1 : 1,
          strafeT: 0, investigate: null, fireBurst: 0, site: null
        }
      };
    }

    emit(type, data) {
      this.events.push(Object.assign({ type }, data || {}));
      if (this.events.length > 400) this.events.splice(0, 100);
    }
    drainEvents() {
      const out = this.events;
      this.events = [];
      return out;
    }

    startRound(first) {
      this.round++;
      this.phase = 'buy';
      this.phaseT = first ? R.buyTime + 4 : R.buyTime;
      this.roundT = R.roundTime;
      this.bomb = { carrier: null, x: 0, z: 0, planted: false, defused: false, site: null, timer: 0, dropId: null };
      this.drops = [];
      this.plantT = 0;
      this.roundWinner = null;
      this.roundEndReason = '';
      this.targetSite = Math.random() < 0.5 ? 'A' : 'B';
      for (const p of this.town.pickups) p.active = true;

      const ts = [], cts = [];
      for (const p of this.players.values()) {
        const sp = this.town.spawns[p.team][p.spawnIndex % R.teamSize];
        p.x = sp.x; p.y = 0; p.z = sp.z;
        p.vx = p.vy = p.vz = 0;
        p.yaw = p.team === 't' ? Math.PI : 0;
        p.pitch = 0;
        const survived = !first && p.survivedRound;
        const kept = survived ? p.keptInv : null;
        p.hp = 100; p.armor = 0; p.helmet = false; p.alive = true;
        p.crouch = false; p.silent = false; p.ground = true;
        p.inv = kept ? kept.slice() : [null, p.team === 't' ? 'grom' : 'p9', 'knife', null, null];
        p.grenades = kept ? (kept[3] ? 1 : 0) : 0;
        p.slot = p.inv[0] ? 0 : 1;
        p.ammo = {}; p.reloadT = 0; p.nextShot = 0; p.recoil = 0;
        p.plantProgress = 0; p.defuseProgress = 0;
        p.lastAttacker = null; p.hasBomb = false;
        p.ai.path = []; p.ai.pathT = 0; p.ai.target = null;
        p.ai.investigate = null; p.ai.site = null; p.ai.reactT = 0;
        if (p.team === 't') ts.push(p); else cts.push(p);
      }
      const carrier = ts[Math.floor(Math.random() * ts.length)];
      carrier.hasBomb = true;
      carrier.inv[4] = 'bomb';
      this.bomb.carrier = carrier.id;

      for (const p of this.players.values()) if (p.bot) this.botBuy(p);
      this.emit('roundStart', { round: this.round, site: this.targetSite });
    }

    weaponOf(p) {
      const id = p.inv[p.slot];
      return id && W[id] ? W[id] : (p.slot === 3 && p.grenades > 0 ? W.grenade : null);
    }
    activeWeaponId(p) {
      if (p.slot === 3 && p.grenades > 0) return 'grenade';
      return p.inv[p.slot] || null;
    }
    ammoOf(p, wid) {
      const w = W[wid];
      if (!w || !w.mag) return null;
      if (!p.ammo[wid]) p.ammo[wid] = { mag: w.mag, res: w.res };
      return p.ammo[wid];
    }
    selectSlot(p, slot) {
      if (slot < 0 || slot > 4) return;
      if (slot === 3 && p.grenades <= 0) return;
      if (slot === 4 && !p.inv[4]) return;
      p.slot = slot;
      p.reloadT = 0;
      p.inspectT = 0;
      this.emit('slot', { id: p.id, slot });
    }

    // Покупка: возвращает строку ошибки или null при успехе
    buy(p, itemId) {
      if (!p.alive) return 'Вы погибли';
      if (this.phase !== 'buy' && !(p.team === 't' && p.z > 30) && !(p.team === 'ct' && p.z < -30)) return 'Закупка только на базе';
      const item = ZK.BUY.find(b => b.id === itemId);
      if (!item) return 'Нет в магазине';
      if (item.team && item.team !== p.team) return 'Недоступно вашей команде';
      const price = item.price !== undefined ? item.price : (W[itemId] ? W[itemId].price : 0);
      if (p.money < price) return 'Не хватает денег';
      let ok = false;
      if (itemId === 'armor') {
        if (p.armor >= 100) return 'Броня уже есть';
        p.armor = 100; ok = true;
      } else if (itemId === 'helmet') {
        if (p.armor >= 100 && p.helmet) return 'Снаряжение уже есть';
        p.armor = 100; p.helmet = true; ok = true;
      } else if (itemId === 'medkit') {
        if (p.hp >= 100) return 'Здоровье полное';
        p.hp = Math.min(100, p.hp + 60); ok = true;
      } else if (itemId === 'grenade') {
        if (p.grenades >= 2) return 'Не больше двух гранат';
        p.grenades++; p.inv[3] = 'grenade'; ok = true;
      } else if (itemId === 'kit') {
        if (p.inv[4]) return 'Слот занят';
        p.inv[4] = 'kit'; ok = true;
      } else {
        const w = W[itemId];
        if (!w || w.special) return 'Нельзя купить';
        const slot = w.slot;
        if (p.inv[slot] === itemId) return 'Уже есть';
        p.inv[slot] = itemId;
        p.ammo[itemId] = { mag: w.mag, res: w.res };
        if (!p.inv[0] && slot === 0) p.slot = 0;
        ok = true;
      }
      if (!ok) return 'Не удалось купить';
      p.money = Math.max(0, p.money - price);
      this.emit('buy', { id: p.id, item: itemId, price });
      return null;
    }

    botBuy(p) {
      if (p.money >= 4700 && Math.random() < 0.35) this.buy(p, 'hawk');
      else if (p.money >= 3000) this.buy(p, p.team === 't' ? 'storm' : 'falcon');
      else if (p.money >= 1800) this.buy(p, 'pulse');
      else if (p.money >= 1250 && Math.random() < 0.5) this.buy(p, 'hornet');
      else if (p.money >= 1100 && Math.random() < 0.25) this.buy(p, 'ram');
      else if (p.money >= 700 && Math.random() < 0.35) this.buy(p, 'magnum');
      if (p.money >= 1000 && Math.random() < 0.45) this.buy(p, 'helmet');
      else if (p.money >= 650 && Math.random() < 0.6) this.buy(p, 'armor');
      if (p.team === 'ct' && p.money >= 400 && Math.random() < 0.6) this.buy(p, 'kit');
      if (p.money >= 300 && Math.random() < 0.5) this.buy(p, 'grenade');
      p.slot = p.inv[0] ? 0 : 1;
    }

    dropWeapon(p) {
      const wid = p.slot === 0 ? p.inv[0] : p.slot === 1 ? p.inv[1] : null;
      if (!wid || wid === 'knife') return false;
      const am = p.ammo[wid] ? Object.assign({}, p.ammo[wid]) : null;
      const dx = Math.sin(p.yaw), dz = Math.cos(p.yaw);
      this.drops.push({ id: 'd' + Math.random().toString(36).slice(2, 8), kind: 'weapon', wid, ammo: am, x: p.x + dx * 1.1, z: p.z + dz * 1.1, t: this.time });
      p.inv[p.slot] = null;
      if (p.slot === 0) p.slot = 1;
      this.emit('drop', { id: p.id, wid });
      return true;
    }

    dropBomb(p) {
      if (!p.hasBomb) return;
      p.hasBomb = false;
      p.inv[4] = null;
      this.bomb.carrier = null;
      this.bomb.x = p.x; this.bomb.z = p.z;
      const did = 'bomb_' + this.round;
      this.bomb.dropId = did;
      this.drops.push({ id: did, kind: 'bomb', x: p.x, z: p.z, t: this.time });
      this.emit('bombDrop', { x: p.x, z: p.z });
    }

    throwGrenade(p) {
      if (p.grenades <= 0 || !p.alive) return false;
      const w = W.grenade;
      if (this.time < p.nextShot) return false;
      p.grenades--;
      if (p.grenades <= 0) p.inv[3] = null;
      p.nextShot = this.time + w.rate;
      p.flashT = 0.12;
      const dx = -Math.sin(p.yaw) * Math.cos(p.pitch);
      const dy = Math.sin(p.pitch) + 0.18;
      const dz = -Math.cos(p.yaw) * Math.cos(p.pitch);
      const speed = 17;
      let gx = p.x + dx * 0.6, gy = R.eye, gz = p.z + dz * 0.6;
      let t = 0, step = 0.04;
      while (t < 1.8) {
        gx += dx * speed * step;
        gz += dz * speed * step;
        gy += (dy * speed - 11 * t) * step;
        t += step;
        if (gy <= 0.15 || ZK.Town.hitsSolid(gx, gz, 0.2, this.town.boxes, 0.8)) break;
      }
      this.emit('throw', { id: p.id, x: gx, z: gz });
      this.explodeAt(gx, gz, 7.5, w.dmg, 'grenade');
      if (p.slot === 3) p.slot = p.inv[0] ? 0 : 1;
      return true;
    }

    explodeAt(x, z, radius, maxDmg, source) {
      this.emit('explosion', { x, z, radius, source });
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d > radius) continue;
        let dmg = maxDmg * (1 - d / radius);
        if (dmg > 10) dmg = this.applyDamage(p, dmg, false, null, source);
      }
    }

    rayWall(ox, oy, oz, dx, dy, dz, maxDist) {
      let best = maxDist;
      const boxes = this.town.boxes;
      for (let i = 0; i < boxes.length; i++) {
        const t = rayBox(ox, oy, oz, dx, dy, dz, boxes[i]);
        if (t < best) best = t;
      }
      return best;
    }

    los(a, b, ay, by) {
      const dx = b.x - a.x, dy = (by || R.eye) - (ay || R.eye), dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.01) return true;
      const t = this.rayWall(a.x, ay || R.eye, a.z, dx / len, dy / len, dz / len, len);
      return t >= len - 0.15;
    }

    castShot(p, spread) {
      const ox = p.x, oy = p.y + (p.crouch ? R.crouchEye : R.eye), oz = p.z;
      const yaw = p.yaw + (Math.random() - 0.5) * 2 * spread;
      const pitch = p.pitch + (Math.random() - 0.5) * 2 * spread;
      const dx = -Math.sin(yaw) * Math.cos(pitch);
      const dy = Math.sin(pitch);
      const dz = -Math.cos(yaw) * Math.cos(pitch);
      return { ox, oy, oz, dx, dy, dz, yaw, pitch };
    }

    fire(p) {
      if (!p.alive || this.phase === 'end' || this.matchOver) return false;
      const wid = this.activeWeaponId(p);
      if (!wid) return false;
      if (wid === 'grenade') return this.throwGrenade(p);
      const w = W[wid];
      if (!w || w.special || w.melee) return this.melee(p);
      if (p.reloadT > 0 || this.time < p.nextShot) return false;
      const am = this.ammoOf(p, wid);
      if (am.mag <= 0) { this.startReload(p); return false; }
      am.mag--;
      for (const q of this.players.values()) if (q.bot && q.alive && q !== p) this.hearShot(q, p.x, p.z);
      p.nextShot = this.time + w.rate;
      p.flashT = 0.06;
      p.recoil = Math.min(1.2, p.recoil + (w.scope ? 0.5 : 0.22));

      const moveFactor = Math.min(1, Math.hypot(p.vx, p.vz) / R.walk);
      let spread = w.spread + moveFactor * 0.011 + (p.ground ? 0 : 0.065) + p.recoil * 0.005;
      if (p.crouch) spread *= 0.65;
      if (p.slot !== 0 && !w.scope) spread *= 0.85;
      const pellets = w.pellets || 1;
      let hitAny = null;

      for (let k = 0; k < pellets; k++) {
        const s = this.castShot(p, spread);
        const wallT = this.rayWall(s.ox, s.oy, s.oz, s.dx, s.dy, s.dz, w.range + 12);
        let best = { t: wallT, p: null, head: false };
        for (const q of this.players.values()) {
          if (!q.alive || q.team === p.team || q.id === p.id) continue;
          const yTop = q.y + (q.crouch ? 1.28 : 1.8);
          const headY = q.y + (q.crouch ? 1.08 : 1.62);
          const th = raySphere(s.ox, s.oy, s.oz, s.dx, s.dy, s.dz, q.x, headY, q.z, 0.22);
          const tb = rayCylinder(s.ox, s.oy, s.oz, s.dx, s.dy, s.dz, q.x, q.z, q.y + 0.05, yTop - 0.16, R.radius);
          if (th < best.t && th < wallT) best = { t: th, p: q, head: true };
          else if (tb < best.t && tb < wallT) best = { t: tb, p: q, head: false };
        }
        const ex = s.ox + s.dx * best.t, ey = s.oy + s.dy * best.t, ez = s.oz + s.dz * best.t;
        let dmg = w.dmg;
        if (best.p) {
          const dist = Math.hypot(best.p.x - p.x, best.p.z - p.z);
          if (dist > 28 && !w.scope) dmg *= Math.max(0.55, 1 - (dist - 28) * 0.012);
          if (best.head) dmg *= R.headMult;
          const dealt = this.applyDamage(best.p, dmg, best.head, p, wid);
          hitAny = { id: best.p.id, head: best.head, dmg: dealt, killed: !best.p.alive };
          this.emit('impact', { x: ex, y: ey, z: ez, blood: true });
        } else if (best.t <= w.range) {
          this.emit('impact', { x: ex, y: ey, z: ez, blood: false });
        }
        this.emit('tracer', {
          x1: s.ox - s.dx * 0.15, y1: s.oy - 0.1, z1: s.oz - s.dz * 0.15,
          x2: ex, y2: ey, z2: ez, wid
        });
      }
      const md = 1.65 + Math.sin(p.yaw) * 0.25, my = p.y + (p.crouch ? 0.98 : 1.36), mz = p.z + Math.cos(p.yaw) * 0.25;
      this.emit('shot', { id: p.id, x: p.x, z: p.z, wid, mx: md, my, mz });
      if (hitAny) this.emit('hit', Object.assign({ shooter: p.id }, hitAny));
      if (am.mag === 0 && am.res > 0) this.startReload(p);
      return true;
    }

    melee(p) {
      if (this.time < p.nextShot) return false;
      p.nextShot = this.time + W.knife.rate;
      p.flashT = 0.1;
      let best = null, bd = W.knife.range;
      const dx = -Math.sin(p.yaw), dz = -Math.cos(p.yaw);
      for (const q of this.players.values()) {
        if (!q.alive || q.team === p.team) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < bd && (q.x - p.x) * dx + (q.z - p.z) * dz > d * 0.4) { best = q; bd = d; }
      }
      if (best) {
        const dealt = this.applyDamage(best, W.knife.dmg, false, p, 'knife');
        this.emit('hit', { shooter: p.id, id: best.id, head: false, dmg: dealt, killed: !best.alive });
      }
      this.emit('shot', { id: p.id, x: p.x, z: p.z, wid: 'knife', mx: p.x, my: p.y + 1.2, mz: p.z });
      return true;
    }

    applyDamage(victim, dmg, head, attacker, wid) {
      if (!victim.alive || this.matchOver) return 0;
      let d = dmg;
      if (victim.armor > 0 && (!head || victim.helmet)) {
        const absorbed = Math.min(victim.armor, d * R.armorAbsorb);
        victim.armor -= absorbed;
        d -= absorbed;
      }
      d = Math.max(1, Math.round(d));
      victim.hp -= d;
      if (attacker) {
        attacker.dmg += Math.min(d, victim.hp + d);
        victim.lastAttacker = attacker;
        victim.lastHitT = this.time;
      }
      this.emit('damage', { id: victim.id, dmg: d, head, from: attacker ? attacker.id : null });
      if (victim.hp <= 0) {
        victim.hp = 0;
        victim.alive = false;
        victim.deaths++;
        if (attacker && attacker.team !== victim.team) {
          attacker.kills++;
          if (head) attacker.heads++;
          attacker.money = Math.min(R.maxMoney, attacker.money + R.killMoney + (head ? R.headMoney : 0));
          this.emit('kill', { killer: attacker.id, victim: victim.id, head, wid });
          this.killfeed.push({ killer: attacker.name, victim: victim.name, team: attacker.team, head, wid, t: this.time });
          if (this.killfeed.length > 6) this.killfeed.shift();
        } else {
          this.emit('kill', { killer: null, victim: victim.id, head: false, wid });
          this.killfeed.push({ killer: '', victim: victim.name, team: victim.team, head: false, wid, t: this.time });
        }
        if (victim.slot === 0 && victim.inv[0]) {
          const am = victim.ammo[victim.inv[0]];
          this.drops.push({ id: 'd' + Math.random().toString(36).slice(2, 8), kind: 'weapon', wid: victim.inv[0], ammo: am ? Object.assign({}, am) : null, x: victim.x, z: victim.z, t: this.time });
        }
        if (victim.hasBomb) this.dropBomb(victim);
        // Сохраняем снаряжение победившему раунд игроку на следующий раунд
        victim.survivedRound = false;
        victim.keptInv = null;
      }
      return d;
    }

    startReload(p) {
      const wid = this.activeWeaponId(p);
      if (!wid || !W[wid] || !W[wid].mag) return;
      const am = this.ammoOf(p, wid);
      if (am.mag >= W[wid].mag || am.res <= 0 || p.reloadT > 0) return;
      p.reloadT = wid === 'hawk' ? 2.4 : wid === 'magnum' ? 1.8 : 1.9;
      p.reloadWid = wid;
      this.emit('reload', { id: p.id, wid });
    }

    // Движение с разрезом по осям: не даёт проходить сквозь стены и ящики
    move(p, mx, mz, dt, opts) {
      opts = opts || {};
      if (!p.alive || this.phase === 'end') return;
      const len = Math.hypot(mx, mz);
      if (len > 0.001) { mx /= len; mz /= len; }
      const w = this.weaponOf(p);
      let speed = opts.speed !== undefined ? opts.speed : R.walk * (w && w.speed ? w.speed : 1);
      if (p.crouch) speed = R.crouch;
      else if (opts.silent) speed = R.silent;
      else if (opts.sprint) speed = R.sprint;
      if (w && w.scope && p.aiming) speed *= 0.5;
      p.vx = mx * speed;
      p.vz = mz * speed;
      p.silent = !!opts.silent;
      const step = 0.12;
      const total = Math.hypot(p.vx, p.vz) * dt;
      const iters = Math.max(1, Math.ceil(total / step));
      for (let i = 0; i < iters; i++) {
        const dx = p.vx * dt / iters, dz = p.vz * dt / iters;
        if (!this.blocked(p.x + dx, p.z, p)) p.x += dx;
        if (!this.blocked(p.x, p.z + dz, p)) p.z += dz;
      }
      p.x = ZK.clamp(p.x, -44.5, 44.5);
      p.z = ZK.clamp(p.z, -44.5, 44.5);
      // Прыжок и гравитация
      if (!p.ground || opts.jump) {
        if (opts.jump && p.ground) { p.vy = R.jump; p.ground = false; }
        p.vy -= R.gravity * dt;
        p.y += p.vy * dt;
        if (p.y <= 0) { p.y = 0; p.vy = 0; p.ground = true; }
      }
      if (speed > 1 && p.ground) {
        const prev = p.stepDist || 0;
        p.stepDist = prev + total;
        if (p.stepDist > (p.silent ? 3.1 : 2.1)) {
          p.stepDist = 0;
          this.emit('step', { id: p.id, x: p.x, z: p.z, silent: p.silent });
        }
      }
    }

    blocked(x, z, p) {
      const r = R.radius;
      for (let i = 0; i < this.town.boxes.length; i++) {
        const b = this.town.boxes[i];
        if (b.h <= p.y + 0.1) continue;
        if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return true;
      }
      return false;
    }

    // Взаимодействие E: установка / разминирование / подбор
    use(p, holding, dt) {
      if (!p.alive || this.phase === 'end' || this.matchOver) return null;
      p.plantProgress = 0;
      p.defuseProgress = 0;
      if (!holding) return null;
      const b = this.bomb;
      if (p.team === 't' && p.hasBomb && !b.planted) {
        const site = this.town.sites.find(s => Math.hypot(p.x - s.x, p.z - s.z) <= R.siteRadius);
        if (site) {
          p.plantProgress += dt / R.plantTime;
          if (p.plantProgress >= 1) {
            p.plantProgress = 0;
            p.hasBomb = false;
            p.inv[4] = null;
            b.carrier = null;
            b.planted = true;
            b.site = site.id;
            b.x = p.x; b.z = p.z;
            b.timer = R.bombTime;
            p.plants++;
            p.money = Math.min(R.maxMoney, p.money + R.plantMoney);
            this.emit('plant', { id: p.id, site: site.id, x: p.x, z: p.z });
            return 'plant';
          }
          return 'planting';
        }
      }
      if (p.team === 'ct' && b.planted && !b.defused) {
        if (Math.hypot(p.x - b.x, p.z - b.z) <= 2.8) {
          const time = p.inv[4] === 'kit' ? R.kitDefuseTime : R.defuseTime;
          p.defuseProgress += dt / time;
          if (p.defuseProgress >= 1) {
            p.defuseProgress = 0;
            b.defused = true;
            p.defuses++;
            p.money = Math.min(R.maxMoney, p.money + R.defuseMoney);
            this.emit('defuse', { id: p.id, x: b.x, z: b.z });
            this.endRound('ct', 'Заряд обезврежен');
            return 'defuse';
          }
          return 'defusing';
        }
      }
      // Подбор предметов и оружия
      let best = null, bd = R.pickupDist;
      for (const d of this.drops) {
        const dist = Math.hypot(p.x - d.x, p.z - d.z);
        if (dist < bd) {
          if (d.kind === 'bomb' && p.team !== 't') continue;
          if (d.kind === 'weapon' && p.inv[W[d.wid].slot]) continue;
          best = d; bd = dist;
        }
      }
      for (const pk of this.town.pickups) {
        if (!pk.active) continue;
        const dist = Math.hypot(p.x - pk.x, p.z - pk.z);
        if (dist < bd) { best = Object.assign({ kind: 'pickup', px: pk }, pk); bd = dist; }
      }
      if (best) this.pickup(p, best);
      return null;
    }

    pickup(p, d) {
      if (d.kind === 'bomb') {
        p.hasBomb = true; p.inv[4] = 'bomb';
        this.bomb.carrier = p.id;
        this.drops = this.drops.filter(x => x !== d);
        this.emit('pickup', { id: p.id, item: 'bomb' });
        return;
      }
      if (d.kind === 'weapon') {
        const w = W[d.wid];
        p.inv[w.slot] = d.wid;
        p.ammo[d.wid] = d.ammo ? Object.assign({}, d.ammo) : { mag: w.mag, res: w.res };
        p.slot = w.slot;
        this.drops = this.drops.filter(x => x !== d);
        this.emit('pickup', { id: p.id, item: d.wid });
        return;
      }
      if (d.kind === 'pickup') {
        const pk = d.px;
        if (pk.type === 'armor') { p.armor = 100; p.helmet = true; }
        else if (pk.type === 'medkit') { p.hp = Math.min(100, p.hp + 60); }
        else if (pk.type === 'grenade') { p.grenades = Math.min(2, p.grenades + 1); p.inv[3] = 'grenade'; }
        pk.active = false;
        this.emit('pickup', { id: p.id, item: pk.type, x: pk.x, z: pk.z });
      }
    }

    endRound(team, reason) {
      if (this.phase === 'end' || this.matchOver) return;
      this.phase = 'end';
      this.phaseT = 4.2;
      this.roundWinner = team;
      this.roundEndReason = reason;
      this.score[team]++;
      const win = team, lose = team === 't' ? 'ct' : 't';
      this.losses[lose] = Math.min(4, this.losses[lose] + 1);
      this.losses[win] = 0;
      for (const p of this.players.values()) {
        p.survivedRound = p.alive;
        p.keptInv = p.alive ? p.inv.slice() : null;
        if (p.team === win) p.money = Math.min(R.maxMoney, p.money + R.winMoney);
        else p.money = Math.min(R.maxMoney, p.money + Math.min(R.lossMax, R.lossBase + (this.losses[lose] - 1) * R.lossStep));
      }
      this.roundLog.push({ round: this.round, winner: team, reason, score: Object.assign({}, this.score) });
      this.emit('roundEnd', { team, reason, score: Object.assign({}, this.score) });
      if (this.score[team] >= R.wins) {
        this.matchOver = true;
        this.winner = team;
        this.emit('matchEnd', { winner: team, score: Object.assign({}, this.score), me: this.snapshotMe() });
      }
    }

    snapshotMe() {
      const p = this.me;
      return {
        kills: p.kills, deaths: p.deaths, heads: p.heads, dmg: Math.round(p.dmg),
        plants: p.plants, defuses: p.defuses, team: p.team, won: this.winner === p.team
      };
    }

    tick(dt, controls) {
      if (this.matchOver) return;
      dt = Math.min(dt, 0.05);
      this.time += dt;
      this.phaseT -= dt;
      if (this.phase === 'end') {
        if (this.phaseT <= 0) this.startRound(false);
        return;
      }
      if (this.phase === 'buy' && this.phaseT <= 0) {
        this.phase = 'live';
        this.phaseT = this.roundT;
        this.emit('live', {});
      }
      if (this.phase === 'live') {
        this.roundT = this.phaseT;
        if (this.roundT <= 0 && !this.bomb.planted) this.endRound('ct', 'Время вышло');
      }

      // Игрок
      const me = this.me;
      if (me.alive && controls) {
        if (controls.mx !== undefined) {
          this.move(me, controls.mx, controls.mz, dt, {
            silent: controls.silent, sprint: controls.sprint,
            jump: controls.jump, speed: controls.speed
          });
        }
        me.yaw = controls.yaw !== undefined ? controls.yaw : me.yaw;
        me.pitch = controls.pitch !== undefined ? ZK.clamp(controls.pitch, -1.35, 1.35) : me.pitch;
        me.crouch = !!controls.crouch;
        me.aiming = !!controls.aim;
        if (controls.use !== undefined) this.use(me, controls.use, dt);
        if (controls.fire) this.fire(me);
        if (controls.reload) this.startReload(me);
        if (controls.drop) this.dropWeapon(me);
        if (controls.selectSlot !== undefined) this.selectSlot(me, controls.selectSlot);
        if (controls.inspect) me.inspectT = 1.1;
      }

      // Боты
      for (const p of this.players.values()) if (p.bot && p.alive) this.tickBot(p, dt);

      // Перезарядка и отдача всех игроков
      for (const p of this.players.values()) {
        if (p.reloadT > 0) {
          p.reloadT -= dt;
          if (p.reloadT <= 0) {
            p.reloadT = 0;
            const wid = p.reloadWid;
            if (wid && p.ammo[wid]) {
              const w = W[wid], am = p.ammo[wid];
              const take = Math.min(w.mag - am.mag, am.res);
              am.mag += take; am.res -= take;
              this.emit('reloaded', { id: p.id, wid });
            }
          }
        }
        p.recoil = Math.max(0, p.recoil - dt * 2.6);
        p.flashT = Math.max(0, p.flashT - dt);
        p.inspectT = Math.max(0, p.inspectT - dt);
      }

      // Таймер заряда
      if (this.bomb.planted && !this.bomb.defused) {
        this.bomb.timer -= dt;
        if (this.bomb.timer <= 0) {
          this.bomb.timer = 0;
          this.emit('bombExplode', { x: this.bomb.x, z: this.bomb.z });
          this.explodeAt(this.bomb.x, this.bomb.z, 15, 480, 'bomb');
          this.endRound('t', 'Заряд взорвался');
        }
      }

      // Условия победы в раунде
      if (this.phase === 'live') {
        const alive = { t: 0, ct: 0 };
        for (const p of this.players.values()) if (p.alive) alive[p.team]++;
        if (alive.ct === 0) this.endRound('t', 'Спецназ уничтожен');
        else if (alive.t === 0 && !this.bomb.planted) this.endRound('ct', 'Налётчики уничтожены');
      }
      this.killfeed = this.killfeed.filter(k => this.time - k.t < 6);
    }

    /* ---------------- ИИ ботов ---------------- */
    tickBot(p, dt) {
      const ai = p.ai, cfg = this.botCfg, b = this.bomb;
      ai.pathT -= dt;
      ai.strafeT -= dt;
      if (ai.strafeT <= 0) { ai.strafeT = ZK.rand(0.5, 1.4); ai.strafeDir *= -1; }

      // Поиск ближайшего видимого врага
      let enemy = null, ed = 70;
      for (const q of this.players.values()) {
        if (!q.alive || q.team === p.team) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < ed && this.los(p, q)) { enemy = q; ed = d; }
      }
      if (enemy) {
        if (ai.target !== enemy.id) { ai.target = enemy.id; ai.reactT = cfg.react * ZK.rand(0.7, 1.3); }
        ai.reactT -= dt;
        const tx = enemy.x - p.x, tz = enemy.z - p.z;
        const wantYaw = Math.atan2(-tx, -tz);
        const wantPitch = Math.atan2((enemy.y + (enemy.crouch ? 1.05 : 1.48)) - (p.y + R.eye), Math.hypot(tx, tz));
        const turn = ZK.clamp(dt * 9, 0, 1);
        p.yaw += ZK.angDiff ? ZK.angDiff(p.yaw, wantYaw) * turn : Math.atan2(Math.sin(wantYaw - p.yaw), Math.cos(wantYaw - p.yaw)) * turn;
        p.pitch += (wantPitch - p.pitch) * turn;
        // Стрельба с ошибкой в зависимости от сложности
        const spread = cfg.aim * (1 + ed / 90) + (p.recoil * 0.006);
        p.yaw += (Math.random() - 0.5) * spread;
        if (ai.reactT <= 0 && ed < 58) {
          const wid = this.activeWeaponId(p);
          if (wid === 'grenade' && ed < 18 && ed > 7) this.fire(p);
          else if (wid && W[wid] && !W[wid].special) this.fire(p);
        }
        // Стрейф и дистанция
        const sdx = -Math.cos(p.yaw) * ai.strafeDir, sdz = Math.sin(p.yaw) * ai.strafeDir;
        const approach = ed > 22 ? 0.7 : ed < 6 ? -0.6 : 0;
        this.move(p, sdx * cfg.strafe + Math.sin(p.yaw) * approach, sdz * cfg.strafe + Math.cos(p.yaw) * approach, dt, {});
        ai.pathT = 0;
        return;
      }
      ai.target = null;

      // Выбор цели
      let goal = null, action = null;
      if (p.team === 't') {
        const site = this.town.sites.find(s => s.id === this.targetSite) || this.town.sites[0];
        ai.site = site;
        if (b.planted) { goal = { x: b.x, z: b.z }; action = 'guard'; }
        else if (p.hasBomb) { goal = { x: site.x, z: site.z }; action = 'plant'; }
        else {
          const carrier = this.players.get(b.carrier);
          if (carrier && carrier.alive) {
            goal = { x: carrier.x + ZK.rand(-4, 4), z: carrier.z + ZK.rand(-4, 4) };
          } else {
            goal = { x: site.x + ZK.rand(-5, 5), z: site.z + ZK.rand(-5, 5) };
          }
          action = 'escort';
        }
      } else {
        if (b.planted) {
          goal = { x: b.x, z: b.z }; action = 'defuse';
        } else {
          const site = this.town.sites[p.spawnIndex % 2 === 0 ? 0 : 1];
          if (p.spawnIndex >= 3) goal = { x: ZK.rand(-5, 5), z: ZK.rand(-8, 8) };
          else goal = { x: site.x + ZK.rand(-4.5, 4.5), z: site.z + ZK.rand(-4.5, 4.5) };
          action = 'hold';
        }
      }
      if (ai.investigate) {
        goal = ai.investigate;
        if (Math.hypot(p.x - goal.x, p.z - goal.z) < 3) ai.investigate = null;
      }

      if (action === 'plant' && p.hasBomb) {
        const site = ai.site;
        if (Math.hypot(p.x - site.x, p.z - site.z) <= R.siteRadius - 0.5) {
          this.use(p, true, dt);
          this.move(p, 0, 0, dt, {});
          return;
        }
      }
      if (action === 'defuse' && b.planted && Math.hypot(p.x - b.x, p.z - b.z) <= 2.4) {
        this.use(p, true, dt);
        this.move(p, 0, 0, dt, {});
        return;
      }

      if (!goal) return;
      if (ai.pathT <= 0 || !ai.path.length) {
        ai.path = this.town.nav.path(p, goal);
        ai.pathT = ZK.rand(0.5, 0.95);
      }
      while (ai.path.length > 1 && Math.hypot(ai.path[0].x - p.x, ai.path[0].z - p.z) < 1.5) ai.path.shift();
      const wp = ai.path[0] || goal;
      const dx = wp.x - p.x, dz = wp.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.3) {
        const wantYaw = Math.atan2(-dx, -dz);
        p.yaw += Math.atan2(Math.sin(wantYaw - p.yaw), Math.cos(wantYaw - p.yaw)) * ZK.clamp(dt * 8, 0, 1);
        this.move(p, dx, dz, dt, {});
      } else {
        this.move(p, 0, 0, dt, {});
      }
    }

    hearShot(p, x, z) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < this.botCfg.hearing && !p.ai.target) p.ai.investigate = { x, z };
    }
  }

  ZK.Sim = { Match, rayBox, rayCylinder, raySphere };
})(window.ZK = window.ZK || {});
