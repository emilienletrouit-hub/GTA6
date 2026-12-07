// PNJ : piétons animés avec états (balade, discussion, fuite, au sol), réactions au joueur
import * as THREE from 'three';
import { CELL, BLOCK, ROAD, GRID, ORIGIN, roadCoord } from './world.js';

const SKINS = [0xc8a17a, 0x8a5a3a, 0xe8c39e, 0x6b4226, 0xd9a066];
const CLOTHES = [0xd4544a, 0x4a7ad4, 0x2a9d8f, 0xe0c060, 0x8848a8, 0xdddddd, 0x333333, 0xe88a4a];

export class NPCManager {
  constructor(scene, world, col, audio, count) {
    this.scene = scene; this.world = world; this.col = col; this.audio = audio;
    this.npcs = [];
    this.count = count;
    this.spawnTimer = 0;
    for (let k = 0; k < count; k++) this._spawn(true);
  }

  _spawn(anywhere) {
    // point de trottoir : bloc aléatoire, ou bloc proche du joueur
    let i, j;
    if (anywhere || !this.focus) {
      i = Math.floor(Math.random() * GRID); j = Math.floor(Math.random() * GRID);
    } else {
      const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const ci = cl(Math.floor((this.focus.x - ORIGIN) / CELL), 0, GRID - 1);
      const cj = cl(Math.floor((this.focus.z - ORIGIN) / CELL), 0, GRID - 1);
      i = cl(ci + Math.floor(Math.random() * 5) - 2, 0, GRID - 1);
      j = cl(cj + Math.floor(Math.random() * 5) - 2, 0, GRID - 1);
    }
    const side = Math.floor(Math.random() * 4);
    const cx = roadCoord(i) + CELL / 2, cz = roadCoord(j) + CELL / 2;
    const off = BLOCK / 2 + 2;
    let x, z;
    if (side === 0) { x = cx + (Math.random() - 0.5) * BLOCK; z = cz - off; }
    else if (side === 1) { x = cx + (Math.random() - 0.5) * BLOCK; z = cz + off; }
    else if (side === 2) { x = cx - off; z = cz + (Math.random() - 0.5) * BLOCK; }
    else { x = cx + off; z = cz + (Math.random() - 0.5) * BLOCK; }

    const n = this._makeNPC();
    n.group.position.set(x, 0, z);
    n.state = 'walk';
    n.target = this._nextTarget(n);
    n.speed = 1.2 + Math.random() * 0.9;
    n.phase = Math.random() * 10;
    n.stateTimer = 5 + Math.random() * 15;
    n.downTimer = 0;
    this.scene.add(n.group);
    this.npcs.push(n);
    return true;
  }

  _makeNPC() {
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: SKINS[Math.floor(Math.random() * SKINS.length)], roughness: 0.9 });
    const cloth = new THREE.MeshStandardMaterial({ color: CLOTHES[Math.floor(Math.random() * CLOTHES.length)], roughness: 0.9 });
    const pants = new THREE.MeshStandardMaterial({ color: Math.random() < 0.5 ? 0x22304a : 0x333333, roughness: 0.9 });
    const mk = (w, h, d, m, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh;
    };
    mk(0.4, 0.5, 0.22, cloth, 0, 1.12, 0);
    const head = mk(0.22, 0.24, 0.22, skin, 0, 1.52, 0);
    mk(0.12, 0.48, 0.12, cloth, 0.26, 1.1, 0).geometry.translate(0, -0.2, 0);
    mk(0.12, 0.48, 0.12, cloth, -0.26, 1.1, 0).geometry.translate(0, -0.2, 0);
    const legL = mk(0.14, 0.6, 0.15, pants, 0.1, 0.85, 0); legL.geometry.translate(0, -0.27, 0);
    const legR = mk(0.14, 0.6, 0.15, pants, -0.1, 0.85, 0); legR.geometry.translate(0, -0.27, 0);
    const npc = { group: g, head, legL, legR, armL: g.children[2], armR: g.children[3] };
    return npc;
  }

  _nextTarget(n) {
    // marche le long des trottoirs : point aléatoire sur un bloc voisin
    const p = n.group.position;
    const i = Math.floor((p.x - roadCoord(0)) / CELL), j = Math.floor((p.z - roadCoord(0)) / CELL);
    const ni = Math.max(0, Math.min(GRID - 1, i + Math.floor(Math.random() * 3) - 1));
    const nj = Math.max(0, Math.min(GRID - 1, j + Math.floor(Math.random() * 3) - 1));
    const side = Math.floor(Math.random() * 4);
    const off = BLOCK / 2 + 2;
    const cx = roadCoord(ni) + CELL / 2, cz = roadCoord(nj) + CELL / 2;
    if (side === 0) return { x: cx + (Math.random() - 0.5) * BLOCK, z: cz - off };
    if (side === 1) return { x: cx + (Math.random() - 0.5) * BLOCK, z: cz + off };
    if (side === 2) return { x: cx - off, z: cz + (Math.random() - 0.5) * BLOCK };
    return { x: cx + off, z: cz + (Math.random() - 0.5) * BLOCK };
  }

  scare(x, z, radius, strength = 1) {
    for (const n of this.npcs) {
      if (n.state === 'down') continue;
      const d = Math.hypot(n.group.position.x - x, n.group.position.z - z);
      if (d < radius) {
        n.state = 'flee';
        n.fleeFrom = { x, z };
        n.stateTimer = 4 + strength * 3 + Math.random() * 3;
        n.speed = 5 + Math.random() * 2;
      }
    }
  }

  knockDown(n) {
    n.state = 'down';
    n.downTimer = 6 + Math.random() * 6;
    n.group.rotation.x = -Math.PI / 2;
    n.group.position.y = 0.35;
  }

  update(dt, player, vehicles, police, ui) {
    this.focus = player.pos;
    // maintien de la population près du joueur
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.npcs.length < this.count) {
      this.spawnTimer = 0.25;
      this._spawn(false);
    }
    for (let k = this.npcs.length - 1; k >= 0; k--) {
      const n = this.npcs[k];
      const p = n.group.position;
      const distP = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (distP > 240) { this.scene.remove(n.group); this.npcs.splice(k, 1); continue; }
      if (distP > 140) continue; // update allégé au loin

      if (n.state === 'down') {
        n.downTimer -= dt;
        if (n.downTimer <= 0) { n.state = 'walk'; n.group.rotation.x = 0; n.group.position.y = 0; n.speed = 1.2 + Math.random(); }
        continue;
      }

      // réactions : véhicules rapides à proximité => fuite
      for (const v of vehicles) {
        if (v.removed || Math.abs(v.speed) < 9) continue;
        const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
        if (d < 7 && v.driver === 'player') {
          this.scare(v.pos.x, v.pos.z, 9, 1.2);
          break;
        }
      }
      // réaction au joueur qui court vers eux
      if (n.state !== 'flee' && distP < 2.2 && player.speed > 6) this.scare(p.x, p.z, 2, 0.5);

      let moveX = 0, moveZ = 0, speed = n.speed;
      if (n.state === 'walk' || n.state === 'chat') {
        n.stateTimer -= dt;
        if (n.state === 'chat') {
          speed = 0;
          if (n.stateTimer <= 0) { n.state = 'walk'; n.stateTimer = 8 + Math.random() * 12; }
        } else {
          if (n.stateTimer <= 0) {
            // commencer une discussion si un autre PNJ est proche
            let buddy = null, bd = 9;
            for (const o of this.npcs) {
              if (o === n || o.state !== 'walk') continue;
              const d = p.distanceTo(o.group.position);
              if (d < bd) { bd = d; buddy = o; }
            }
            if (buddy && Math.random() < 0.5) {
              n.state = buddy.state = 'chat';
              n.stateTimer = buddy.stateTimer = 4 + Math.random() * 6;
              n.chatWith = buddy;
              const dx = buddy.group.position.x - p.x, dz = buddy.group.position.z - p.z;
              n.group.rotation.y = Math.atan2(dx, dz);
              buddy.group.rotation.y = Math.atan2(-dx, -dz);
            } else {
              n.target = this._nextTarget(n);
              n.stateTimer = 6 + Math.random() * 10;
            }
          }
          if (n.target) {
            const dx = n.target.x - p.x, dz = n.target.z - p.z;
            const d = Math.hypot(dx, dz);
            if (d < 1.2) { n.target = this._nextTarget(n); }
            else { moveX = dx / d; moveZ = dz / d; n.group.rotation.y = Math.atan2(moveX, moveZ); }
          }
        }
        if (n.chatWith && n.state !== 'chat') n.chatWith = null;
      } else if (n.state === 'flee') {
        n.stateTimer -= dt;
        const dx = p.x - n.fleeFrom.x, dz = p.z - n.fleeFrom.z;
        const d = Math.hypot(dx, dz) || 1;
        moveX = dx / d; moveZ = dz / d;
        n.group.rotation.y = Math.atan2(moveX, moveZ);
        if (n.stateTimer <= 0) { n.state = 'walk'; n.speed = 1.2 + Math.random() * 0.9; }
      }

      // déplacement + collisions
      if (speed > 0 && (moveX || moveZ)) {
        const nx = p.x + moveX * speed * dt, nz = p.z + moveZ * speed * dt;
        const push = this.col.resolveCircle(nx, nz, 0.35, 2);
        if (push) { p.x += push.x * 1.1; p.z += push.z * 1.1; n.target = this._nextTarget(n); }
        else { p.x = nx; p.z = nz; }
        // traverser la route : détecté par le monde, risque de se faire klaxonner
      }

      // animation
      n.phase += speed * dt * 3.2;
      const sw = Math.sin(n.phase) * (speed > 0 ? 0.6 : 0);
      n.legL.rotation.x = sw; n.legR.rotation.x = -sw;
      n.armL.rotation.x = -sw * 0.7; n.armR.rotation.x = sw * 0.7;
      if (n.state === 'chat') {
        n.armL.rotation.x = -0.4 + Math.sin(n.phase * 3) * 0.25;
        n.armR.rotation.x = -0.4 - Math.sin(n.phase * 3) * 0.25;
      }
      // percution par un véhicule
      for (const v of vehicles) {
        if (v.removed) continue;
        if (Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 1.6 && Math.abs(v.speed) > 4) {
          this.knockDown(n);
          this.scare(p.x, p.z, 18, 1.5);
          if (v.driver === 'player' && police) police.reportPedestrianHit();
          if (this.audio) this.audio.thud(8);
          break;
        }
      }
    }
  }

  nearestInteractive(pos, maxD = 2.5) {
    let best = null, bd = maxD * maxD;
    for (const n of this.npcs) {
      if (n.state === 'down') continue;
      const d = (n.group.position.x - pos.x) ** 2 + (n.group.position.z - pos.z) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  talkLines() {
    const L = [
      '« Tu as vu le coucher de soleil sur Ocean Drive ? »',
      '« Ils disent qu\'un nouveaux club ouvre sur Palm Street. »',
      '« Fais gaffe, la police est de mauvaise humeur aujourd\'hui. »',
      '« J\'adore cette ville, mais les embouteillages... »',
      '« Tu as entendu ? Des courses de rue au port ce week-end. »',
      '« Belle voiture... elle n\'est pas à toi, j\'espère ? »',
    ];
    return L[Math.floor(Math.random() * L.length)];
  }
}
