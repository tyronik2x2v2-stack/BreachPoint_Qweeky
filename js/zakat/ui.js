/* Закат: 5 на 5 — интерфейс: меню, HUD, закупка, таблица счёта, оверлеи */
(function (ZK) {
  'use strict';

  const $ = id => document.getElementById(id);
  const cache = new Map();
  function setText(id, v) {
    v = String(v);
    if (cache.get(id) === v) return;
    cache.set(id, v);
    const el = $(id);
    if (el) el.textContent = v;
  }
  function show(id, on) {
    const el = $(id);
    if (el) el.classList.toggle('hidden', !on);
  }

  const UI = {
    els: {},
    toastT: 0,
    bannerT: 0,
    lastShop: '',

    init() {
      this.buildAlive('tAlive', 't');
      this.buildAlive('ctAlive', 'ct');
      this.buildSlots();
      this.buildShop();
    },

    buildAlive(id, team) {
      const box = $(id);
      box.innerHTML = '';
      for (let i = 0; i < ZK.RULES.teamSize; i++) {
        const b = document.createElement('i');
        box.appendChild(b);
      }
      box.style.color = ZK.TEAM_COLOR[team];
    },

    buildSlots() {
      const box = $('slots');
      box.innerHTML = '';
      ZK.SLOTS.forEach((name, i) => {
        const b = document.createElement('button');
        b.dataset.slot = String(i);
        b.innerHTML = '<b>' + (i + 1) + '</b>' + name;
        box.appendChild(b);
      });
    },

    /* ---------- Меню ---------- */
    fillSettings() {
      const s = ZK.settings;
      $('setSide').value = s.side;
      $('setBots').value = s.bots;
      $('setGraph').value = s.graphics;
      $('setSens').value = s.sens;
      $('setVol').value = s.volume;
      $('pSens').value = s.sens;
      $('pVol').value = s.volume;
      this.refreshRanges();
    },
    refreshRanges() {
      const s = ZK.settings;
      setText('valSens', Number(s.sens).toFixed(2));
      setText('valVol', Math.round(s.volume * 100) + '%');
      setText('pvSens', Number(s.sens).toFixed(2));
      setText('pvVol', Math.round(s.volume * 100) + '%');
    },

    /* ---------- Загрузка ---------- */
    loading(on, pct, note) {
      show('loading', on);
      if (pct !== undefined) $('loadBar').style.width = pct + '%';
      if (note) $('loadNote').textContent = note;
    },

    /* ---------- HUD ---------- */
    hud(on) {
      show('hud', on);
      show('minimap', on);
    },

    toast(text, ms) {
      const el = $('toast');
      el.textContent = text;
      show('toast', true);
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => show('toast', false), ms || 1800);
    },

    banner(title, sub, ms) {
      const el = $('banner');
      el.innerHTML = '';
      el.appendChild(document.createTextNode(title));
      if (sub) {
        const s = document.createElement('small');
        s.textContent = sub;
        el.appendChild(s);
      }
      this.bannerT = ms || 2.4;
    },

    killFeed(text, cls) {
      const box = $('killfeed');
      const d = document.createElement('div');
      if (cls) d.className = cls;
      d.textContent = text;
      box.appendChild(d);
      while (box.children.length > 5) box.removeChild(box.firstChild);
      setTimeout(() => d.remove(), 6000);
    },

    hitMark(head) {
      const h = $('hitmark');
      h.classList.remove('on', 'head');
      void h.offsetWidth;
      h.classList.add('on');
      if (head) h.classList.add('head');
      clearTimeout(this.hitT);
      this.hitT = setTimeout(() => h.classList.remove('on'), 160);
    },

    dmgFlash() {
      const el = $('dmgFlash');
      el.classList.add('on');
      clearTimeout(this.dmgT);
      this.dmgT = setTimeout(() => el.classList.remove('on'), 120);
    },

    /* Обновление HUD каждый кадр */
    updateHud(match, dt) {
      const me = match.me;
      const teamOf = t => [...match.players.values()].filter(p => p.team === t);
      for (const t of ['t', 'ct']) {
        const box = $(t === 't' ? 'tAlive' : 'ctAlive');
        const members = teamOf(t);
        [...box.children].forEach((el, i) => {
          el.classList.toggle('dead', !(members[i] && members[i].alive));
        });
      }
      setText('tScore', match.score.t);
      setText('ctScore', match.score.ct);
      setText('roundLabel', 'РАУНД ' + Math.max(1, match.round) + ' · до ' + ZK.RULES.wins + ' побед');

      const clock = $('clock');
      const bombed = match.bomb.planted && !match.bomb.defused;
      let clockText;
      if (match.phase === 'buy') clockText = ZK.fmtTime(match.phaseT);
      else if (bombed) clockText = ZK.fmtTime(match.bomb.timer);
      else if (match.phase === 'end') clockText = '0:00';
      else clockText = ZK.fmtTime(match.roundT);
      setText('clock', clockText);
      clock.classList.toggle('bomb', bombed);
      show('bombStatus', bombed);
      if (bombed) setText('bombStatus', 'ЗАРЯД НА ' + (match.bomb.site || '?') + ' · ' + ZK.fmtTime(match.bomb.timer));

      setText('hpVal', Math.max(0, Math.ceil(me.hp)));
      setText('armVal', Math.round(me.armor));
      $('hpFill').style.width = ZK.clamp(me.hp, 0, 100) + '%';
      $('armFill').style.width = ZK.clamp(me.armor, 0, 100) + '%';
      setText('money', '$' + me.money);

      const wid = match.activeWeaponId(me);
      const w = wid ? ZK.WEAPONS[wid] : null;
      const am = w && w.mag ? match.ammoOf(me, wid) : null;
      setText('wName', w ? w.name : (me.slot === 4 ? 'Снаряжение' : ''));
      setText('magVal', am ? am.mag : '–');
      setText('resVal', am ? '/ ' + am.res : '');
      [...$('slots').children].forEach((b, i) => {
        b.classList.toggle('sel', i === me.slot);
        const empty = (i === 3 && me.grenades <= 0) || (i === 4 && !me.inv[4]) || (i === 0 && !me.inv[0]) || (i === 1 && !me.inv[1]);
        b.style.opacity = empty ? 0.42 : 1;
      });
      show('crosshair', !me.aiming || !(w && w.scope));
      show('scope', !!(me.aiming && w && w.scope));
      show('hitmark', true);

      // Подсказки и прогресс
      const prompt = $('prompt');
      let text = '', prog = 0;
      if (me.alive) {
        if (me.plantProgress > 0) { text = 'Установка заряда…'; prog = me.plantProgress / ZK.RULES.plantTime; }
        else if (me.defuseProgress > 0) {
          const need = me.inv[4] === 'kit' ? ZK.RULES.kitDefuseTime : ZK.RULES.defuseTime;
          text = 'Обезвреживание…'; prog = me.defuseProgress / need;
        } else if (me.team === 't' && me.hasBomb && !match.bomb.planted) {
          const site = match.town.sites.find(s => Math.hypot(me.x - s.x, me.z - s.z) <= ZK.RULES.siteRadius);
          text = site ? 'E: заложить заряд на ' + site.id : '';
        } else if (bombed && me.team === 'ct') {
          const d = Math.hypot(me.x - match.bomb.x, me.z - match.bomb.z);
          if (d < 3) text = 'E: обезвредить';
        }
      }
      const key = text + '|' + Math.round(prog * 100);
      if (cache.get('prompt') !== key) {
        cache.set('prompt', key);
        prompt.innerHTML = '';
        if (text) {
          prompt.appendChild(document.createTextNode(text));
          if (prog > 0) {
            const bar = document.createElement('div');
            bar.className = 'pbar';
            const i = document.createElement('i');
            i.style.width = Math.round(ZK.clamp(prog, 0, 1) * 100) + '%';
            bar.appendChild(i);
            prompt.appendChild(bar);
          }
        }
      }

      if (this.bannerT > 0) {
        this.bannerT -= dt;
        if (this.bannerT <= 0) $('banner').innerHTML = '';
      }
      const death = $('death');
      if (!me.alive && match.phase !== 'end') {
        death.classList.remove('hidden');
        const killer = me.lastAttacker ? match.players.get(me.lastAttacker) : null;
        death.innerHTML = 'Вы погибли' + (killer ? '<small>убил: ' + killer.name + '</small>' : '') +
          '<small>Наблюдайте или дождитесь следующего раунда</small>';
      } else death.classList.add('hidden');
    },

    drawMinimap(match, view) {
      const cv = $('minimap');
      const g = cv.getContext('2d');
      const size = cv.width, half = match.town.half || 46;
      const k = size / (half * 2 + 6);
      const tx = x => (x + half + 3) * k;
      g.clearRect(0, 0, size, size);
      g.fillStyle = 'rgba(18,11,24,.7)';
      g.fillRect(0, 0, size, size);
      g.fillStyle = 'rgba(255,220,180,.2)';
      for (const c of match.town.corridors) {
        g.fillRect(tx(c.x0), tx(c.z0), (c.x1 - c.x0) * k, (c.z1 - c.z0) * k);
      }
      g.fillStyle = 'rgba(220,160,130,.55)';
      for (const b of match.town.boxes) {
        if (b.kind === 'perimeter') continue;
        g.fillRect(tx(b.x0), tx(b.z0), Math.max(1, (b.x1 - b.x0) * k), Math.max(1, (b.z1 - b.z0) * k));
      }
      for (const s of match.town.sites) {
        g.strokeStyle = '#ffcf8a';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(tx(s.x), tx(s.z), 9 * k, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = '#ffcf8a';
        g.font = 'bold 11px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(s.id, tx(s.x), tx(s.z));
      }
      for (const p of match.players.values()) {
        if (!p.alive) continue;
        g.fillStyle = p.id === match.me.id ? '#ffffff' : ZK.TEAM_COLOR[p.team];
        g.beginPath();
        g.arc(tx(p.x), tx(p.z), p.id === match.me.id ? 4 : 3, 0, Math.PI * 2);
        g.fill();
      }
      if (match.me.alive) {
        const me = match.me;
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(tx(me.x), tx(me.z));
        g.lineTo(tx(me.x) - Math.sin(me.yaw) * 12, tx(me.z) - Math.cos(me.yaw) * 12);
        g.stroke();
      }
      if (match.bomb.planted) {
        g.fillStyle = (Math.floor(match.time * 4) % 2) ? '#ff3b2a' : '#701d12';
        g.beginPath();
        g.arc(tx(match.bomb.x), tx(match.bomb.z), 4, 0, Math.PI * 2);
        g.fill();
      }
    },

    /* ---------- Закупка ---------- */
    buildShop() {
      const grid = $('buyGrid');
      grid.innerHTML = '';
      ZK.BUY.forEach(item => {
        const b = document.createElement('button');
        b.className = 'shopItem';
        b.dataset.id = item.id;
        b.dataset.team = item.team || '';
        const w = ZK.WEAPONS[item.id];
        const name = item.name || (w && w.name) || item.id;
        const price = item.price !== undefined ? item.price : (w ? w.price : 0);
        b.innerHTML = '<div class="n"></div><div class="d"></div><div class="p"></div>';
        b.querySelector('.n').textContent = name;
        b.querySelector('.d').textContent = item.desc || (w && w.short ? 'Слот: ' + ZK.SLOTS[w.slot] : '');
        b.querySelector('.p').textContent = '$' + price;
        b.dataset.price = price;
        b.dataset.cat = item.cat;
        grid.appendChild(b);
      });
    },

    updateShop(match) {
      const me = match.me;
      setText('buyMoney', '$' + me.money);
      setText('buyTimer', match.phase === 'buy' ? 'Закупка: ' + ZK.fmtTime(match.phaseT) : 'Закупка на базе');
      for (const b of $('buyGrid').children) {
        const team = b.dataset.team;
        const hidden = team && team !== me.team;
        b.style.display = hidden ? 'none' : '';
        b.style.opacity = Number(b.dataset.price) > me.money ? 0.45 : 1;
      }
    },

    /* ---------- Таблица счёта ---------- */
    showBoard(match, on) {
      show('board', on);
      if (!on) return;
      setText('bsT', match.score.t);
      setText('bsCT', match.score.ct);
      const rows = [...match.players.values()].sort((a, b) => (a.team === b.team ? b.kills - a.kills : a.team === 't' ? -1 : 1));
      const body = $('boardBody');
      body.innerHTML = '';
      for (const p of rows) {
        const tr = document.createElement('tr');
        if (p.id === match.me.id) tr.className = 'me';
        const cells = [p.name, p.kills, p.plants + p.defuses, p.deaths, Math.round(p.dmg), '$' + p.money];
        tr.innerHTML = '';
        const name = document.createElement('td');
        name.textContent = p.name;
        name.style.color = ZK.TEAM_COLOR[p.team];
        tr.appendChild(name);
        for (const c of cells.slice(1)) {
          const td = document.createElement('td');
          td.textContent = c;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      }
    },

    /* ---------- Пауза, конец матча ---------- */
    showPause(on) { show('pauseOv', on); },
    showBuy(on) { show('buyOv', on); },

    showEnd(match, won, stats) {
      $('endTitle').textContent = won ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ';
      $('endTitle').style.color = won ? '#ffcf7a' : '#ff8a7a';
      $('endScore').textContent = match.score.t + ' : ' + match.score.ct;
      $('endStats').innerHTML = [
        'Команда: ' + ZK.TEAM_NAME[match.me.team],
        'Убийства: ' + stats.kills + ' (в голову: ' + stats.heads + ')',
        'Смерти: ' + stats.deaths,
        'Урон: ' + stats.dmg,
        'Заложено: ' + stats.plants + ' · обезврежено: ' + stats.defuses
      ].join('<br>');
      show('endOv', true);
    },
    hideEnd() { show('endOv', false); }
  };

  ZK.UI = UI;
})(window.ZK = window.ZK || {});
