/* Закат: 5 на 5 — правила, оружие и настройки */
(function (ZK) {
  'use strict';

  ZK.RULES = {
    teamSize: 5,
    wins: 7,
    buyTime: 10,
    roundTime: 105,
    bombTime: 35,
    plantTime: 3,
    defuseTime: 8,
    kitDefuseTime: 4,
    startMoney: 800,
    maxMoney: 16000,
    killMoney: 300,
    headMoney: 100,
    plantMoney: 300,
    defuseMoney: 300,
    winMoney: 3250,
    lossBase: 1400,
    lossStep: 400,
    lossMax: 3400,
    walk: 4.4,
    silent: 2.25,
    crouch: 2.1,
    sprint: 6.1,
    radius: 0.42,
    eye: 1.66,
    crouchEye: 1.12,
    jump: 5.4,
    gravity: 15.5,
    armorAbsorb: 0.52,
    headMult: 3.4,
    pickupDist: 2.1,
    siteRadius: 6.2
  };

  // Слоты: 1 — основное, 2 — пистолет, 3 — нож, 4 — граната, 5 — бомба / набор сапёра
  ZK.SLOTS = ['Основное', 'Пистолет', 'Нож', 'Граната', 'Снаряжение'];

  ZK.WEAPONS = {
    knife:   { name: 'Нож',       short: 'Нож',     slot: 2, price: 0,    dmg: 55,  rate: 0.55, range: 2.2, spread: 0,     mag: 0,  res: 0,   melee: true,  speed: 1.18, model: 'Pistol_1.glb', snd: 'knife' },
    grom:    { name: 'Гроза-18',  short: 'Гроза',   slot: 1, price: 0,    dmg: 23,  rate: 0.13, range: 48,  spread: 0.017, mag: 18, res: 72,  model: 'Pistol_1.glb', snd: 'pistol' },
    p9:      { name: 'П-9',       short: 'П-9',     slot: 1, price: 0,    dmg: 26,  rate: 0.15, range: 55,  spread: 0.012, mag: 13, res: 65,  model: 'Pistol_3.glb', snd: 'pistol' },
    magnum:  { name: 'Магнум',    short: 'Магнум',  slot: 1, price: 700,  dmg: 62,  rate: 0.52, range: 75,  spread: 0.008, mag: 6,  res: 30,  model: 'Revolver_1.glb', snd: 'magnum' },
    hornet:  { name: 'Шершень',   short: 'Шершень', slot: 0, price: 1250, dmg: 22,  rate: 0.082,range: 52,  spread: 0.019, mag: 30, res: 120, model: 'SubmachineGun_2.glb', snd: 'smg' },
    ram:     { name: 'Таран',     short: 'Таран',   slot: 0, price: 1100, dmg: 13,  rate: 0.78, range: 20,  spread: 0.055, mag: 8,  res: 32,  pellets: 8, model: 'Shotgun_1.glb', snd: 'shotgun' },
    pulse:   { name: 'Импульс',   short: 'Импульс', slot: 0, price: 1800, dmg: 28,  rate: 0.105,range: 85,  spread: 0.011, mag: 25, res: 100, model: 'AssaultRifle_1.glb', snd: 'rifle' },
    storm:   { name: 'Буря-47',   short: 'Буря-47', slot: 0, price: 2700, dmg: 36,  rate: 0.102,range: 90,  spread: 0.014, mag: 30, res: 90,  team: 't', model: 'AssaultRifle2_1.glb', snd: 'ak' },
    falcon:  { name: 'Сокол-4',   short: 'Сокол-4', slot: 0, price: 3000, dmg: 32,  rate: 0.092,range: 95,  spread: 0.005, mag: 30, res: 90,  team: 'ct', model: 'AssaultRifle_1.glb', snd: 'rifle' },
    vulcan:  { name: 'Вулкан',    short: 'Вулкан',  slot: 0, price: 4250, dmg: 30,  rate: 0.092,range: 85,  spread: 0.017, mag: 60, res: 180, model: 'AssaultRifle2_1.glb', snd: 'lmg' },
    hawk:    { name: 'Ястреб',    short: 'Ястреб',  slot: 0, price: 4750, dmg: 115, rate: 1.15, range: 160, spread: 0.001, mag: 5,  res: 25,  scope: true, model: 'SniperRifle_1.glb', snd: 'sniper' },
    grenade: { name: 'Граната F-1', short: 'Граната', slot: 3, price: 300, dmg: 98, rate: 0.9, range: 24, spread: 0, mag: 1, res: 0, throwable: true, snd: 'grenade' },
    bomb:    { name: 'Заряд',     short: 'Заряд',   slot: 4, price: 0,    special: 'bomb' },
    kit:     { name: 'Набор сапёра', short: 'Сапёр', slot: 4, price: 400,  special: 'kit' }
  };

  ZK.BUY = [
    { id: 'p9',      cat: 'Пистолеты', team: 'ct' },
    { id: 'grom',    cat: 'Пистолеты', team: 't' },
    { id: 'magnum',  cat: 'Пистолеты' },
    { id: 'hornet',  cat: 'ПП' },
    { id: 'pulse',   cat: 'Винтовки' },
    { id: 'ram',     cat: 'Дробовики' },
    { id: 'storm',   cat: 'Винтовки', team: 't' },
    { id: 'falcon',  cat: 'Винтовки', team: 'ct' },
    { id: 'vulcan',  cat: 'Пулемёты' },
    { id: 'hawk',    cat: 'Снайперские' },
    { id: 'armor',   cat: 'Снаряжение', price: 650,  name: 'Бронежилет', desc: 'Снижает урон по корпусу' },
    { id: 'helmet',  cat: 'Снаряжение', price: 1000, name: 'Шлем + броня', desc: 'Защищает голову и корпус' },
    { id: 'kit',     cat: 'Снаряжение', team: 'ct' },
    { id: 'grenade', cat: 'Снаряжение' },
    { id: 'medkit',  cat: 'Снаряжение', price: 400,  name: 'Аптечка', desc: 'Восстанавливает 60 здоровья' }
  ];

  ZK.BOT_NAMES = [
    'Барс', 'Волк', 'Сокол', 'Гром', 'Тень', 'Ястреб', 'Кобра', 'Рысь',
    'Медведь', 'Орёл', 'Шквал', 'Вихрь', 'Камень', 'Искра', 'Зенит', 'Буря',
    'Титан', 'Норд', 'Скала', 'Феникс'
  ];

  ZK.BOTS = {
    easy:   { name: 'Лёгкие',  aim: 0.085, react: 0.55, accuracy: 0.55, aggro: 0.6, strafe: 0.35, hearing: 18 },
    normal: { name: 'Средние', aim: 0.042, react: 0.32, accuracy: 0.78, aggro: 0.8, strafe: 0.6,  hearing: 28 },
    hard:   { name: 'Сложные', aim: 0.019, react: 0.16, accuracy: 0.92, aggro: 1.0, strafe: 0.85, hearing: 38 }
  };

  ZK.GRAPHICS = {
    low:    { name: 'Низкая',  pixelRatio: 1,     shadows: false, far: 110, fog: 0.0055, deco: 0.35, textures: false },
    medium: { name: 'Средняя', pixelRatio: 1.35,  shadows: true,  far: 150, fog: 0.0038, deco: 0.7,  textures: true },
    high:   { name: 'Высокая', pixelRatio: 2,     shadows: true,  far: 200, fog: 0.0026, deco: 1,    textures: true }
  };

  const DEFAULT = { side: 'random', bots: 'normal', graphics: 'medium', sens: 1, volume: 0.6 };
  try {
    ZK.settings = Object.assign({}, DEFAULT, JSON.parse(localStorage.getItem('zakat_settings') || '{}'));
  } catch (_) {
    ZK.settings = Object.assign({}, DEFAULT);
  }
  ZK.saveSettings = function () {
    try { localStorage.setItem('zakat_settings', JSON.stringify(ZK.settings)); } catch (_) {}
  };

  ZK.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  ZK.rand = function (a, b) { return a + Math.random() * (b - a); };
  ZK.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  ZK.fmtTime = function (sec) {
    sec = Math.max(0, Math.ceil(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  };
  ZK.TEAM_NAME = { t: 'НАЛЁТЧИКИ', ct: 'СПЕЦНАЗ' };
  ZK.TEAM_COLOR = { t: '#f5a04b', ct: '#6fb7e8' };
})(window.ZK = window.ZK || {});
