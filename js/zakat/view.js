/* Закат: 5 на 5 — 3D-мир: закатный городок, бойцы, оружие от первого лица, эффекты */
(function (ZK) {
  'use strict';

  const T = THREE;
  const texCache = {};
  const matCache = {};

  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }

  function surface(name) {
    if (texCache[name]) return texCache[name];
    const t = canvasTex(256, 256, (g, w, h) => {
      const bases = {
        plaster: '#d8b18a', brick: '#b5785b', concrete: '#a99b8e',
        timber: '#8f6242', stone: '#b59c80', asphalt: '#5a5352',
        corrugated: '#8d7e72', paving: '#a08a76'
      };
      g.fillStyle = bases[name] || '#c2a082';
      g.fillRect(0, 0, w, h);
      let seed = name.length * 131;
      const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      for (let i = 0; i < 4200; i++) {
        const x = rnd() * w, y = rnd() * h, a = rnd() * 0.14;
        g.fillStyle = rnd() < 0.5 ? `rgba(255,235,205,${a})` : `rgba(45,25,18,${a})`;
        g.fillRect(x, y, rnd() * 3 + 1, rnd() * 3 + 1);
      }
      if (name === 'brick') {
        g.strokeStyle = 'rgba(70,40,30,.28)'; g.lineWidth = 2;
        for (let y = 0; y < h; y += 22) {
          g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
          for (let x = (y / 22) % 2 ? 0 : 22; x < w; x += 44) {
            g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 22); g.stroke();
          }
        }
      } else if (name === 'timber') {
        g.strokeStyle = 'rgba(55,30,18,.3)'; g.lineWidth = 2;
        for (let y = 0; y < h; y += 26) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.strokeStyle = 'rgba(40,20,12,.16)';
        for (let i = 0; i < 24; i++) {
          const y = rnd() * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + rnd() * 4 - 2); g.stroke();
        }
      } else if (name === 'corrugated') {
        g.fillStyle = 'rgba(40,30,25,.14)';
        for (let x = 0; x < w; x += 12) g.fillRect(x, 0, 5, h);
      } else if (name === 'paving') {
        g.strokeStyle = 'rgba(45,35,30,.25)'; g.lineWidth = 2;
        for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      }
    });
    texCache[name] = t;
    return t;
  }

  function material(tex, tint, repeat) {
    const key = tex + '|' + tint + '|' + (repeat || 1);
    if (matCache[key]) return matCache[key];
    const m = new T.MeshLambertMaterial({ map: surface(tex), color: tint });
    matCache[key] = m;
    return m;
  }

  function boxUV(geo, w, h, d, scale) {
    scale = scale || 3.2;
    const uv = geo.attributes.uv;
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(norm.getX(i)), ny = Math.abs(norm.getY(i));
      const su = ny > 0.5 ? w : nx > 0.5 ? d : w;
      const sv = ny > 0.5 ? d : h;
      uv.setXY(i, uv.getX(i) * su / scale, uv.getY(i) * sv / scale);
    }
    uv.needsUpdate = true;
    return geo;
  }

  function addBox(parent, w, h, d, x, y, z, mat, shadow) {
    const m = new T.Mesh(boxUV(new T.BoxGeometry(w, h, d), w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = !!shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function skyTexture() {
    return canvasTex(32, 512, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.00, '#241b4a');
      grad.addColorStop(0.28, '#6b3665');
      grad.addColorStop(0.50, '#c7594c');
      grad.addColorStop(0.66, '#f08d4c');
      grad.addColorStop(0.76, '#ffc070');
      grad.addColorStop(0.84, '#d99562');
      grad.addColorStop(1.00, '#8a5c44');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });
  }

  function labelSprite(text, color, scale) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(16,12,20,.62)';
    g.beginPath(); g.roundRect(8, 8, 240, 48, 10); g.fill();
    g.font = 'bold 26px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color || '#fff';
    g.fillText(text.slice(0, 14), 128, 33);
    const t = new T.CanvasTexture(c);
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
    s.scale.set(scale || 1.5, (scale || 1.5) * 0.25, 1);
    return s;
  }

  function siteDecal(id) {
    return canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,214,150,.85)';
      g.lineWidth = 12;
      g.setLineDash([26, 14]);
      g.strokeRect(16, 16, w - 32, h - 32);
      g.setLineDash([]);
      g.fillStyle = 'rgba(255,220,160,.9)';
      g.font = 'bold 150px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(id, 128, 136);
    });
  }

  class View {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.autoClear = false;
      this.renderer.outputEncoding = T.sRGBEncoding;
      this.renderer.toneMapping = T.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(75, 1, 0.08, 180);
      this.handsScene = new T.Scene();
      this.handsCamera = new T.PerspectiveCamera(68, 1, 0.02, 4);
      this.handsScene.add(new T.HemisphereLight(0xffd0a0, 0x3a2a44, 1.15));
      const kl = new T.DirectionalLight(0xffd2a0, 1.5); kl.position.set(-2, 3, 2);
      this.handsScene.add(kl);
      const rim = new T.DirectionalLight(0xff8a55, 0.9); rim.position.set(2, 0.5, -2);
      this.handsScene.add(rim);

      const sky = new T.Mesh(new T.SphereGeometry(300, 24, 16),
        new T.MeshBasicMaterial({ map: skyTexture(), side: T.BackSide, fog: false, depthWrite: false }));
      this.scene.add(sky);
      this.scene.fog = new T.FogExp2(0xd69268, 0.0038);
      this.scene.add(new T.HemisphereLight(0xffc998, 0x4d3548, 0.9));
      this.sun = new T.DirectionalLight(0xffb26b, 1.65);
      this.sun.position.set(-85, 34, -55);
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      const c = this.sun.shadow.camera;
      c.left = -70; c.right = 70; c.top = 70; c.bottom = -70; c.near = 5; c.far = 240;
      this.sun.shadow.bias = -0.0008;
      this.scene.add(this.sun);
      // Солнечный диск на горизонте
      const sunDisc = new T.Sprite(new T.SpriteMaterial({
        map: canvasTex(128, 128, (g, w, h) => {
          const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
          gr.addColorStop(0, 'rgba(255,245,210,1)');
          gr.addColorStop(0.32, 'rgba(255,196,110,.95)');
          gr.addColorStop(1, 'rgba(255,130,70,0)');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
        }),
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false
      }));
      sunDisc.scale.set(70, 70, 1);
      sunDisc.position.set(-210, 52, -140);
      this.scene.add(sunDisc);

      this.townRoot = new T.Group();
      this.actorRoot = new T.Group();
      this.itemRoot = new T.Group();
      this.fxRoot = new T.Group();
      this.scene.add(this.townRoot, this.actorRoot, this.itemRoot, this.fxRoot);
      this.actors = new Map();
      this.fx = [];
      this.gunModels = {};
      this.vmGroup = new T.Group();
      this.handsScene.add(this.vmGroup);
      this.vmWid = '';
      this.vmSwayX = 0; this.vmSwayY = 0;
      this.bombMesh = this.makeBomb();
      this.bombMesh.visible = false;
      this.scene.add(this.bombMesh);
      this.quality = ZK.GRAPHICS[ZK.settings.graphics] || ZK.GRAPHICS.medium;
      this.applyQuality();
      this.loadGuns();
      this.resize();
    }

    applyQuality() {
      const q = ZK.GRAPHICS[ZK.settings.graphics] || ZK.GRAPHICS.medium;
      this.quality = q;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      this.renderer.shadowMap.enabled = q.shadows;
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.camera.far = q.far;
      this.camera.updateProjectionMatrix();
      this.scene.fog.density = q.fog;
      this.sun.castShadow = q.shadows;
      this.resize();
    }

    resize() {
      const w = window.innerWidth, h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.handsCamera.aspect = w / h;
      this.handsCamera.updateProjectionMatrix();
    }

    loadGuns() {
      if (!T.GLTFLoader) return;
      const loader = new T.GLTFLoader();
      const list = ['Pistol_1.glb', 'Pistol_3.glb', 'Revolver_1.glb', 'SubmachineGun_2.glb',
        'Shotgun_1.glb', 'AssaultRifle_1.glb', 'AssaultRifle2_1.glb', 'SniperRifle_1.glb'];
      for (const file of list) {
        loader.load('assets/fps/guns/' + file, gltf => {
          const m = gltf.scene;
          const bb = new T.Box3().setFromObject(m);
          const sz = new T.Vector3(); bb.getSize(sz);
          const scale = 0.75 / Math.max(sz.x, sz.y, 0.001);
          m.scale.setScalar(scale);
          m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
          this.gunModels[file] = m;
          this.vmWid = '';
        }, undefined, () => {});
      }
    }

    clearGroup(g) {
      while (g.children.length) {
        const o = g.children.pop();
        g.remove(o);
      }
    }

    buildTown(town) {
      this.clearGroup(this.townRoot);
      this.clearGroup(this.itemRoot);
      this.town = town;
      const q = this.quality;

      // Земля и улицы
      const ground = new T.Mesh(new T.PlaneGeometry(320, 320),
        new T.MeshLambertMaterial({ map: surface('asphalt'), color: 0xc99b78 }));
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      this.townRoot.add(ground);

      const roadMat = material('paving', 0x9d8878);
      for (const r of town.corridors) {
        const w = r.x1 - r.x0, d = r.z1 - r.z0;
        const m = new T.Mesh(boxUV(new T.PlaneGeometry(w, d), w, d, 0, 4), roadMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set((r.x0 + r.x1) / 2, 0.02, (r.z0 + r.z1) / 2);
        m.receiveShadow = true;
        this.townRoot.add(m);
      }

      const winMat = new T.MeshLambertMaterial({ color: 0x3b2a36 });
      const frameMat = new T.MeshLambertMaterial({ color: 0x6d4b3c });
      const roofMat = material('concrete', 0xb9967e);

      for (const b of town.boxes) {
        const w = b.x1 - b.x0, d = b.z1 - b.z0;
        const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
        const tex = b.tex || 'plaster';
        const tint = b.tint || (b.kind === 'perimeter' ? 0xc09372 : 0xc8a07e);
        const mat = material(q.textures ? tex : 'concrete', tint);
        addBox(this.townRoot, w, b.h, d, cx, b.h / 2, cz, mat, true);
        if (b.kind === 'building') {
          // Парапет на крыше
          const pt = 0.35, ph = 0.55;
          const pm = roofMat;
          addBox(this.townRoot, w, ph, pt, cx, b.h + ph / 2, b.z0 + pt / 2, pm, true);
          addBox(this.townRoot, w, ph, pt, cx, b.h + ph / 2, b.z1 - pt / 2, pm, true);
          addBox(this.townRoot, pt, ph, d, b.x0 + pt / 2, b.h + ph / 2, cz, pm, true);
          addBox(this.townRoot, pt, ph, d, b.x1 - pt / 2, b.h + ph / 2, cz, pm, true);
          // Окна по стенам
          const floors = Math.floor((b.h - 1.3) / 2.5);
          const colsX = Math.max(1, Math.floor(w / 2.9));
          const colsZ = Math.max(1, Math.floor(d / 2.9));
          for (let f = 0; f < floors; f++) {
            const y = 2.0 + f * 2.5;
            for (let i = 0; i < colsX; i++) {
              const ox = b.x0 + (i + 0.5) * w / colsX;
              addBox(this.townRoot, 0.9, 1.15, 0.08, ox, y, b.z0 - 0.04, frameMat, false);
              addBox(this.townRoot, 0.72, 0.95, 0.09, ox, y, b.z0 - 0.06, winMat, false);
              addBox(this.townRoot, 0.9, 1.15, 0.08, ox, y, b.z1 + 0.04, frameMat, false);
              addBox(this.townRoot, 0.72, 0.95, 0.09, ox, y, b.z1 + 0.06, winMat, false);
            }
            for (let i = 0; i < colsZ; i++) {
              const oz = b.z0 + (i + 0.5) * d / colsZ;
              addBox(this.townRoot, 0.08, 1.15, 0.9, b.x0 - 0.04, y, oz, frameMat, false);
              addBox(this.townRoot, 0.09, 0.95, 0.72, b.x0 - 0.06, y, oz, winMat, false);
              addBox(this.townRoot, 0.08, 1.15, 0.9, b.x1 + 0.04, y, oz, frameMat, false);
              addBox(this.townRoot, 0.09, 0.95, 0.72, b.x1 + 0.06, y, oz, winMat, false);
            }
          }
          // Дверной проём
          addBox(this.townRoot, 1.45, 2.35, 0.1, cx, 1.17, b.z0 - 0.05, winMat, false);
        } else if (b.kind === 'barrel') {
          const cyl = new T.Mesh(new T.CylinderGeometry(w / 2, w / 2, b.h, 10), material('corrugated', 0x9b6d4e));
          cyl.position.set(cx, b.h / 2, cz);
          cyl.castShadow = true; cyl.receiveShadow = true;
          this.townRoot.add(cyl);
        }
      }

      // Декор: навесы, фонари, пальмы, разметка точек
      const lampGlow = new T.MeshBasicMaterial({ color: 0xffd08a });
      for (const d of town.decos) {
        if (d.type === 'awning') {
          const m = new T.Mesh(new T.BoxGeometry(d.w, 0.12, d.d),
            new T.MeshLambertMaterial({ color: d.color }));
          m.position.set(d.x, d.y, d.z);
          m.rotation.x = 0.12;
          m.castShadow = true;
          this.townRoot.add(m);
        } else if (d.type === 'lamp' && q.deco > 0.4) {
          addBox(this.townRoot, 0.14, d.h, 0.14, d.x, d.h / 2, d.z, material('stone', 0x55443d), false);
          const bulb = new T.Mesh(new T.SphereGeometry(0.22, 8, 6), lampGlow);
          bulb.position.set(d.x, d.h + 0.1, d.z);
          this.townRoot.add(bulb);
        } else if (d.type === 'palm' && q.deco > 0.5) {
          const trunk = new T.Mesh(new T.CylinderGeometry(0.14, 0.22, d.h, 7),
            new T.MeshLambertMaterial({ color: 0x77563c }));
          trunk.position.set(d.x, d.h / 2, d.z);
          trunk.castShadow = true;
          this.townRoot.add(trunk);
          const leafMat = new T.MeshLambertMaterial({ color: 0x4d6b44, side: T.DoubleSide });
          for (let k = 0; k < 6; k++) {
            const leaf = new T.Mesh(new T.PlaneGeometry(2.7, 0.55), leafMat);
            leaf.position.set(d.x + Math.cos(k * 1.05) * 1.15, d.h + 0.15, d.z + Math.sin(k * 1.05) * 1.15);
            leaf.rotation.set(-0.35, -k * 1.05, 0);
            this.townRoot.add(leaf);
          }
        } else if (d.type === 'site') {
          const dec = new T.Mesh(new T.PlaneGeometry(12, 12),
            new T.MeshBasicMaterial({ map: siteDecal(d.id), transparent: true, depthWrite: false }));
          dec.rotation.x = -Math.PI / 2;
          dec.position.set(d.x, 0.045, d.z);
          this.townRoot.add(dec);
        } else if (d.type === 'banner') {
          const s = labelSprite('ТОЧКА ' + d.id, '#ffd79b', 4.2);
          s.position.set(d.x, 3.6, d.z);
          this.townRoot.add(s);
        }
      }

      // Дальний силуэт городка за стенами
      let seed = town.seed;
      const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      const silMat = new T.MeshLambertMaterial({ color: 0x8c5f5c });
      for (let i = 0; i < 46; i++) {
        const ang = i / 46 * Math.PI * 2;
        const dist = 56 + rnd() * 34;
        const w = 6 + rnd() * 10, h = 8 + rnd() * 22, d = 6 + rnd() * 10;
        addBox(this.townRoot, w, h, d, Math.cos(ang) * dist, h / 2 - 1, Math.sin(ang) * dist, silMat, false);
      }

      // Предметы на карте
      this.pickupMeshes = new Map();
      for (const pk of town.pickups) this.makePickupMesh(pk);
    }

    makePickupMesh(pk) {
      const g = new T.Group();
      const colors = { armor: 0x64b5f6, medkit: 0xef5350, grenade: 0x9ccc65 };
      const mat = new T.MeshLambertMaterial({ color: colors[pk.type] || 0xffd54f, emissive: colors[pk.type] || 0xffd54f, emissiveIntensity: 0.22 });
      const body = new T.Mesh(new T.BoxGeometry(0.5, 0.32, 0.4), mat);
      body.position.y = 0.4;
      g.add(body);
      const ring = new T.Mesh(new T.RingGeometry(0.45, 0.58, 18),
        new T.MeshBasicMaterial({ color: colors[pk.type] || 0xffd54f, transparent: true, opacity: 0.55, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      g.add(ring);
      g.position.set(pk.x, 0, pk.z);
      this.itemRoot.add(g);
      this.pickupMeshes.set(pk.id, g);
    }

    makeBomb() {
      const g = new T.Group();
      const box = new T.Mesh(new T.BoxGeometry(0.42, 0.22, 0.3), new T.MeshLambertMaterial({ color: 0x3d362d }));
      box.position.y = 0.14;
      g.add(box);
      const led = new T.Mesh(new T.SphereGeometry(0.045, 8, 6), new T.MeshBasicMaterial({ color: 0xff3322 }));
      led.position.set(0.12, 0.27, 0);
      g.add(led);
      g.userData.led = led;
      return g;
    }

    /* ---------------- Бойцы ---------------- */
    actorMesh(p, variant) {
      const root = new T.Group();
      const body = new T.Group();
      root.add(body);
      const t = p.team === 't';
      const cloth = new T.MeshLambertMaterial({ color: t ? 0xb96b3c : 0x3f648f });
      const dark = new T.MeshLambertMaterial({ color: t ? 0x3e3230 : 0x26384b });
      const accent = new T.MeshLambertMaterial({ color: t ? 0xf2a44c : 0x8ec9f5 });
      const skin = new T.MeshLambertMaterial({ color: [0xd9a47c, 0xc48b64, 0xe3b894, 0xa97252][variant % 4] });

      const torso = new T.Mesh(new T.BoxGeometry(0.5, 0.62, 0.29), cloth);
      torso.position.y = 1.12;
      body.add(torso);
      const vest = new T.Mesh(new T.BoxGeometry(0.53, 0.42, 0.33), dark);
      vest.position.y = 1.15;
      body.add(vest);
      const stripe = new T.Mesh(new T.BoxGeometry(0.54, 0.08, 0.34), accent);
      stripe.position.y = 1.32;
      body.add(stripe);
      const pack = new T.Mesh(new T.BoxGeometry(0.34, 0.42, 0.16), dark);
      pack.position.set(0, 1.14, 0.21);
      body.add(pack);

      const head = new T.Mesh(new T.SphereGeometry(0.17, 12, 10), skin);
      head.position.y = 1.63;
      body.add(head);
      if (t) {
        const hood = new T.Mesh(new T.SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), cloth);
        hood.position.y = 1.66;
        body.add(hood);
      } else {
        const helmet = new T.Mesh(new T.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), dark);
        helmet.position.y = 1.67;
        body.add(helmet);
        const visor = new T.Mesh(new T.BoxGeometry(0.3, 0.09, 0.08), accent);
        visor.position.set(0, 1.62, -0.15);
        body.add(visor);
      }

      const limb = (x, y, w, h, mat) => {
        const pivot = new T.Group();
        pivot.position.set(x, y, 0);
        const m = new T.Mesh(new T.BoxGeometry(w, h, w), mat);
        m.position.y = -h / 2;
        pivot.add(m);
        body.add(pivot);
        return pivot;
      };
      const legL = limb(-0.14, 0.82, 0.19, 0.8, dark);
      const legR = limb(0.14, 0.82, 0.19, 0.8, dark);
      const armL = limb(-0.32, 1.38, 0.15, 0.56, cloth);
      const armR = limb(0.32, 1.38, 0.15, 0.56, cloth);
      armL.rotation.x = -0.85;
      armR.rotation.x = -1.0;

      const gun = new T.Group();
      const gm = new T.MeshLambertMaterial({ color: 0x2b2b30 });
      addBox(gun, 0.08, 0.11, 0.68, 0, 0, -0.3, gm, false);
      addBox(gun, 0.05, 0.05, 0.38, 0, 0.01, -0.78, gm, false);
      addBox(gun, 0.06, 0.16, 0.08, 0, -0.11, -0.28, gm, false);
      gun.position.set(0.19, 1.25, -0.32);
      body.add(gun);
      const flash = new T.Sprite(new T.SpriteMaterial({
        map: this.flashTexture(), transparent: true, blending: T.AdditiveBlending, depthWrite: false
      }));
      flash.scale.set(0.45, 0.45, 1);
      flash.position.set(0, 0, -1.0);
      flash.visible = false;
      gun.add(flash);

      const ring = new T.Mesh(new T.RingGeometry(0.44, 0.52, 20),
        new T.MeshBasicMaterial({ color: t ? 0xf5a04b : 0x6fb7e8, transparent: true, opacity: 0.5, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      root.add(ring);

      const tag = labelSprite(p.name, t ? '#ffca8a' : '#a4d8ff', 1.45);
      tag.position.y = 2.08;
      root.add(tag);

      root.traverse(o => { if (o.isMesh) o.castShadow = true; });
      return { root, body, legL, legR, armL, armR, gun, flash, tag, walkPhase: Math.random() * 6, flashT: 0 };
    }

    flashTexture() {
      if (this._flashTex) return this._flashTex;
      this._flashTex = canvasTex(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
        gr.addColorStop(0, 'rgba(255,255,220,1)');
        gr.addColorStop(0.35, 'rgba(255,190,80,.85)');
        gr.addColorStop(1, 'rgba(255,100,30,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      });
      return this._flashTex;
    }

    syncActors(match, dt) {
      const seen = new Set();
      for (const p of match.players.values()) {
        if (p.id === 1) continue;
        seen.add(p.id);
        let a = this.actors.get(p.id);
        if (!a) {
          a = this.actorMesh(p, p.id);
          this.actors.set(p.id, a);
          this.actorRoot.add(a.root);
        }
        a.root.visible = p.alive;
        if (!p.alive) continue;
        a.root.position.set(p.x, p.y, p.z);
        a.root.rotation.y = p.yaw;
        a.body.scale.y = p.crouch ? 0.72 : 1;
        a.body.rotation.x = p.aiming ? -p.pitch * 0.35 : 0;
        const speed = Math.hypot(p.vx, p.vz);
        if (speed > 0.2) {
          a.walkPhase += dt * (speed * 2.4);
          const sw = Math.sin(a.walkPhase) * Math.min(0.65, speed / 6);
          a.legL.rotation.x = sw;
          a.legR.rotation.x = -sw;
        } else {
          a.legL.rotation.x *= 0.85;
          a.legR.rotation.x *= 0.85;
        }
        a.flash.visible = a.flashT > 0;
        a.flashT = Math.max(0, a.flashT - dt);
        a.flash.material.rotation = Math.random() * 6;
      }
      for (const [id, a] of this.actors) {
        if (!seen.has(id)) { this.actorRoot.remove(a.root); this.actors.delete(id); }
      }
      // Предметы, дроп и заряд
      for (const [id, mesh] of this.pickupMeshes) {
        const pk = match.town.pickups.find(x => x.id === id);
        mesh.visible = !!(pk && pk.active);
        mesh.rotation.y += dt * 0.8;
      }
      this.syncDrops(match, dt);
      const b = match.bomb;
      this.bombMesh.visible = b.planted;
      if (b.planted) {
        this.bombMesh.position.set(b.x, 0, b.z);
        const on = Math.sin(match.time * (b.timer < 10 ? 16 : 6)) > 0;
        this.bombMesh.userData.led.material.color.setHex(on ? 0xff2a1a : 0x441100);
      }
    }

    syncDrops(match, dt) {
      const key = match.drops.map(d => d.id).join(',');
      if (key !== this._dropKey) {
        this._dropKey = key;
        this.clearGroup(this.itemRoot);
        this.pickupMeshes = new Map();
        for (const pk of match.town.pickups) if (pk.active) this.makePickupMesh(pk);
        for (const d of match.drops) {
          const g = new T.Group();
          if (d.kind === 'bomb') {
            const m = this.makeBomb();
            m.visible = true;
            g.add(m);
          } else {
            const col = d.wid === 'hawk' ? 0x9e7b52 : d.wid === 'magnum' ? 0xa0a6ad : 0x3d3b42;
            addBox(g, 0.14, 0.14, 0.62, 0, 0.12, 0, new T.MeshLambertMaterial({ color: col }), false);
          }
          const ring = new T.Mesh(new T.RingGeometry(0.36, 0.45, 16),
            new T.MeshBasicMaterial({ color: d.kind === 'bomb' ? 0xff5533 : 0xffd27a, transparent: true, opacity: 0.65, side: T.DoubleSide }));
          ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04;
          g.add(ring);
          g.position.set(d.x, 0, d.z);
          this.itemRoot.add(g);
        }
      }
      this.itemRoot.children.forEach((c, i) => { c.rotation.y = match.time * 0.6 + i; });
    }

    /* ---------------- Оружие от первого лица ---------------- */
    proceduralGun(wid) {
      const g = new T.Group();
      const w = ZK.WEAPONS[wid] || ZK.WEAPONS.pulse;
      const isPistol = w.slot === 1;
      const len = isPistol ? 0.28 : wid === 'hawk' ? 0.92 : wid === 'ram' ? 0.72 : 0.68;
      const body = new T.MeshLambertMaterial({ color: 0x2b2d33 });
      const metal = new T.MeshLambertMaterial({ color: 0x52545c });
      const wood = new T.MeshLambertMaterial({ color: 0x8a5a3a });
      addBox(g, 0.075, 0.1, len, 0, 0, -len / 2, body, false);
      addBox(g, 0.04, 0.04, len * 0.45, 0, 0.01, -len - len * 0.2, metal, false);
      addBox(g, 0.07, 0.16, 0.1, 0, -0.12, -len * 0.45, wood, false);
      if (!isPistol) addBox(g, 0.06, 0.11, 0.2, 0, -0.02, 0.12, wood, false);
      if (wid === 'hawk') addBox(g, 0.05, 0.06, 0.28, 0, 0.1, -0.2, metal, false);
      return g;
    }

    buildViewmodel(wid) {
      this.clearGroup(this.vmGroup);
      if (!wid || wid === 'bomb' || wid === 'kit') { this.vmWid = ''; return; }
      this.vmWid = wid;
      const w = ZK.WEAPONS[wid];
      let gun;
      if (wid === 'knife') {
        gun = new T.Group();
        addBox(gun, 0.04, 0.05, 0.16, 0, 0, 0, new T.MeshLambertMaterial({ color: 0x3a2a24 }), false);
        addBox(gun, 0.025, 0.06, 0.3, 0, 0.01, -0.23, new T.MeshLambertMaterial({ color: 0xc8ccd2 }), false);
      } else {
        const file = w && w.model;
        const glb = file && this.gunModels[file];
        if (glb) {
          gun = glb.clone(true);
          gun.rotation.y = Math.PI / 2;
          const targetLen = w.slot === 1 ? 0.26 : wid === 'hawk' ? 0.9 : wid === 'ram' ? 0.7 : 0.62;
          gun.scale.multiplyScalar(targetLen / 0.75);
          const bb = new T.Box3().setFromObject(gun);
          const center = new T.Vector3(); bb.getCenter(center);
          gun.position.sub(center);
          const holder = new T.Group();
          holder.add(gun);
          gun = holder;
        } else gun = this.proceduralGun(wid);
      }
      this.vmGroup.add(gun);
      const gloveMat = new T.MeshLambertMaterial({ color: wid === 'knife' ? 0x6c4a36 : 0x3b3a42 });
      const handR = new T.Mesh(new T.BoxGeometry(0.11, 0.11, 0.17), gloveMat);
      handR.position.set(0.06, -0.11, 0.04);
      this.vmGroup.add(handR);
      if (w && w.slot === 0) {
        const handL = new T.Mesh(new T.BoxGeometry(0.11, 0.11, 0.17), gloveMat);
        handL.position.set(-0.09, -0.12, -0.34);
        this.vmGroup.add(handL);
      }
      const flash = new T.Sprite(new T.SpriteMaterial({
        map: this.flashTexture(), transparent: true, blending: T.AdditiveBlending, depthWrite: false
      }));
      flash.scale.set(0.42, 0.42, 1);
      flash.position.set(0, 0.02, -(w && w.slot === 1 ? 0.36 : wid === 'hawk' ? 0.98 : 0.78));
      flash.visible = false;
      this.vmGroup.add(flash);
      this.vmFlash = flash;
      this.vmFlashT = 0;
      this.vmRecoil = 0;
    }

    updateViewmodel(match, dt, lookDx) {
      const p = match.me;
      const wid = match.activeWeaponId(p);
      if (wid !== this.vmWid) this.buildViewmodel(wid);
      if (!this.vmWid) return;
      const speed = Math.hypot(p.vx, p.vz);
      this.vmSwayX += (ZK.clamp(-lookDx * 0.0006, -0.04, 0.04) - this.vmSwayX) * Math.min(1, dt * 10);
      const bob = Math.sin(match.time * (speed > 0.5 ? 10 : 2)) * (speed > 0.5 ? 0.012 : 0.002);
      const aiming = !!p.aiming && wid !== 'grenade';
      const targetX = aiming ? 0.0 : 0.24;
      const targetY = aiming ? -0.145 : -0.22;
      const targetZ = aiming ? -0.32 : -0.42;
      this.vmGroup.position.x += (targetX + this.vmSwayX - this.vmGroup.position.x) * Math.min(1, dt * 12);
      this.vmGroup.position.y += (targetY + bob - this.vmGroup.position.y) * Math.min(1, dt * 12);
      this.vmGroup.position.z += (targetZ + this.vmRecoil - this.vmGroup.position.z) * Math.min(1, dt * 14);
      this.vmRecoil = Math.max(0, this.vmRecoil - dt * 1.4);
      let rx = 0, ry = 0, rz = 0;
      if (p.reloadT > 0) { rx = -0.5; rz = 0.45; }
      if (p.inspectT > 0) { ry = Math.sin(p.inspectT * 5.7) * 0.8; rz = 0.35 * Math.sin(p.inspectT * 3); }
      this.vmGroup.rotation.x += (rx - this.vmGroup.rotation.x) * Math.min(1, dt * 9);
      this.vmGroup.rotation.y += (ry - this.vmGroup.rotation.y) * Math.min(1, dt * 9);
      this.vmGroup.rotation.z += (rz - this.vmGroup.rotation.z) * Math.min(1, dt * 9);
      if (p.flashT > 0.01) { this.vmFlashT = 0.045; this.vmRecoil = Math.min(0.09, this.vmRecoil + 0.035); }
      this.vmFlashT = Math.max(0, this.vmFlashT - dt);
      this.vmFlash.visible = this.vmFlashT > 0;
      if (this.vmFlash.visible) this.vmFlash.material.rotation = Math.random() * 6;
    }

    /* ---------------- Эффекты ---------------- */
    tracer(o) {
      const geo = new T.BufferGeometry().setFromPoints([
        new T.Vector3(o.x1, o.y1, o.z1), new T.Vector3(o.x2, o.y2, o.z2)
      ]);
      const line = new T.Line(geo, new T.LineBasicMaterial({ color: 0xffde9b, transparent: true, opacity: 0.85 }));
      this.fxRoot.add(line);
      this.fx.push({ o: line, t: 0.09, max: 0.09, kind: 'line' });
    }

    impact(o) {
      const s = new T.Sprite(new T.SpriteMaterial({
        map: this.flashTexture(), color: o.blood ? 0xc5332a : 0xffcf8a,
        transparent: true, opacity: o.blood ? 0.9 : 0.7, depthWrite: false
      }));
      s.scale.setScalar(o.blood ? 0.28 : 0.18);
      s.position.set(o.x, o.y, o.z);
      this.fxRoot.add(s);
      this.fx.push({ o: s, t: 0.22, max: 0.22, kind: 'sprite' });
    }

    explosion(o) {
      const ball = new T.Mesh(new T.SphereGeometry(1, 16, 12),
        new T.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, depthWrite: false }));
      ball.position.set(o.x, 1.1, o.z);
      this.fxRoot.add(ball);
      this.fx.push({ o: ball, t: 0.6, max: 0.6, kind: 'ball', r: o.radius || 8 });
      const light = new T.PointLight(0xff8a30, 5, 45);
      light.position.set(o.x, 3, o.z);
      this.fxRoot.add(light);
      this.fx.push({ o: light, t: 0.45, max: 0.45, kind: 'light' });
      for (let i = 0; i < 12; i++) {
        const s = new T.Sprite(new T.SpriteMaterial({
          map: this.flashTexture(), color: 0x6b4d3d, transparent: true, opacity: 0.65, depthWrite: false
        }));
        s.position.set(o.x + ZK.rand(-2, 2), ZK.rand(0.5, 2), o.z + ZK.rand(-2, 2));
        s.scale.setScalar(ZK.rand(1.5, 3.5));
        this.fxRoot.add(s);
        this.fx.push({ o: s, t: 1.4, max: 1.4, kind: 'smoke', vx: ZK.rand(-2, 2), vz: ZK.rand(-2, 2) });
      }
    }

    updateFx(dt) {
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const f = this.fx[i];
        f.t -= dt;
        const k = Math.max(0, f.t / f.max);
        if (f.kind === 'line') f.o.material.opacity = k * 0.85;
        else if (f.kind === 'sprite') f.o.material.opacity = k * 0.8;
        else if (f.kind === 'ball') { f.o.scale.setScalar((1 - k) * f.r * 0.55 + 0.3); f.o.material.opacity = k * 0.7; }
        else if (f.kind === 'light') f.o.intensity = k * 5;
        else if (f.kind === 'smoke') {
          f.o.material.opacity = k * 0.5;
          f.o.position.x += f.vx * dt;
          f.o.position.z += f.vz * dt;
          f.o.position.y += dt * 1.1;
          f.o.scale.setScalar(f.o.scale.x + dt * 1.4);
        }
        if (f.t <= 0) {
          this.fxRoot.remove(f.o);
          if (f.o.geometry) f.o.geometry.dispose();
          if (f.o.material) f.o.material.dispose();
          this.fx.splice(i, 1);
        }
      }
    }

    render(match, dt, lookDx) {
      const p = match.me;
      const eye = p.y + (p.crouch ? ZK.RULES.crouchEye : ZK.RULES.eye);
      const fov = (p.aiming ? (ZK.WEAPONS[match.activeWeaponId(p)] || {}).scope ? 22 : 56 : 75) + Math.min(4, p.recoil * 2);
      if (Math.abs(this.camera.fov - fov) > 0.05) {
        this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 12);
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(p.x, eye, p.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = p.yaw;
      this.camera.rotation.x = p.pitch;
      this.camera.rotation.z = 0;
      this.syncActors(match, dt);
      this.updateViewmodel(match, dt, lookDx);
      this.updateFx(dt);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      if (p.alive) {
        this.renderer.clearDepth();
        this.renderer.render(this.handsScene, this.handsCamera);
      }
    }
  }

  ZK.View = View;
})(window.ZK = window.ZK || {});
