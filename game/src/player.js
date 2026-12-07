// Personnage 3e personne : squelette procédural, animations, déplacements, entrée/sortie véhicule
import * as THREE from 'three';
import { CITY_MAX } from './world.js';

const SKIN = 0xc8a17a, SHIRT = 0x2a9d8f, PANTS = 0x22304a, SHOES = 0x1a1a1a, HAIR = 0x2c1e12;

export class Player {
  constructor(scene, col, audio) {
    this.scene = scene; this.col = col; this.audio = audio;
    this.group = new THREE.Group();
    this.pos = new THREE.Vector3(10, 0, 10);
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.onGround = true;
    this.health = 100;
    this.money = 500;
    this.vehicle = null;
    this.walkPhase = 0;
    this.stepTimer = 0;
    this.speed = 0;
    this._build();
    scene.add(this.group);
  }

  _build() {
    const g = this.group;
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const skin = mat(SKIN), shirt = mat(SHIRT), pants = mat(PANTS), shoes = mat(SHOES), hair = mat(HAIR);
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.24), shirt);
    this.torso.position.y = 1.15; this.torso.castShadow = true;
    this.head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), skin);
    this.head.position.y = 1.58; this.head.castShadow = true;
    const hairMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.26), hair);
    hairMesh.position.y = 0.15; this.head.add(hairMesh);
    this.armL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.13), shirt);
    this.armL.geometry.translate(0, -0.22, 0);
    this.armL.position.set(0.28, 1.4, 0);
    this.armR = this.armL.clone();
    this.armR.position.x = -0.28;
    this.legL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.62, 0.16), pants);
    this.legL.geometry.translate(0, -0.28, 0);
    this.legL.position.set(0.11, 0.88, 0);
    this.legR = this.legL.clone();
    this.legR.position.x = -0.11;
    this.footL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.24), shoes);
    this.footL.position.set(0, -0.6, 0.05); this.legL.add(this.footL);
    this.footR = this.footL.clone(); this.legR.add(this.footR);
    g.add(this.torso, this.head, this.armL, this.armR, this.legL, this.legR);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.limbs = [this.armL, this.armR, this.legL, this.legR];
  }

  setVisible(v) { this.group.visible = v; }

  // entrer dans un véhicule
  enterVehicle(v) {
    this.vehicle = v;
    v.driver = 'player';
    v.engineOn = true;
    this.setVisible(false);
    if (this.audio) this.audio.ensureEngine('player-' + v.id);
  }

  exitVehicle() {
    const v = this.vehicle;
    if (!v) return;
    v.driver = null; v.engineOn = false;
    if (this.audio) this.audio.stopEngine('player-' + v.id);
    const side = new THREE.Vector3(Math.cos(v.heading), 0, -Math.sin(v.heading)).multiplyScalar(-1.6);
    this.pos.set(v.pos.x + side.x, 0, v.pos.z + side.z);
    this.vel.set(0, 0, 0);
    this.vehicle = null;
    this.setVisible(true);
  }

  update(dt, input, camYaw, world, weather, vehicles, onDamage) {
    if (this.vehicle) { this._inVehicle(dt, input); return; }
    // direction relative caméra
    let ix = input.axis('left', 'right'), iz = input.axis('forward', 'back');
    const moving = ix !== 0 || iz !== 0;
    const run = input.isDown('run');
    const targetSpeed = moving ? (run ? 9.5 : 4.2) : 0;
    const dir = new THREE.Vector3();
    if (moving) {
      const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
      dir.set(ix * cos - iz * sin, 0, -ix * sin - iz * cos).normalize();
      this.heading = Math.atan2(dir.x, dir.z);
    }
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 8);
    const f = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.pos.x += f.x * this.speed * dt;
    this.pos.z += f.z * this.speed * dt;

    // saut / gravité
    if (input.wasPressed('jump') && this.onGround) {
      this.vel.y = 7.2; this.onGround = false;
    }
    this.vel.y -= 20 * dt;
    this.pos.y += this.vel.y * dt;
    const ground = world.groundHeightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= ground) {
      if (this.vel.y < -12 && onDamage) onDamage(Math.min(45, (-this.vel.y - 12) * 3));
      this.pos.y = ground; this.vel.y = 0; this.onGround = true;
    }

    // collisions
    const push = this.col.resolveCircle(this.pos.x, this.pos.z, 0.45, 2);
    if (push) { this.pos.x += push.x; this.pos.z += push.z; }

    // limites du monde (le joueur reste sur la plage, pas dans l'océan)
    this.pos.x = Math.max(-1400, Math.min(CITY_MAX + 72, this.pos.x));
    this.pos.z = Math.max(-1400, Math.min(1400, this.pos.z));

    // animation procédurale
    const sp01 = this.speed / 9.5;
    this.walkPhase += this.speed * dt * 2.4;
    const sw = Math.sin(this.walkPhase), amp = 0.55 * sp01 + 0.03;
    this.legL.rotation.x = sw * amp;
    this.legR.rotation.x = -sw * amp;
    this.armL.rotation.x = -sw * amp * 0.8;
    this.armR.rotation.x = sw * amp * 0.8;
    if (!this.onGround) {
      this.legL.rotation.x = 0.5; this.legR.rotation.x = -0.3;
      this.armL.rotation.x = -0.8; this.armR.rotation.x = -0.8;
    }
    this.torso.rotation.x = sp01 * 0.12;
    // pas
    if (this.onGround && this.speed > 1) {
      this.stepTimer -= dt * this.speed;
      if (this.stepTimer <= 0) { this.stepTimer = 1.6; if (this.audio) this.audio.footstep(); }
    }
    // bobbing
    this.group.position.set(this.pos.x, this.pos.y + Math.abs(Math.sin(this.walkPhase)) * 0.04 * sp01, this.pos.z);
    this.group.rotation.y = this.heading;
  }

  _inVehicle(dt, input) {
    const v = this.vehicle;
    if (!v) return;
    this.pos.copy(v.pos);
    this.pos.y = v.pos.y;
    this.heading = v.heading;
    this.group.position.copy(this.pos);
  }

  nearestVehicle(vehicles, maxD = 3.6) {
    let best = null, bd = maxD * maxD;
    for (const v of vehicles) {
      if (v.removed) continue;
      const d = (v.pos.x - this.pos.x) ** 2 + (v.pos.z - this.pos.z) ** 2;
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }

  damage(n) {
    this.health = Math.max(0, this.health - n);
  }

  heal() { this.health = 100; }
}

// Collectibles d'argent
export class Pickups {
  constructor(scene, world, audio) {
    this.items = [];
    this.scene = scene; this.audio = audio;
    const geo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2ecc71, emissive: 0x1a8a4a, emissiveIntensity: 1.4 });
    for (let k = 0; k < 45; k++) {
      const p = world.randomRoadPoint();
      const m = new THREE.Mesh(geo, mat);
      m.position.set(p.x + (Math.random() - 0.5) * 6, 1.1, p.z + (Math.random() - 0.5) * 6);
      scene.add(m);
      this.items.push({ mesh: m, value: 40 + Math.floor(Math.random() * 160), taken: false });
    }
  }

  update(dt, player, ui) {
    const t = performance.now() * 0.002;
    for (const it of this.items) {
      if (it.taken) continue;
      it.mesh.rotation.y = t;
      if (Math.abs(it.mesh.position.x - player.pos.x) < 1.6 && Math.abs(it.mesh.position.z - player.pos.z) < 1.6) {
        it.taken = true;
        it.mesh.visible = false;
        player.money += it.value;
        if (this.audio) this.audio.pickup();
        if (ui) ui.toast(`+$${it.value}`);
      }
    }
  }
}
