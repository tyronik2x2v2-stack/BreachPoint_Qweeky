/* Закат: 5 на 5 — точка входа: состояние игры, ввод, цикл кадров */
(function (ZK) {
  'use strict';

  const $ = id => document.getElementById(id);
  const canvas = $('view');
  const keys = new Set();
  const input = {
    fire: false, aim: false, jumpQ: false, reloadQ: false, dropQ: false, inspectQ: false,
    useQ: false, useHold: false, slotQ: -1, buyQ: false, pauseQ: false, boardHeld: false, debug: false,
    dx: 0, dy: 0
  };
  let state = 'menu';          // menu | loading | play | pause | end
  let view = null;
  let match = null;
  let town = null;
  let yaw = 0, pitch = 0;
  let lastRound = -1;
  let fpsAcc = 0, fpsN = 0, fps = 0;
  let lastT = performance.now();
  let stats = null;
  let touchOn = false;
  let touchMove = { x: 0, y: 0 };
  let touchLookId = null, touchLookLast = null;

  /* ---------- Настройки ---------- */
  function readSettingsFromMenu() {
    ZK.settings.side = $('setSide').value;
    ZK.settings.bots = $('setBots').value;
    ZK.settings.graphics = $('setGraph').value;
    ZK.settings.sens = Number($('setSens').value);
    ZK.settings.volume = Number($('setVol').value);
    ZK.saveSettings();
    ZK.UI.refreshRanges();
  }
  function applyVolume() {
    if (ZK.Audio) ZK.Audio.setVolume(ZK.settings.volume);
  }

  /* ---------- Состояние ---------- */
  function freshStats() {
    return { kills: 0, deaths: 0, heads: 0, dmg: 0, plants: 0, defuses: 0 };
  }

  function startMatch() {
    state = 'loading';
    ZK.UI.hideEnd();
    ZK.UI.showPause(false);
    ZK.UI.showBuy(false);
    ZK.UI.hud(false);
    $('menu').classList.add('hidden');
    ZK.UI.loading(true, 8, 'Строю городок…');
    setTimeout(() => {
      try {
        town = ZK.Town.generate();
        ZK.UI.loading(true, 45, 'Расставляю укрытия, точки A и B…');
        setTimeout(() => {
          try {
            view.buildTown(town);
            ZK.UI.loading(true, 80, 'Раздаю снаряжение…');
            const side = ZK.settings.side === 'random' ? undefined : ZK.settings.side;
            match = new ZK.Sim.Match(town, { difficulty: ZK.settings.bots, playerTeam: side });
            stats = freshStats();
            yaw = match.me.yaw; pitch = 0;
            lastRound = match.round;
            ZK.UI.loading(true, 100, 'Готово');
            setTimeout(() => {
              ZK.UI.loading(false);
              ZK.UI.hud(true);
              state = 'play';
              ZK.UI.banner('РАУНД 1', 'Закупка открыта · B', 3);
              if (!touchOn) requestLock();
            }, 200);
          } catch (err) { fail(err); }
        }, 30);
      } catch (err) { fail(err); }
    }, 30);
  }

  function fail(err) {
    console.error(err);
    ZK.UI.loading(false);
    ZK.UI.toast('Не удалось построить городок. Попробуйте ещё раз.', 3000);
    backToMenu();
  }

  function backToMenu() {
    state = 'menu';
    match = null;
    ZK.UI.hud(false);
    ZK.UI.showPause(false);
    ZK.UI.showBuy(false);
    ZK.UI.hideEnd();
    ZK.UI.loading(false);
    $('menu').classList.remove('hidden');
    ZK.UI.fillSettings();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  function pause(on) {
    if (state === 'play' && on) {
      state = 'pause';
      ZK.UI.showPause(true);
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (state === 'pause' && !on) {
      state = 'play';
      ZK.UI.showPause(false);
      if (!touchOn) requestLock();
    }
  }

  function toggleBuy() {
    if (state !== 'play') return;
    const open = $('buyOv').classList.contains('hidden');
    ZK.UI.showBuy(open);
    if (open) {
      ZK.UI.updateShop(match);
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (!touchOn) requestLock();
  }

  function buyOpen() { return !$('buyOv').classList.contains('hidden'); }

  function requestLock() {
    if (!touchOn && state === 'play' && !buyOpen() && canvas.requestPointerLock && !document.pointerLockElement) {
      try { canvas.requestPointerLock(); } catch (_) {}
    }
  }

  /* ---------- События симуляции ---------- */
  function listenerOf(m) {
    return { lx: m.me.x, lz: m.me.z, yaw: m.me.yaw };
  }

  function handleEvents(events) {
    const m = match;
    const me = m.me;
    const nameOf = id => (m.players.get(id) ? m.players.get(id).name : '?');
    const WN = wid => (wid && ZK.WEAPONS[wid] ? ZK.WEAPONS[wid].short : '');
    for (const e of events) {
      switch (e.type) {
        case 'roundStart':
          ZK.UI.banner('РАУНД ' + m.round, 'Точка: ' + e.site, 2.6);
          break;
        case 'live':
          ZK.UI.banner('ВПЕРЁД', m.bomb.planted ? '' : 'Заложите заряд или остановите их', 1.6);
          break;
        case 'buy':
          if (e.id === me.id) ZK.Audio && ZK.Audio.play('buy');
          break;
        case 'shot': {
          const a = view.actors.get(e.id);
          if (a) a.flashT = 0.06;
          const isMe = e.id === me.id;
          const sid = ZK.WEAPONS[e.wid] ? ZK.WEAPONS[e.wid].snd : (e.wid === 'knife' ? 'knife' : 'pistol');
          const opts = isMe ? undefined : Object.assign({ x: e.x, z: e.z }, listenerOf(m));
          ZK.Audio && ZK.Audio.play(sid, opts);
          break;
        }
        case 'tracer':
          view.tracer(e);
          break;
        case 'impact':
          view.impact(e);
          break;
        case 'hit':
          if (e.shooter === me.id) {
            ZK.UI.hitMark(e.head);
            ZK.Audio && ZK.Audio.play(e.head ? 'head' : 'hit');
            if (e.killed) ZK.UI.toast('+' + ZK.RULES.killMoney + '$', 900);
          }
          break;
        case 'damage':
          if (e.id === me.id) {
            ZK.UI.dmgFlash();
            ZK.Audio && ZK.Audio.play('hurt');
          }
          break;
        case 'kill': {
          const killer = e.killer ? nameOf(e.killer) : 'Мир';
          const cls = (m.players.get(e.killer) || {}).team || '';
          ZK.UI.killFeed(killer + '  ' + (e.head ? '◉ ' : '') + WN(e.wid) + '  ' + nameOf(e.victim), e.killer === me.id ? 'hs' : (cls === 't' ? 't' : 'ct'));
          break;
        }
        case 'throw':
          if (e.id === me.id) ZK.Audio && ZK.Audio.play('ui');
          break;
        case 'explosion':
          view.explosion(e);
          ZK.Audio && ZK.Audio.play('explosion', Object.assign({ x: e.x, z: e.z }, listenerOf(m)));
          break;
        case 'plant':
          ZK.Audio && ZK.Audio.play('plant');
          ZK.UI.banner('ЗАРЯД ЗАЛОЖЕН', 'Точка ' + e.site + ' · спецназ, обезвредьте!', 3);
          break;
        case 'defuse':
          ZK.Audio && ZK.Audio.play('defuse');
          ZK.UI.banner('ЗАРЯД ОБЕЗВРЕЖЕН', '', 2.5);
          break;
        case 'pickup':
          if (e.id === me.id) {
            ZK.Audio && ZK.Audio.play('pickup');
            ZK.UI.toast(e.item === 'bomb' ? 'Вы подняли заряд' : 'Подобрано: ' + (ZK.WEAPONS[e.item] ? ZK.WEAPONS[e.item].name : e.item), 1200);
          }
          break;
        case 'drop':
          if (e.id === me.id) ZK.UI.toast('Оружие брошено', 900);
          break;
        case 'reload':
          if (e.id === me.id) ZK.Audio && ZK.Audio.play('reload');
          break;
        case 'step': {
          const isMe = e.id === me.id;
          if (isMe && !me.silent && !e.silent) ZK.Audio && ZK.Audio.play('step', { silent: false, x: me.x, z: me.z, lx: me.x, lz: me.z, yaw: me.yaw });
          else if (!isMe) ZK.Audio && ZK.Audio.play('step', Object.assign({ x: e.x, z: e.z, silent: e.silent }, listenerOf(m)));
          break;
        }
        case 'roundEnd': {
          const won = e.team === me.team;
          ZK.UI.banner(e.team === 't' ? 'НАЛЁТЧИКИ ПОБЕДИЛИ' : 'СПЕЦНАЗ ПОБЕДИЛ', e.reason, 3.2);
          ZK.Audio && ZK.Audio.play(won ? 'win' : 'lose');
          break;
        }
        case 'matchEnd':
          endMatch(e);
          break;
        default:
          break;
      }
      if (e.type === 'kill' && e.killer === me.id) stats.kills++;
      if (e.type === 'kill' && e.victim === me.id) stats.deaths++;
      if (e.type === 'kill' && e.killer === me.id && e.head) stats.heads++;
      if (e.type === 'plant' && e.id === me.id) stats.plants++;
      if (e.type === 'defuse' && e.id === me.id) stats.defuses++;
    }
  }

  function endMatch(e) {
    state = 'end';
    if (document.pointerLockElement) document.exitPointerLock();
    const won = e.winner === match.me.team;
    stats.dmg = Math.round(match.me.dmg);
    ZK.UI.showEnd(match, won, stats);
  }

  /* ---------- Ввод ---------- */
  function currentControls() {
    const me = match.me;
    const k = code => keys.has(code);
    let fwd = 0, side = 0;
    if (k('KeyW')) fwd += 1;
    if (k('KeyS')) fwd -= 1;
    if (k('KeyD')) side += 1;
    if (k('KeyA')) side -= 1;
    if (touchOn) { fwd += -touchMove.y; side += touchMove.x; }
    // Перевод из локальных осей игрока в мировые: вперёд = (-sin, -cos), вправо = (cos, -sin)
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const mx = -sy * fwd + cy * side;
    const mz = -cy * fwd - sy * side;
    const c = {
      mx, mz,
      silent: k('ShiftLeft') || k('ShiftRight'),
      sprint: false,
      jump: input.jumpQ,
      crouch: k('KeyC') || k('ControlLeft'),
      yaw, pitch,
      aim: input.aim,
      fire: input.fire,
      reload: input.reloadQ,
      drop: input.dropQ,
      inspect: input.inspectQ,
      use: input.useHold,
      selectSlot: input.slotQ >= 0 ? input.slotQ : undefined
    };
    input.jumpQ = input.reloadQ = input.dropQ = input.inspectQ = false;
    input.slotQ = -1;
    return c;
  }

  window.addEventListener('keydown', e => {
    if (e.code === 'F3') { e.preventDefault(); input.debug = !input.debug; ZK.UI && show('debug', input.debug); return; }
    if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
    if (state === 'menu' || state === 'loading') return;
    if (e.repeat && e.code !== 'KeyE') return;
    keys.add(e.code);
    if (state === 'end') return;
    switch (e.code) {
      case 'Escape':
        if (buyOpen()) toggleBuy(); else if (state === 'play') pause(true); else if (state === 'pause') pause(false);
        break;
      case 'Space': if (state === 'play') input.jumpQ = true; break;
      case 'KeyR': if (state === 'play') input.reloadQ = true; break;
      case 'KeyG': if (state === 'play') input.dropQ = true; break;
      case 'KeyF': if (state === 'play') input.inspectQ = true; break;
      case 'KeyB': if (state === 'play' || buyOpen()) toggleBuy(); break;
      case 'Tab': input.boardHeld = true; break;
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5':
        if (state === 'play') input.slotQ = Number(e.code.slice(5)) - 1;
        break;
      default: break;
    }
  });
  window.addEventListener('keyup', e => {
    keys.delete(e.code);
    if (e.code === 'Tab') input.boardHeld = false;
  });
  window.addEventListener('blur', () => { keys.clear(); input.fire = input.aim = false; input.boardHeld = false; });

  canvas.addEventListener('mousedown', e => {
    if (state !== 'play') return;
    if (!document.pointerLockElement && !touchOn) { requestLock(); return; }
    if (e.button === 0) input.fire = true;
    if (e.button === 2) input.aim = true;
    if (e.button === 1) input.useHold = true;
  });
  window.addEventListener('mouseup', e => {
    if (e.button === 0) input.fire = false;
    if (e.button === 2) input.aim = false;
    if (e.button === 1) input.useHold = false;
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  // Использование: E, удерживаемая клавиша
  let eHeld = false;
  window.addEventListener('keydown', e => { if (e.code === 'KeyE') eHeld = true; });
  window.addEventListener('keyup', e => { if (e.code === 'KeyE') eHeld = false; });

  document.addEventListener('mousemove', e => {
    if (state !== 'play' || !document.pointerLockElement) return;
    const s = ZK.settings.sens * 0.0022;
    yaw -= e.movementX * s;
    pitch = ZK.clamp(pitch - e.movementY * s, -1.35, 1.35);
    input.dx += e.movementX;
    input.dy += e.movementY;
  });
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && state === 'play' && !buyOpen() && !touchOn) pause(true);
  });

  // Закупка по клику
  $('buyGrid').addEventListener('click', e => {
    const b = e.target.closest('.shopItem');
    if (!b || !match) return;
    const err = match.buy(match.me, b.dataset.id);
    if (err) ZK.UI.toast(err, 1400);
    else { ZK.Audio && ZK.Audio.play('buy'); ZK.UI.toast('Куплено', 900); }
    ZK.UI.updateShop(match);
  });
  $('buyClose').addEventListener('click', () => toggleBuy());

  // Слоты мышью
  $('slots').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && match && state === 'play') input.slotQ = Number(b.dataset.slot);
  });

  /* ---------- Сенсорное управление ---------- */
  function setupTouch() {
    touchOn = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
    $('touch').classList.toggle('on', touchOn);
    if (!touchOn) return;
    const stick = $('stick'), knob = $('knob');
    let sid = null, c = { x: 0, y: 0 };
    const setStick = (cx, cy) => {
      const r = stick.getBoundingClientRect();
      let dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      const max = r.width / 2;
      const len = Math.hypot(dx, dy);
      if (len > max) { dx *= max / len; dy *= max / len; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      touchMove = { x: dx / max, y: dy / max };
    };
    stick.addEventListener('touchstart', e => { sid = e.changedTouches[0].identifier; setStick(e.changedTouches[0].clientX, e.changedTouches[0].clientY); e.preventDefault(); }, { passive: false });
    stick.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) if (t.identifier === sid) setStick(t.clientX, t.clientY);
      e.preventDefault();
    }, { passive: false });
    const endStick = e => {
      for (const t of e.changedTouches) if (t.identifier === sid) { sid = null; touchMove = { x: 0, y: 0 }; knob.style.transform = ''; }
    };
    stick.addEventListener('touchend', endStick);
    stick.addEventListener('touchcancel', endStick);

    const look = $('tLook');
    look.addEventListener('touchstart', e => {
      const t = e.changedTouches[0];
      touchLookId = t.identifier; touchLookLast = { x: t.clientX, y: t.clientY };
      e.preventDefault();
    }, { passive: false });
    look.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier !== touchLookId || !touchLookLast) continue;
        const dx = t.clientX - touchLookLast.x, dy = t.clientY - touchLookLast.y;
        touchLookLast = { x: t.clientX, y: t.clientY };
        const s = ZK.settings.sens * 0.0042;
        yaw -= dx * s;
        pitch = ZK.clamp(pitch - dy * s, -1.35, 1.35);
        input.dx += dx; input.dy += dy;
      }
      e.preventDefault();
    }, { passive: false });
    look.addEventListener('touchend', e => {
      for (const t of e.changedTouches) if (t.identifier === touchLookId) { touchLookId = null; touchLookLast = null; }
    });

    const hold = (id, onDown, onUp) => {
      const el = $(id);
      el.addEventListener('touchstart', e => { e.preventDefault(); onDown(); }, { passive: false });
      el.addEventListener('touchend', e => { e.preventDefault(); if (onUp) onUp(); });
      el.addEventListener('touchcancel', () => { if (onUp) onUp(); });
    };
    hold('tFire', () => { input.fire = true; }, () => { input.fire = false; });
    hold('tUse', () => { input.useHold = true; }, () => { input.useHold = false; });
    hold('tReload', () => { input.reloadQ = true; });
    hold('tJump', () => { input.jumpQ = true; });
    hold('tBuy', () => toggleBuy());
  }

  /* ---------- Цикл кадров ---------- */
  function show(id, on) { const el = $(id); if (el) el.classList.toggle('hidden', !on); }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    fpsAcc += dt; fpsN++;
    if (fpsAcc >= 0.5) { fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }

    if (!view || (state !== 'play' && state !== 'pause' && state !== 'end') || !match) return;

    if (state === 'play') {
      const open = buyOpen();
      if (open) { input.fire = false; input.aim = false; }
      if (match.round !== lastRound) { lastRound = match.round; yaw = match.me.yaw; }
      const controls = open ? { mx: 0, mz: 0, yaw, pitch } : currentControls();
      controls.use = !open && (eHeld || input.useHold);
      if (open) { controls.use = false; }
      match.tick(dt, controls);
      handleEvents(match.drainEvents());
      if (match.matchOver && state === 'play') endMatch({ winner: match.winner, score: match.score });
    } else if (state === 'end' || state === 'pause') {
      match.drainEvents();
    }

    const lookDx = input.dx; input.dx = 0; input.dy = 0;
    if (state === 'pause' || state === 'end') {
      view.render(match, 0, 0);
    } else {
      view.render(match, dt, lookDx);
    }

    if (state === 'play' || state === 'end') {
      ZK.UI.updateHud(match, dt);
      ZK.UI.drawMinimap(match, view);
      if (buyOpen()) ZK.UI.updateShop(match);
      ZK.UI.showBoard(match, input.boardHeld || state === 'end');
      if (input.debug) updateDebug();
    }
  }

  function updateDebug() {
    const me = match.me;
    const speed = Math.hypot(me.vx, me.vz).toFixed(2);
    $('debug').textContent =
      'FPS: ' + fps + '\n' +
      'Скорость: ' + speed + ' м/с' + (me.crouch ? ' (присед)' : '') + '\n' +
      'Позиция: ' + me.x.toFixed(1) + ' ' + me.z.toFixed(1) + '\n' +
      'Отсечение: ' + view.camera.far.toFixed(0) + ' м · туман ' + view.scene.fog.density.toFixed(4) + '\n' +
      'Графика: ' + ZK.GRAPHICS[ZK.settings.graphics].name + '\n' +
      'Фаза: ' + match.phase + ' · t=' + match.time.toFixed(1);
  }

  /* ---------- Старт ---------- */
  function init() {
    ZK.UI.init();
    ZK.UI.fillSettings();
    applyVolume();
    setupTouch();
    try {
      view = new ZK.View(canvas);
    } catch (err) {
      console.error(err);
      ZK.UI.toast('WebGL недоступен в этом браузере', 4000);
      return;
    }
    for (const id of ['setSide', 'setBots', 'setGraph', 'setSens', 'setVol']) {
      $(id).addEventListener('change', () => {
        readSettingsFromMenu();
        applyVolume();
        if (id === 'setGraph' && view) view.applyQuality();
      });
      $(id).addEventListener('input', () => {
        if (id === 'setSens' || id === 'setVol') { readSettingsFromMenu(); applyVolume(); }
      });
    }
    const syncPause = () => {
      ZK.settings.sens = Number($('pSens').value);
      ZK.settings.volume = Number($('pVol').value);
      ZK.saveSettings();
      $('setSens').value = ZK.settings.sens;
      $('setVol').value = ZK.settings.volume;
      ZK.UI.refreshRanges();
      applyVolume();
    };
    $('pSens').addEventListener('input', syncPause);
    $('pVol').addEventListener('input', syncPause);
    $('btnPlay').addEventListener('click', () => { readSettingsFromMenu(); startMatch(); });
    $('btnResume').addEventListener('click', () => pause(false));
    $('btnMenu').addEventListener('click', () => backToMenu());
    $('btnAgain').addEventListener('click', () => startMatch());
    $('btnEndMenu').addEventListener('click', () => backToMenu());
    window.addEventListener('resize', () => view && view.resize());
    window.addEventListener('contextmenu', e => { if (state !== 'menu') e.preventDefault(); });
    requestAnimationFrame(frame);
  }

  // Звук включается на первый жест пользователя
  const unlock = () => { if (ZK.Audio) ZK.Audio.ready(); };
  window.addEventListener('pointerdown', unlock, { once: false });
  window.addEventListener('keydown', unlock, { once: false });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  ZK.main = { startMatch, backToMenu, get state() { return state; } };
})(window.ZK = window.ZK || {});
