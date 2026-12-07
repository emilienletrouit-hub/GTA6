// Véhicules : construction procédurale, physique de conduite, collisions, phares
import * as THREE from 'three';

export const VEHICLE_TYPES = {
  sport: { name: 'Cheetah GT', maxSpeed: 46, accel: 16, grip: 5.2, mass: 1.0, w: 2.0, l: 4.4, h: 1.05, colors: [0xd42a2a, 0x18b2d8, 0xf2f2f2, 0x1b1b1e, 0xff7a1a] },
  super: { name: 'Vespucci X', maxSpeed: 56, accel: 21, grip: 5.8, mass: 0.9, w: 2.05, l: 4.6, h: 0.95, colors: [0xf5c518, 0x111111, 0x9b30d9, 0x0fbf9f] },
  sedan: { name: 'Primo', maxSpeed: 33, accel: 9, grip: 4.4, mass: 1.3, w: 1.95, l: 4.6, h: 1.35, colors: [0x8899aa, 0x5a6b4a, 0xb0b0b8, 0x7a4a3a, 0x2a2a30] },
  suv: { name: 'Bison 4x4', maxSpeed: 30, accel: 8.5, grip: 4.0, mass: 1.8, w: 2.2, l: 5.0, h: 1.8, colors: [0x3a4a3a, 0x222226, 0x6a5a4a, 0x8a8a92] },
  bike: { name: 'Sanchez', maxSpeed: 44, accel: 17, grip: 5.0, mass: 0.5, w: 0.8, l: 2.2, h: 1.0, colors: [0x222226, 0xd42a2a, 0x18b2d8] },
  police: { name: 'Police Cruiser', maxSpeed: 42, accel: 14, grip: 5.0, mass: 1.4, w: 2.0, l: 4.7, h: 1.4, colors: [0x1a1a2e] },
};

const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12);
wheelGeo.rotateZ(Math.PI / 2);
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8);
rimGeo.rotateZ(Math.PI / 2);
const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.3, metalness: 0.9 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.85 });

let nextId = 1;

export class Vehicle {
  constructor(type, x, z, rot = 0) {
    this.id = nextId++;
    this.type = type;
    this.spec = VEHICLE_TYPES[type];
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.heading = rot;
    this.speed = 0;
    this.steer = 0;
    this.health = 100;
    this.driver = null;       // 'player' | 'ai' | 'police' | null
    this.wheelSpin = 0;
    this.headlightsOn = false;
    this.engineOn = false;
    this.brakeLight = 0;
    this.isPolice = type === 'police';
    this._build();
    this._sync();
  }

  _build() {
    const s = this.spec, g = this.group;
    const color = s.colors[Math.floor(Math.random() * s.colors.length)];
    this.bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.75 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h * 0.55, s.l), this.bodyMat);
    body.position.y = s.h * 0.55; body.castShadow = true;
    g.add(body);
    if (this.type !== 'bike') {
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.85, s.h * 0.5, s.l * 0.5), glassMat);
      cabin.position.set(0, s.h * 0.55 + s.h * 0.28, -s.l * 0.05);
      cabin.castShadow = true;
      g.add(cabin);
    } else {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.9, 0.7), this.bodyMat);
      bar.position.set(0, 1.1, 0.4); g.add(bar);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.9), new THREE.MeshStandardMaterial({ color: 0x1a1a1a }));
      seat.position.set(0, 0.95, -0.2); g.add(seat);
    }
    // roues
    const w = this.type === 'bike' ? 0.85 : s.w * 0.62;
    this.wheels = [];
    const positions = this.type === 'bike'
      ? [[0, 0.38, s.l * 0.42], [0, 0.38, -s.l * 0.42]]
      : [[-w, 0.38, s.l * 0.32], [w, 0.38, s.l * 0.32], [-w, 0.38, -s.l * 0.32], [w, 0.38, -s.l * 0.32]];
    positions.forEach((p, i) => {
      const holder = new THREE.Group();
      holder.position.set(...p);
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      wheel.add(rim);
      holder.add(wheel);
      g.add(holder);
      this.wheels.push({ holder, wheel, front: i < 2 });
    });
    // phares / feux
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff6d0, toneMapped: false });
    hlMat.visible = false;
    this.hlMat = hlMat;
    const tlMat = new THREE.MeshBasicMaterial({ color: 0x550000, toneMapped: false });
    this.tlMat = tlMat;
    const hw = s.w * 0.32;
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), hlMat);
      hl.position.set(sx * hw, s.h * 0.55, s.l / 2 + 0.02);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.05), tlMat);
      tl.position.set(sx * hw, s.h * 0.6, -s.l / 2 - 0.02);
      g.add(tl);
    }
    // vraies lumières : uniquement pour le véhicule du joueur (perf)
    this.spot = new THREE.SpotLight(0xfff2cc, 0, 70, 0.55, 0.5, 1.2);
    this.spot.position.set(0, s.h * 0.6, s.l / 2);
    this.spotTarget = new THREE.Object3D();
    this.spotTarget.position.set(0, 0, 25);
    g.add(this.spotTarget, this.spot);
    this.spot.target = this.spotTarget;
    if (this.isPolice) {
      this.barRed = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.3),
        new THREE.MeshBasicMaterial({ color: 0xff2222, toneMapped: false }));
      this.barBlue = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.3),
        new THREE.MeshBasicMaterial({ color: 0x2244ff, toneMapped: false }));
      this.barRed.position.set(-0.3, s.h * 1.15, -0.1);
      this.barBlue.position.set(0.3, s.h * 1.15, -0.1);
      g.add(this.barRed, this.barBlue);
      this.sirenOn = false;
    }
  }

  get pos() { return this.group.position; }
  forwardVec() { return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)); }

  _sync() {
    this.group.rotation.y = this.heading;
  }

  // physique : throttle [-1..1], brake [0..1], steerInput [-1..1], dt
  update(dt, throttle, brake, steerInput, col, vehicles) {
    const s = this.spec;
    // direction lissée
    const steerMax = 0.55 * (1 - Math.min(0.65, Math.abs(this.speed) / s.maxSpeed));
    this.steer += (steerInput * steerMax - this.steer) * Math.min(1, dt * 8);
    // accélération / frein / traînée
    if (throttle > 0) this.speed += s.accel * throttle * dt;
    else if (throttle < 0) this.speed += s.accel * 0.5 * throttle * dt;
    if (brake > 0) {
      const b = brake * (this.speed > 0 ? 26 : 12) * dt;
      this.speed = Math.abs(this.speed) < b ? 0 : this.speed - Math.sign(this.speed) * b;
    }
    const drag = 0.35 + (this.speed / s.maxSpeed) * 0.9;
    this.speed -= this.speed * drag * dt * 0.4;
    this.speed = Math.max(-s.maxSpeed * 0.35, Math.min(s.maxSpeed, this.speed));
    // braquage dépendant de la vitesse
    const turn = this.steer * Math.min(1, Math.abs(this.speed) / 8) * s.grip * dt * (this.speed < 0 ? -1.2 : 1);
    this.heading += turn * 1.2;
    // intégration
    const f = this.forwardVec();
    let nx = this.pos.x + f.x * this.speed * dt;
    let nz = this.pos.z + f.z * this.speed * dt;
    // collisions bâtiments (2 cercles avant/arrière)
    let hit = null;
    const r = this.type === 'bike' ? 0.9 : 2.0;
    for (const off of [s.l * 0.35, -s.l * 0.35]) {
      const px = nx + f.x * off, pz = nz + f.z * off;
      const push = col.resolveCircle(px, pz, r, 6);
      if (push) {
        nx += push.x; nz += push.z;
        hit = push;
      }
    }
    if (hit) {
      const impact = Math.abs(this.speed);
      this.speed *= -0.25;
      this._lastImpact = impact;
    } else this._lastImpact = 0;
    this.pos.x = nx; this.pos.z = nz;
    this._sync();

    // roues
    this.wheelSpin += this.speed * dt * 2.6;
    for (const wh of this.wheels) {
      wh.wheel.rotation.x = this.wheelSpin;
      if (wh.front) wh.holder.rotation.y = this.steer * 0.9;
    }
    this.brakeLight = brake;
    this.tlMat.color.setHex(brake > 0 ? 0xff2222 : 0x550000);

    // collisions avec autres véhicules (séparation simple)
    for (const v of vehicles) {
      if (v === this || v.removed) continue;
      const dx = this.pos.x - v.pos.x, dz = this.pos.z - v.pos.z;
      const d2 = dx * dx + dz * dz;
      const minD = (this.spec.l + v.spec.l) * 0.38;
      if (d2 < minD * minD && d2 > 0.001) {
        const d = Math.sqrt(d2), push = (minD - d) / d;
        this.pos.x += dx * push * 0.5; this.pos.z += dz * push * 0.5;
        v.pos.x -= dx * push * 0.5; v.pos.z -= dz * push * 0.5;
        const rel = Math.abs(this.speed - v.speed);
        if (rel > 6) { this._lastImpact = Math.max(this._lastImpact, rel); v._lastImpact = Math.max(v._lastImpact, rel); }
        this.speed *= 0.55;
      }
    }
  }

  setHeadlights(on) {
    this.headlightsOn = on;
    this.hlMat.visible = on;
    this.spot.intensity = on ? 260 : 0;
  }

  updateSiren(t) {
    if (!this.isPolice || !this.sirenOn) return;
    const p = Math.sin(t * 12) > 0;
    this.barRed.material.color.setHex(p ? 0xff2222 : 0x550000);
    this.barBlue.material.color.setHex(p ? 0x550000 : 0x3355ff);
  }
}

// Fabrique un véhicule, l'ajoute à la scène
export function spawnVehicle(scene, type, x, z, rot = 0) {
  const v = new Vehicle(type, x, z, rot);
  scene.add(v.group);
  return v;
}
