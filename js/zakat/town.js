/* Закат: 5 на 5 — процедурный городок, коллизии и навигация */
(function (ZK) {
  'use strict';

  const R = ZK.RULES;
  const HALF = 46;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function rectsOverlap(a, b, pad) {
    return a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.z0 - pad < b.z1 && a.z1 + pad > b.z0;
  }

  // Зарезервированные проспекты, чтобы городок всегда простреливался и обходился
  function corridors() {
    return [
      { x0: -2.8, x1: 2.8, z0: -HALF, z1: HALF },      // центральная улица
      { x0: -17.5, x1: -12, z0: -HALF, z1: HALF },     // левая улица
      { x0: 12, x1: 17.5, z0: -HALF, z1: HALF },       // правая улица
      { x0: -HALF, x1: HALF, z0: -2.8, z1: 2.8 },      // поперечная центральная
      { x0: -HALF, x1: HALF, z0: -26, z1: -21 },       // северная
      { x0: -HALF, x1: HALF, z0: 21, z1: 26 }          // южная
    ];
  }

  function spawnZone(team) {
    return team === 't'
      ? { x0: -10, x1: 10, z0: 33, z1: 43 }
      : { x0: -10, x1: 10, z0: -43, z1: -33 };
  }

  const SITES = [
    { id: 'A', x: -28, z: -13.5 },
    { id: 'B', x: 28, z: -13.5 }
  ];

  const SPAWNS = {
    t: [
      { x: -6, z: 39 }, { x: -3, z: 40 }, { x: 0, z: 40.5 },
      { x: 3, z: 40 }, { x: 6, z: 39 }
    ],
    ct: [
      { x: -6, z: -39 }, { x: -3, z: -40 }, { x: 0, z: -40.5 },
      { x: 3, z: -40 }, { x: 6, z: -39 }
    ]
  };

  function siteRect(site, pad) {
    return { x0: site.x - pad, x1: site.x + pad, z0: site.z - pad, z1: site.z + pad };
  }

  function pointInBox(x, z, b, pad) {
    return x >= b.x0 - pad && x <= b.x1 + pad && z >= b.z0 - pad && z <= b.z1 + pad;
  }

  function hitsSolid(x, z, r, boxes, minH) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (minH && b.h < minH) continue;
      if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return b;
    }
    return null;
  }

  function generateNav(boxes) {
    const step = 2;
    const min = -HALF + 1.5;
    const n = Math.floor((HALF * 2 - 3) / step) + 1;
    const walk = new Uint8Array(n * n);
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const x = min + ix * step, z = min + iz * step;
        walk[iz * n + ix] = hitsSolid(x, z, R.radius + 0.25, boxes, 1.15) ? 0 : 1;
      }
    }
    const idx = (ix, iz) => iz * n + ix;
    const toGrid = (x, z) => ({
      ix: ZK.clamp(Math.round((x - min) / step), 0, n - 1),
      iz: ZK.clamp(Math.round((z - min) / step), 0, n - 1)
    });
    function nearestWalkable(ix, iz) {
      if (walk[idx(ix, iz)]) return { ix, iz };
      for (let rad = 1; rad <= 6; rad++) {
        for (let dz = -rad; dz <= rad; dz++) {
          for (let dx = -rad; dx <= rad; dx++) {
            const nx = ix + dx, nz = iz + dz;
            if (nx >= 0 && nx < n && nz >= 0 && nz < n && walk[idx(nx, nz)]) return { ix: nx, iz: nz };
          }
        }
      }
      return null;
    }
    function node(x, z) {
      const g = toGrid(x, z);
      return nearestWalkable(g.ix, g.iz);
    }
    function reach(from, to) {
      const a = node(from.x, from.z), b = node(to.x, to.z);
      if (!a || !b) return false;
      const seen = new Uint8Array(n * n);
      const q = [idx(a.ix, a.iz)];
      seen[q[0]] = 1;
      const target = idx(b.ix, b.iz);
      for (let head = 0; head < q.length; head++) {
        const cur = q[head];
        if (cur === target) return true;
        const cx = cur % n, cz = (cur / n) | 0;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let d = 0; d < 4; d++) {
          const nx = cx + dirs[d][0], nz = cz + dirs[d][1];
          if (nx < 0 || nx >= n || nz < 0 || nz >= n) continue;
          const ni = idx(nx, nz);
          if (seen[ni] || !walk[ni]) continue;
          seen[ni] = 1;
          q.push(ni);
        }
      }
      return false;
    }

    // A* по сетке: даёт ботам обход зданий вместо движения стеной
    function path(from, to) {
      const a = node(from.x, from.z), b = node(to.x, to.z);
      if (!a || !b) return [{ x: to.x, z: to.z }];
      const s = idx(a.ix, a.iz), t = idx(b.ix, b.iz);
      if (s === t) return [{ x: to.x, z: to.z }];
      const total = n * n;
      const gScore = new Float32Array(total).fill(Infinity);
      const fScore = new Float32Array(total).fill(Infinity);
      const came = new Int32Array(total).fill(-1);
      const open = [s];
      const inOpen = new Uint8Array(total);
      inOpen[s] = 1;
      const h = (i) => {
        const dx = (i % n) - b.ix, dz = ((i / n) | 0) - b.iz;
        return Math.hypot(dx, dz);
      };
      gScore[s] = 0; fScore[s] = h(s);
      let iterations = 0;
      while (open.length && iterations++ < 4200) {
        let bi = 0;
        for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bi]]) bi = i;
        const cur = open.splice(bi, 1)[0];
        inOpen[cur] = 0;
        if (cur === t) break;
        const cx = cur % n, cz = (cur / n) | 0;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
        for (let d = 0; d < dirs.length; d++) {
          const nx = cx + dirs[d][0], nz = cz + dirs[d][1];
          if (nx < 0 || nx >= n || nz < 0 || nz >= n) continue;
          const ni = idx(nx, nz);
          if (!walk[ni]) continue;
          if (d >= 4 && (!walk[idx(cx + dirs[d][0], cz)] || !walk[idx(cx, cz + dirs[d][1])])) continue;
          const ng = gScore[cur] + (d >= 4 ? 1.414 : 1);
          if (ng < gScore[ni]) {
            came[ni] = cur;
            gScore[ni] = ng;
            fScore[ni] = ng + h(ni);
            if (!inOpen[ni]) { open.push(ni); inOpen[ni] = 1; }
          }
        }
      }
      if (came[t] < 0) return [{ x: to.x, z: to.z }];
      const chain = [];
      let cur = t;
      while (cur >= 0 && chain.length < 300) {
        chain.push({ x: min + (cur % n) * step, z: min + ((cur / n) | 0) * step });
        cur = came[cur];
      }
      chain.reverse();
      chain.push({ x: to.x, z: to.z });
      return chain;
    }

    return { n, step, min, walk, node, reach, path };
  }

  function buildAttempt(seed) {
    const rnd = mulberry32(seed);
    const rr = (a, b) => a + rnd() * (b - a);
    const boxes = [];
    const decos = [];
    const roads = corridors();
    const tSpawn = spawnZone('t'), ctSpawn = spawnZone('ct');
    const siteRects = SITES.map(s => siteRect(s, 7.6));

    // Периметр городка
    const W = 2.2, H = 7.5;
    boxes.push({ x0: -HALF - W, x1: -HALF, z0: -HALF - W, z1: HALF + W, h: H, kind: 'perimeter', tex: 'plaster' });
    boxes.push({ x0: HALF, x1: HALF + W, z0: -HALF - W, z1: HALF + W, h: H, kind: 'perimeter', tex: 'plaster' });
    boxes.push({ x0: -HALF, x1: HALF, z0: -HALF - W, z1: -HALF, h: H, kind: 'perimeter', tex: 'plaster' });
    boxes.push({ x0: -HALF, x1: HALF, z0: HALF, z1: HALF + W, h: H, kind: 'perimeter', tex: 'plaster' });

    const palette = ['plaster', 'brick', 'concrete', 'plaster', 'stone'];
    const tints = [0xd9a878, 0xc98b62, 0xe0bb91, 0xbf7f5c, 0xd2a07a, 0xc79a77];

    // Здания: отсеиваем по улицам, точкам A/B и спавнам
    for (let tries = 0; tries < 260 && boxes.length < 66; tries++) {
      const w = rr(6.5, 11.5), d = rr(6.5, 11.5), h = rr(4.6, 10.5);
      const cx = rr(-40 + w / 2, 40 - w / 2), cz = rr(-40 + d / 2, 40 - d / 2);
      const b = { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 };
      let bad = false;
      for (const r of roads) if (rectsOverlap(b, r, 0.4)) { bad = true; break; }
      if (bad) continue;
      for (const s of [tSpawn, ctSpawn, ...siteRects]) if (rectsOverlap(b, s, 0.5)) { bad = true; break; }
      if (bad) continue;
      for (let i = 4; i < boxes.length; i++) if (rectsOverlap(b, boxes[i], 2.4)) { bad = true; break; }
      if (bad) continue;
      boxes.push(Object.assign(b, {
        h, kind: 'building', tex: palette[Math.floor(rnd() * palette.length)],
        tint: tints[Math.floor(rnd() * tints.length)], roof: true
      }));
      // Козырёк / навес в сторону улицы
      if (rnd() < 0.55) {
        const side = Math.floor(rnd() * 4);
        const awn = { w: rr(2.5, Math.min(5, w - 1)), d: 1.3, y: 2.7 };
        if (side === 0) decos.push({ type: 'awning', x: cx, z: b.z0 - awn.d / 2, w: awn.w, d: awn.d, y: awn.y, color: rnd() < 0.5 ? 0xb8473a : 0x2f7a77 });
        else if (side === 1) decos.push({ type: 'awning', x: cx, z: b.z1 + awn.d / 2, w: awn.w, d: awn.d, y: awn.y, color: rnd() < 0.5 ? 0xb8473a : 0x2f7a77 });
        else if (side === 2) decos.push({ type: 'awning', x: b.x0 - awn.d / 2, z: cz, w: awn.d, d: awn.w, y: awn.y, color: rnd() < 0.5 ? 0xb8473a : 0x2f7a77 });
        else decos.push({ type: 'awning', x: b.x1 + awn.d / 2, z: cz, w: awn.d, d: awn.w, y: awn.y, color: rnd() < 0.5 ? 0xb8473a : 0x2f7a77 });
      }
    }

    // Укрытия: ящики, низкие стенки, бочки — на улицах и у точек
    const coverSpots = [];
    for (const s of SITES) {
      for (let k = 0; k < 9; k++) {
        const ang = rr(0, Math.PI * 2), rad = rr(2.2, 6.4);
        coverSpots.push({ x: s.x + Math.cos(ang) * rad, z: s.z + Math.sin(ang) * rad });
      }
    }
    for (let k = 0; k < 75; k++) coverSpots.push({ x: rr(-41, 41), z: rr(-41, 41) });

    for (const p of coverSpots) {
      if (boxes.length >= 150) break;
      const kindRoll = rnd();
      const kind = kindRoll < 0.42 ? 'crate' : kindRoll < 0.72 ? 'lowwall' : 'barrel';
      const w = kind === 'barrel' ? 1.05 : kind === 'lowwall' ? rr(2.2, 4.6) : rr(1.1, 2.2);
      const d = kind === 'barrel' ? 1.05 : kind === 'lowwall' ? rr(0.55, 0.9) : rr(1.1, 2.2);
      const h = kind === 'lowwall' ? rr(1.05, 1.45) : kind === 'barrel' ? 1.25 : rr(1.1, 1.9);
      const b = { x0: p.x - w / 2, x1: p.x + w / 2, z0: p.z - d / 2, z1: p.z + d / 2, h, kind, tex: kind === 'crate' ? 'timber' : kind === 'barrel' ? 'corrugated' : 'stone', tint: 0xb0825a };
      if (pointInBox(p.x, p.z, tSpawn, 2) || pointInBox(p.x, p.z, ctSpawn, 2)) continue;
      if (SITES.some(s => Math.hypot(s.x - p.x, s.z - p.z) < 1.6)) continue;
      let bad = false;
      for (let i = 4; i < boxes.length; i++) if (rectsOverlap(b, boxes[i], 0.55)) { bad = true; break; }
      if (bad) continue;
      boxes.push(b);
    }

    // Декор: пальмы, фонари, ковры, арки, вывески
    for (let k = 0; k < 34; k++) {
      const x = rr(-42, 42), z = rr(-42, 42);
      if (hitsSolid(x, z, 0.9, boxes, 1.2)) continue;
      decos.push({ type: rnd() < 0.55 ? 'lamp' : 'palm', x, z, h: rr(4, 5.8) });
      if (rnd() < 0.4) boxes.push({ x0: x - 0.16, x1: x + 0.16, z0: z - 0.16, z1: z + 0.16, h: 3.4, kind: 'pole', tex: 'stone' });
    }
    for (const s of SITES) {
      decos.push({ type: 'site', x: s.x, z: s.z, id: s.id });
      decos.push({ type: 'banner', x: s.x, z: s.z - 5.4, id: s.id });
    }

    const nav = generateNav(boxes);
    const keyPoints = [
      { x: 0, z: 38 }, { x: 0, z: -38 }, { x: 0, z: 0 },
      SITES[0], SITES[1], { x: -14.5, z: 0 }, { x: 14.5, z: 0 }
    ];
    for (const p of keyPoints) if (!nav.reach(p, SITES[0]) || !nav.reach(p, SITES[1])) return null;

    // Предметы на карте
    const pickupTypes = ['armor', 'medkit', 'grenade', 'medkit', 'armor', 'grenade'];
    const pickups = [];
    for (const type of pickupTypes) {
      for (let tries = 0; tries < 40; tries++) {
        const x = rr(-38, 38), z = rr(-36, 36);
        if (hitsSolid(x, z, 0.8, boxes, 1.0)) continue;
        if (Math.hypot(x, z) < 4) continue;
        if (pickups.some(p => Math.hypot(p.x - x, p.z - z) < 9)) continue;
        pickups.push({ id: 'pk' + pickups.length, type, x, z, active: true });
        break;
      }
    }

    return {
      seed, half: HALF, boxes, decos, sites: SITES, spawns: SPAWNS,
      pickups, nav, corridors: roads,
      patrols: [
        { x: 0, z: 0 }, { x: -28, z: -13.5 }, { x: 28, z: -13.5 },
        { x: -14.5, z: 14 }, { x: 14.5, z: 14 }, { x: -14.5, z: -14 },
        { x: 14.5, z: -14 }, { x: 0, z: 23.5 }, { x: 0, z: -23.5 },
        { x: -34, z: 0 }, { x: 34, z: 0 }
      ]
    };
  }

  function generate(seed) {
    for (let i = 0; i < 30; i++) {
      const town = buildAttempt((seed || ((Math.random() * 0xffffffff) >>> 0)) + i * 7919);
      if (town) return town;
    }
    throw new Error('Не удалось построить городок');
  }

  ZK.Town = {
    generate, SITES, SPAWNS, HALF,
    hitsSolid, pointInBox, rectsOverlap
  };
})(window.ZK = window.ZK || {});
