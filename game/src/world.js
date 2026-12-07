// Génération procédurale de la ville : quartiers, routes, plages, port, aéroport, campagne
import * as THREE from 'three';

export const GRID = 16;          // nb de blocs
export const BLOCK = 58;         // taille d'un bloc
export const ROAD = 14;          // largeur de route
export const CELL = BLOCK + ROAD;// pas de la grille
export const ORIGIN = -GRID * CELL / 2;
export const CITY_MAX = ORIGIN + GRID * CELL;
export const BEACH_END = CITY_MAX + 80;
const LANE = 3.2;

export function roadCoord(i) { return ORIGIN + i * CELL; }
export function isNearRoad(x, z) {
  const gx = Math.abs(((x - ORIGIN) % CELL + CELL) % CELL);
  const gz = Math.abs(((z - ORIGIN) % CELL + CELL) % CELL);
  const dx = Math.min(gx, CELL - gx), dz = Math.min(gz, CELL - gz);
  return dx <= ROAD / 2 || dz <= ROAD / 2;
}

// ---------- Textures procédurales canvas ----------
function canvasTex(w, h, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function noise(ctx, w, h, base, amp, n = 900) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const g = Math.floor(Math.random() * amp);
    ctx.fillStyle = `rgba(${g},${g},${g},${Math.random() * 0.25})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
}
function facadeTex(litChance, wall) {
  const cols = 6, rows = 6, pad = 10;
  const cw = (256 - pad * (cols + 1)) / cols, ch = (256 - pad * (rows + 1)) / rows;
  const cells = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    cells.push({ x: pad + i * (cw + pad), y: pad + j * (ch + pad), lit: Math.random() < litChance });
  }
  const map = canvasTex(256, 256, (ctx) => {
    noise(ctx, 256, 256, wall, 40, 300);
    for (const c of cells) {
      ctx.fillStyle = c.lit ? (Math.random() < 0.5 ? '#ffe9b0' : '#cfe6ff') : '#1c2430';
      ctx.fillRect(c.x, c.y, cw, ch);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(c.x, c.y, cw, 3);
    }
  }, 1);
  const emissive = canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, 256, 256);
    for (const c of cells) {
      if (!c.lit) continue;
      ctx.fillStyle = Math.random() < 0.5 ? '#ffdf90' : '#b8d8ff';
      ctx.fillRect(c.x, c.y, cw, ch);
    }
  }, 1);
  return { map, emissive };
}

export class World {
  constructor(scene, collision, quality) {
    this.scene = scene; this.col = collision; this.quality = quality;
    this.mapRects = [];       // pour la minimap
    this.nodes = [];          // graphe routier [i][j]
    this.trafficLights = [];  // {x,z,i,j,axis,instId}
    this.lightMesh = null;
    this.spawnPoints = [];
    this._build();
    this._buildGraph();
  }

  groundHeightAt(x, z) {
    if (x > CITY_MAX) return Math.max(-2.2, -0.09 * (x - CITY_MAX));
    return 0;
  }

  district(i, j) {
    const c = (GRID - 1) / 2;
    const d = Math.hypot(i - c, j - c);
    if (j <= 1) return 'airport';
    if (i >= GRID - 2 && j >= GRID - 4) return 'port';
    if (i >= GRID - 3) return 'beach';
    if (d < 2.6) return 'downtown';
    if (d < 4.4) return 'commercial';
    if (i < 4 && j > GRID - 5) return 'poor';
    return 'residential';
  }

  _build() {
    const S = this.scene;
    const ext = 3000;

    // sol (herbe / campagne)
    const grassTex = canvasTex(256, 256, (ctx) => noise(ctx, 256, 256, '#4a7a3a', 60, 1400), 300);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(ext * 2, ext * 2), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2; grass.position.y = -0.05; grass.receiveShadow = true;
    S.add(grass);

    // plage + océan
    const sandTex = canvasTex(256, 256, (ctx) => noise(ctx, 256, 256, '#e2cf9b', 50, 1200), 20);
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(160, BEACH_END - CITY_MAX + 160),
      new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(CITY_MAX + 80, -0.02, 0);
    sand.receiveShadow = true;
    S.add(sand);
    this.mapRects.push({ x: CITY_MAX + 80, z: 0, w: 160, h: BEACH_END - CITY_MAX + 160, color: '#e2cf9b' });

    const oceanGeo = new THREE.PlaneGeometry(4000, 4000, 64, 64);
    this.oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0c6291, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.94,
    });
    this.ocean = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.ocean.rotation.x = -Math.PI / 2;
    this.ocean.position.set(CITY_MAX + 2100, -1.1, 0);
    S.add(this.ocean);
    this.oceanBase = oceanGeo.attributes.position.array.slice();

    // routes : bandes horizontales & verticales
    const asphalt = canvasTex(128, 128, (ctx) => noise(ctx, 128, 128, '#2c2c30', 30, 700), 1);
    const lineTex = canvasTex(64, 256, (ctx) => {
      noise(ctx, 64, 256, '#2c2c30', 30, 260);
      ctx.fillStyle = '#c8b840'; ctx.fillRect(30, 20, 4, 90); ctx.fillRect(30, 148, 4, 90);
    }, 1);
    this.roadMats = [];
    const len = GRID * CELL + ROAD;
    for (let i = 0; i <= GRID; i++) {
      for (const dir of ['h', 'v']) {
        const mat = new THREE.MeshStandardMaterial({
          map: dir === 'h' ? lineTex.clone() : lineTex.clone(), roughness: 0.95, metalness: 0.0,
        });
        mat.map.repeat.set(dir === 'h' ? len / 18 : 1, dir === 'h' ? 1 : len / 18);
        mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
        this.roadMats.push(mat);
        const geo = dir === 'h' ? new THREE.PlaneGeometry(len, ROAD) : new THREE.PlaneGeometry(ROAD, len);
        const m = new THREE.Mesh(geo, mat);
        m.rotation.x = -Math.PI / 2;
        if (dir === 'h') { m.position.set(roadCoord(GRID / 2), 0.01, roadCoord(i)); this.mapRects.push({ x: 0, z: roadCoord(i), w: len, h: ROAD, color: '#33343a' }); }
        else { m.position.set(roadCoord(i), 0.02, roadCoord(GRID / 2)); this.mapRects.push({ x: roadCoord(i), z: 0, w: ROAD, h: len, color: '#33343a' }); }
        m.receiveShadow = true;
        S.add(m);
      }
    }

    // trottoirs : dalles de bloc (instanced)
    const sideTex = canvasTex(128, 128, (ctx) => {
      noise(ctx, 128, 128, '#8f8f8c', 26, 500);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      for (let k = 0; k <= 128; k += 32) { ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, 128); ctx.moveTo(0, k); ctx.lineTo(128, k); ctx.stroke(); }
    }, 1);
    const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.95 });
    const blockGeo = new THREE.BoxGeometry(BLOCK, 0.12, BLOCK);
    const blocks = new THREE.InstancedMesh(blockGeo, sideMat, GRID * GRID);
    blocks.receiveShadow = true;
    const M = new THREE.Matrix4();
    let bi = 0;
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
      const x = roadCoord(i) + CELL / 2, z = roadCoord(j) + CELL / 2;
      M.makeTranslation(x, 0.06, z);
      blocks.setMatrixAt(bi++, M);
      this.mapRects.push({ x, z, w: BLOCK, h: BLOCK, color: '#7d7f82' });
    }
    S.add(blocks);

    // immeubles
    this._buildings();

    // props : lampadaires, palmiers, feux, stations, port, aéroport, campagne
    this._props();
    this._specialZones();
  }

  _addColliderBox(x, z, w, d, h) {
    this.col.add(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h);
  }

  _buildings() {
    const S = this.scene;
    const palettes = {
      downtown: { wall: '#3d4b63', lit: 0.5, minH: 45, maxH: 130, count: 3 },
      commercial: { wall: '#c8a08a', lit: 0.35, minH: 12, maxH: 30, count: 3 },
      residential: { wall: '#b8a98e', lit: 0.28, minH: 7, maxH: 16, count: 2 },
      poor: { wall: '#8a7f6d', lit: 0.2, minH: 6, maxH: 11, count: 2 },
      beach: { wall: '#e8d5c0', lit: 0.3, minH: 8, maxH: 22, count: 2 },
      port: null, airport: null,
    };
    this.windowMats = [];
    for (const key of Object.keys(palettes)) {
      const p = palettes[key];
      if (!p) continue;
      const { map: tex, emissive: emis } = facadeTex(p.lit, p.wall);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, roughness: key === 'downtown' ? 0.25 : 0.8, metalness: key === 'downtown' ? 0.6 : 0.05,
        emissiveMap: emis, emissive: 0xffe9b0, emissiveIntensity: 0.05,
      });
      this.windowMats.push(mat);
      // collecte des instances d'abord
      const list = [];
      for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
        if (this.district(i, j) !== key) continue;
        const cx = roadCoord(i) + CELL / 2, cz = roadCoord(j) + CELL / 2;
        const lots = key === 'residential' || key === 'poor' ? 2 : 1;
        const per = BLOCK / lots;
        for (let a = 0; a < lots; a++) for (let b = 0; b < lots; b++) {
          if (Math.random() < 0.12) continue; // parc / vide
          const w = per * (0.55 + Math.random() * 0.3), d = per * (0.55 + Math.random() * 0.3);
          const h = p.minH + Math.random() * (p.maxH - p.minH);
          const x = cx - BLOCK / 2 + per / 2 + a * per, z = cz - BLOCK / 2 + per / 2 + b * per;
          list.push({ x, z, w, d, h });
        }
      }
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
      im.castShadow = im.receiveShadow = true;
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new THREE.Vector3(), P = new THREE.Vector3();
      list.forEach((b, k) => {
        Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
        SC.set(b.w, b.h, b.d); P.set(b.x, b.h / 2, b.z);
        M.compose(P, Q, SC);
        im.setMatrixAt(k, M);
        this._addColliderBox(b.x, b.z, b.w, b.d, b.h);
        this.mapRects.push({ x: b.x, z: b.z, w: b.w, h: b.d, color: key === 'downtown' ? '#5d6b85' : '#9a8f80' });
      });
      im.instanceMatrix.needsUpdate = true;
      S.add(im);
      this['bld_' + key] = im;
    }
  }

  _props() {
    const S = this.scene;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

    // lampadaires (instanced) le long des routes
    const lampPos = [];
    for (let i = 0; i <= GRID; i++) for (let j = 0; j < GRID; j++) {
      if (i < GRID) lampPos.push({ x: roadCoord(i) + CELL / 2, z: roadCoord(j) + ROAD / 2 + 1 });
      if (j < GRID) lampPos.push({ x: roadCoord(i) + ROAD / 2 + 1, z: roadCoord(j) + CELL / 2 });
    }
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x40454d, roughness: 0.6, metalness: 0.6 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPos.length);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffe9a0, emissiveIntensity: 0.15 });
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 8, 6), this.lampMat, lampPos.length);
    lampPos.forEach((p, k) => {
      M.compose(new THREE.Vector3(p.x, 3.5, p.z), Q.identity(), new THREE.Vector3(1, 1, 1));
      poles.setMatrixAt(k, M);
      M.compose(new THREE.Vector3(p.x, 7.1, p.z), Q.identity(), new THREE.Vector3(1, 1, 1));
      bulbs.setMatrixAt(k, M);
    });
    poles.castShadow = true;
    S.add(poles, bulbs);

    // palmiers (plage + villas) & pins (campagne)
    const palms = [], pines = [];
    for (let k = 0; k < 130; k++) palms.push({
      x: CITY_MAX + 8 + Math.random() * 60, z: ORIGIN - 200 + Math.random() * (GRID * CELL + 400),
      s: 0.8 + Math.random() * 0.7,
    });
    for (let k = 0; k < 420; k++) {
      const x = ORIGIN - 350 + Math.random() * (GRID * CELL + 900), z = ORIGIN - 350 + Math.random() * (GRID * CELL + 900);
      if (x > ORIGIN - 20 && x < CITY_MAX + 20 && z > ORIGIN - 20 && z < CITY_MAX + 20) continue;
      if (Math.random() < 0.6) pines.push({ x, z, s: 0.8 + Math.random() * 1.2 });
      else palms.push({ x, z, s: 0.8 + Math.random() * 0.8 });
    }
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8f3f, roughness: 0.9 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x27693a, roughness: 0.9 });
    const palmT = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.3, 6, 6), trunkMat, palms.length);
    const palmL = new THREE.InstancedMesh(new THREE.SphereGeometry(1.7, 6, 4), leafMat, palms.length);
    palmL.scale.y = 0.5;
    palms.forEach((p, k) => {
      M.compose(new THREE.Vector3(p.x, 3 * p.s, p.z), Q.identity(), new THREE.Vector3(p.s, p.s, p.s));
      palmT.setMatrixAt(k, M);
      M.compose(new THREE.Vector3(p.x, 6.1 * p.s, p.z), Q.identity(), new THREE.Vector3(p.s, p.s, p.s));
      palmL.setMatrixAt(k, M);
      if (p.x < CITY_MAX) this._addColliderBox(p.x, p.z, 0.8, 0.8, 4);
    });
    const pineT = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.35, 3, 6), trunkMat, pines.length);
    const pineC = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 6, 7), pineMat, pines.length);
    pines.forEach((p, k) => {
      M.compose(new THREE.Vector3(p.x, 1.5 * p.s, p.z), Q.identity(), new THREE.Vector3(p.s, p.s, p.s));
      pineT.setMatrixAt(k, M);
      M.compose(new THREE.Vector3(p.x, 5.2 * p.s, p.z), Q.identity(), new THREE.Vector3(p.s, p.s, p.s));
      pineC.setMatrixAt(k, M);
      this._addColliderBox(p.x, p.z, 1, 1, 4);
    });
    palmT.castShadow = pineT.castShadow = pineC.castShadow = true;
    S.add(palmT, palmL, pineT, pineC);

    // feux de circulation aux intersections (instanced + couleurs dynamiques)
    const inter = [];
    for (let i = 1; i < GRID; i++) for (let j = 1; j < GRID; j++) inter.push({ i, j, x: roadCoord(i), z: roadCoord(j) });
    this.lightMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.5, 1.2, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      inter.length * 2,
    );
    inter.forEach((n, k) => {
      // feu pour la circulation NS (coin -x,-z) ; feu EW (coin +x,+z)
      M.compose(new THREE.Vector3(n.x - ROAD / 2 - 1, 4.6, n.z - ROAD / 2 - 1), Q.identity(), new THREE.Vector3(1, 1, 1));
      this.lightMesh.setMatrixAt(k * 2, M);
      M.compose(new THREE.Vector3(n.x + ROAD / 2 + 1, 4.6, n.z + ROAD / 2 + 1), Q.identity(), new THREE.Vector3(1, 1, 1));
      this.lightMesh.setMatrixAt(k * 2 + 1, M);
      this.trafficLights.push({ ...n, axis: 0, instId: k * 2 });
      this.trafficLights.push({ ...n, axis: 1, instId: k * 2 + 1 });
    });
    this.lightMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(inter.length * 6), 3);
    S.add(this.lightMesh);
    this.updateTrafficLights(0);
  }

  _specialZones() {
    const S = this.scene;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion();

    // Port maritime (sud-est)
    const portX = roadCoord(GRID - 2) + CELL / 2, portZ = roadCoord(GRID - 2) + CELL / 2;
    const dock = new THREE.Mesh(new THREE.BoxGeometry(CELL * 2, 1.5, CELL * 2),
      new THREE.MeshStandardMaterial({ color: 0x6a6f76, roughness: 0.9 }));
    dock.position.set(portX, 0.4, portZ); dock.receiveShadow = true;
    S.add(dock);
    const contColors = [0xc23b22, 0x2266c2, 0x2f9e44, 0xd4a017, 0x8899aa];
    const containers = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 2.6, 2.5),
      new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.3 }), 90);
    const cCol = new THREE.Color();
    for (let k = 0; k < 90; k++) {
      const x = portX - CELL + Math.random() * CELL * 2, z = portZ - CELL + Math.random() * CELL * 2;
      const stack = Math.floor(Math.random() * 3);
      M.compose(new THREE.Vector3(x, 1.6 + stack * 2.7, z),
        Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() < 0.5 ? 0 : Math.PI / 2), new THREE.Vector3(1, 1, 1));
      containers.setMatrixAt(k, M);
      cCol.setHex(contColors[k % contColors.length]);
      containers.setColorAt(k, cCol);
      if (stack === 0) this._addColliderBox(x, z, 6, 6, 3);
    }
    containers.castShadow = true;
    S.add(containers);
    for (let k = 0; k < 3; k++) {
      const crane = new THREE.Group();
      const legMat = new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.6, metalness: 0.4 });
      for (const dx of [-8, 8]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 30, 1.2), legMat);
        leg.position.set(dx, 15, 0); leg.castShadow = true; crane.add(leg);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(46, 1.6, 2), legMat);
      beam.position.y = 30; beam.castShadow = true; crane.add(beam);
      crane.position.set(portX - CELL + k * 40, 0, portZ + CELL);
      S.add(crane);
      this._addColliderBox(crane.position.x, crane.position.z, 18, 4, 30);
    }
    this.mapRects.push({ x: portX, z: portZ, w: CELL * 2, h: CELL * 2, color: '#5a6068' });

    // Aéroport (nord)
    const airZ = ORIGIN - 260, airX = 0;
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(90, 620),
      new THREE.MeshStandardMaterial({ color: 0x3a3b40, roughness: 0.95 }));
    runway.rotation.x = -Math.PI / 2; runway.position.set(airX, 0.02, airZ); runway.receiveShadow = true;
    S.add(runway);
    this.mapRects.push({ x: airX, z: airZ, w: 90, h: 620, color: '#3a3b40' });
    for (const dx of [-140, 140]) {
      const hangar = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 60, 12, 1, false, 0, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.5, metalness: 0.5 }));
      hangar.rotation.set(0, Math.PI / 2, 0);
      hangar.position.set(airX + dx, 0, airZ); hangar.castShadow = true;
      S.add(hangar);
      this._addColliderBox(airX + dx, airZ, 60, 44, 22);
    }
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 40, 10),
      new THREE.MeshStandardMaterial({ color: 0xcfd6dd, roughness: 0.5 }));
    tower.position.set(airX + 60, 20, airZ + 80); tower.castShadow = true;
    S.add(tower);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(9, 7, 8, 10),
      new THREE.MeshStandardMaterial({ color: 0x35507a, roughness: 0.2, metalness: 0.7 }));
    cab.position.set(airX + 60, 42, airZ + 80);
    S.add(cab);
    this._addColliderBox(airX + 60, airZ + 80, 14, 14, 40);

    // Stations-service & commerces (panneaux) sur blocs commerciaux aléatoires
    const signTex = (txt, bg) => canvasTex(256, 128, (ctx) => {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 52px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, 128, 64);
    });
    const shops = [
      { t: 'GAS', c: '#c23b22', n: 6 }, { t: 'BURGER', c: '#d4a017', n: 5 },
      { t: 'CLUB', c: '#b04fc2', n: 5 }, { t: 'MART', c: '#2f9e44', n: 6 },
    ];
    for (const sh of shops) {
      for (let k = 0; k < sh.n; k++) {
        const i = 2 + Math.floor(Math.random() * (GRID - 4)), j = 2 + Math.floor(Math.random() * (GRID - 4));
        if (['downtown', 'port', 'airport'].includes(this.district(i, j))) continue;
        const x = roadCoord(i) + CELL / 2 + ROAD / 2 + 2, z = roadCoord(j) + CELL / 2;
        const shop = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 12),
          new THREE.MeshStandardMaterial({ color: 0xd8d2c8, roughness: 0.8 }));
        shop.position.set(x, 3.5, z); shop.castShadow = true;
        S.add(shop);
        this._addColliderBox(x, z, 16, 12, 7);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 5),
          new THREE.MeshBasicMaterial({ map: signTex(sh.t, sh.c), toneMapped: false }));
        sign.position.set(x, 9.5, z - 6.1);
        S.add(sign);
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5, 0.6),
          new THREE.MeshStandardMaterial({ color: 0x555555 }));
        pole.position.set(x, 2.5, z - 6.2);
        S.add(pole);
      }
    }

    // parkings : quelques blocs résidentiels devenus parkings avec lignes
    for (let k = 0; k < 8; k++) {
      const i = 3 + Math.floor(Math.random() * (GRID - 6)), j = 3 + Math.floor(Math.random() * (GRID - 6));
      const d = this.district(i, j);
      if (d !== 'residential' && d !== 'commercial') continue;
      const x = roadCoord(i) + CELL / 2, z = roadCoord(j) + CELL / 2;
      const lot = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK - 4, BLOCK - 4),
        new THREE.MeshStandardMaterial({ color: 0x4a4b50, roughness: 0.95 }));
      lot.rotation.x = -Math.PI / 2; lot.position.set(x, 0.13, z); lot.receiveShadow = true;
      S.add(lot);
      this.mapRects.push({ x, z, w: BLOCK, h: BLOCK, color: '#4a4b50' });
      this.spawnPoints.push({ x: x - 15, z: z + 12, rot: 0 }, { x: x - 5, z: z + 12, rot: 0 },
        { x: x + 5, z: z + 12, rot: 0 }, { x: x + 15, z: z + 12, rot: 0 });
    }
    // spawns de secours
    for (let k = 0; k < 30; k++) {
      const i = Math.floor(Math.random() * GRID), j = Math.floor(Math.random() * GRID);
      this.spawnPoints.push({ x: roadCoord(i) + CELL / 2 + LANE, z: roadCoord(j) + 6, rot: 0 });
    }
  }

  _buildGraph() {
    this.nodes = [];
    for (let i = 0; i <= GRID; i++) {
      this.nodes[i] = [];
      for (let j = 0; j <= GRID; j++) {
        this.nodes[i][j] = { i, j, x: roadCoord(i), z: roadCoord(j), links: [] };
      }
    }
    for (let i = 0; i <= GRID; i++) for (let j = 0; j <= GRID; j++) {
      const n = this.nodes[i][j];
      if (i < GRID) n.links.push(this.nodes[i + 1][j]);
      if (i > 0) n.links.push(this.nodes[i - 1][j]);
      if (j < GRID) n.links.push(this.nodes[i][j + 1]);
      if (j > 0) n.links.push(this.nodes[i][j - 1]);
    }
  }

  // état des feux : phase globale par parité + décalage
  updateTrafficLights(t) {
    if (!this.lightMesh) return;
    const c = new THREE.Color();
    for (const L of this.trafficLights) {
      const phase = Math.floor((t * 0.09 + (L.i + L.j) * 0.37) % 2);
      const green = (phase === 0) === (L.axis === 0);
      c.setHex(green ? 0x22cc44 : 0xdd2222);
      this.lightMesh.setColorAt(L.instId, c);
    }
    this.lightMesh.instanceColor.needsUpdate = true;
    this._lightPhaseFn = (i, j, axis) => {
      const phase = Math.floor((t * 0.09 + (i + j) * 0.37) % 2);
      return (phase === 0) === (axis === 0);
    };
  }

  lightGreen(i, j, axis) { return this._lightPhaseFn ? this._lightPhaseFn(i, j, axis) : true; }

  randomRoadPoint() {
    const i = Math.floor(Math.random() * GRID), j = Math.floor(Math.random() * GRID);
    const horiz = Math.random() < 0.5;
    const t = Math.random() * CELL;
    return horiz
      ? { x: roadCoord(i) + t, z: roadCoord(j) + LANE, dir: new THREE.Vector3(1, 0, 0) }
      : { x: roadCoord(i) - LANE, z: roadCoord(j) + t, dir: new THREE.Vector3(0, 0, 1) };
  }

  // dessin statique de la minimap (appelé une fois par l'UI)
  drawMinimap(ctx, size) {
    const sc = size / (GRID * CELL + 700);
    const off = size / 2;
    const T = (x, z) => [off + x * sc, off + z * sc];
    ctx.fillStyle = '#20301c'; ctx.fillRect(0, 0, size, size);
    for (const r of this.mapRects) {
      const [x, z] = T(r.x - r.w / 2, r.z - r.h / 2);
      ctx.fillStyle = r.color;
      ctx.fillRect(x, z, r.w * sc, r.h * sc);
    }
    ctx.strokeStyle = '#c2b280'; ctx.strokeRect(...T(CITY_MAX, ORIGIN - 80), 80 * sc, (GRID * CELL + 160) * sc);
  }
}
