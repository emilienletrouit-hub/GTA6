// Police : 5 étoiles de recherche, patrouilles, poursuites pédestres/véhicules, arrestation
import * as THREE from 'three';
import { GRID } from './constants.js';
import { Vehicle, spawnVehicle } from './vehicles.js';

export class Police {
  constructor(scene, world, col, audio) {
    this.scene = scene; this.world = world; this.col = col; this.audio = audio;
    this.wanted = 0;             // 0..5
    this.heat = 0;               // 0..100 par étoile
    this.units = [];             // voitures de police
    this.evasionTimer = 0;
    this.bustTimer = 0;
    this.spawnTimer = 0;
    this.stars = 0;
    this.patrolTimer = 0;
    for (let k = 0; k < 3; k++) this._spawnPatrol(true);
  }

  _spawnPatrol(anywhere) {
    const i = Math.floor(Math.random() * GRID), j = Math.floor(Math.random() * GRID);
    const n = this.world.nodes[i][j];
    const d = this.focus ? Math.hypot(n.x - this.focus.x, n.z - this.focus.z) : 0;
    if (!anywhere && this.focus && (d > 260 || d < 50)) return null;
    const v = spawnVehicle(this.scene, 'police', n.x + 3.2, n.z, Math.PI / 2);
    v.driver = 'police';
    v.patrolNode = n;
    v.sirenOn = false;
    this.units.push(v);
    return v;
  }

  setWanted(n) {
    this.wanted = Math.max(0, Math.min(5, n));
    if (this.wanted > 0) for (const u of this.units) u.sirenOn = true;
  }

  addHeat(amount, player) {
    this.heat += amount;
    const newStars = Math.min(5, Math.floor(this.heat / 20));
    if (newStars > this.wanted) {
      this.setWanted(newStars);
      if (this.audio) this.audio.blip(520, 0.3, 0.15, 'square');
      return true;
    }
    return false;
  }

  // appelé quand le joueur percute un piéton
  reportPedestrianHit() { this.addHeat(25 + Math.random() * 10); }
  reportHitAndRun(car, impact) { this.addHeat(impact * 0.12); }
  reportCopHit() { this.addHeat(30); }
  onHonk(car) { /* les klaxons n'alertent pas la police */ }

  _playerVisible(u, player) {
    const d = u.pos.distanceTo(player.pos);
    if (d > (this.wanted >= 3 ? 90 : 55)) return false;
    return true;
  }

  update(dt, player, vehicles, ui, camRig) {
    this.focus = player.pos;
    const playerVeh = player.vehicle;

    // patrouilles : respawn pour maintenir la densité
    this.patrolTimer -= dt;
    if (this.patrolTimer <= 0) {
      this.patrolTimer = 4;
      const active = this.units.filter(u => !u.chasing);
      if (active.length < 3) this._spawnPatrol(false);
    }

    for (const u of this.units) {
      u.updateSiren(performance.now() * 0.001);
      const distP = u.pos.distanceTo(player.pos);
      if (distP > 350) { u.chasing = false; }

      if (this.wanted > 0 && this._playerVisible(u, player)) {
        u.chasing = true;
        u.sirenOn = true;
        // poursuite
        const tx = player.pos.x, tz = player.pos.z;
        const dx = tx - u.pos.x, dz = tz - u.pos.z;
        const targetHeading = Math.atan2(dx, dz);
        let dh = targetHeading - u.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        const steer = Math.max(-1, Math.min(1, dh * 2.4));
        const dist = Math.hypot(dx, dz);
        const want = playerVeh ? Math.min(u.spec.maxSpeed, 16 + this.wanted * 6) : (dist > 12 ? 10 : 0);
        const acc = want > u.speed ? 0.9 : 0;
        const brake = want < u.speed - 2 ? Math.min(1, (u.speed - want) * 0.3) : 0;
        u.update(dt, acc, brake, steer, this.col, vehicles);
        // contact avec le joueur piéton => tentative d'arrestation
        if (!playerVeh && dist < 4.5) this.bustTimer += dt;
        // tamponner le véhicule du joueur
        if (playerVeh && dist < 5) {
          if (Math.abs(u.speed) > 10) camRig && camRig.addShake(0.3);
        }
      } else {
        // patrouille sur le graphe
        u.chasing = false;
        if (!u.patrolNode) u.patrolNode = this.world.nodes[2][2];
        const to = u.patrolTarget && Math.hypot(u.patrolTarget.x - u.pos.x, u.patrolTarget.z - u.pos.z) > 5
          ? u.patrolTarget : null;
        if (!to) {
          const options = u.patrolNode.links;
          u.patrolTarget = options[Math.floor(Math.random() * options.length)];
          u.patrolNode = u.patrolTarget;
        }
        if (u.patrolTarget) {
          const dx = u.patrolTarget.x - u.pos.x, dz = u.patrolTarget.z - u.pos.z;
          const targetHeading = Math.atan2(dx, dz);
          let dh = targetHeading - u.heading;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          const steer = Math.max(-1, Math.min(1, dh * 2));
          u.update(dt, u.speed < 9 ? 0.6 : 0, 0, steer, this.col, vehicles);
        }
      }
    }

    // sirène audio : unité la plus proche
    let nearest = null, nd = 1e9;
    for (const u of this.units) {
      if (!u.sirenOn) continue;
      const d = u.pos.distanceTo(player.pos);
      if (d < nd) { nd = d; nearest = u; }
    }
    if (nearest && this.audio) {
      const cam = camRig ? camRig.camera.position : player.pos;
      const toCam = new THREE.Vector3().subVectors(nearest.pos, cam);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camRig ? camRig.camera.quaternion : new THREE.Quaternion());
      this.audio.ensureSiren();
      this.audio.sirenUpdate(dt, true, nd, toCam.normalize().dot(right));
    } else if (this.audio) this.audio.sirenUpdate(dt, false, 1e9, 0);

    // disparition des étoiles quand on s'échappe
    if (this.wanted > 0) {
      let anyClose = false;
      for (const u of this.units) if (u.chasing && u.pos.distanceTo(player.pos) < 95) { anyClose = true; break; }
      if (anyClose) this.evasionTimer = 0;
      else {
        this.evasionTimer += dt;
        if (this.evasionTimer > 18) {
          this.evasionTimer = 0;
          this.heat = Math.max(0, this.heat - 25);
          this.setWanted(Math.floor(this.heat / 20));
          if (ui) ui.toast(this.wanted > 0 ? 'Vous perdez la police...' : 'Vous avez semé la police !');
        }
      }
      // arrestation : joueur à l'arrêt entouré
      const surrounded = !playerVeh
        ? this.units.some(u => u.chasing && u.pos.distanceTo(player.pos) < 6)
        : (playerVeh.speed < 2 && this.units.some(u => u.chasing && u.pos.distanceTo(player.pos) < 7));
      if (surrounded) this.bustTimer += dt; else this.bustTimer = Math.max(0, this.bustTimer - dt * 0.7);
      if (this.bustTimer > 2.6 && ui) { this.busted(player, ui); }
    } else {
      this.heat = Math.max(0, this.heat - dt * 2);
      this.bustTimer = 0;
      // sirènes coupées sur les patrouilles
      for (const u of this.units) u.sirenOn = false;
    }
  }

  busted(player, ui) {
    this.bustTimer = 0;
    this.heat = 0; this.setWanted(0);
    player.money = Math.max(0, player.money - 200);
    if (player.vehicle) player.exitVehicle();
    // respawn au poste (centre-ville)
    const n = this.world.nodes[Math.floor(GRID / 2)][Math.floor(GRID / 2)];
    player.pos.set(n.x + 8, 0, n.z + 8);
    ui.toast('ARRÊTÉ ! Amende : -$200');
    ui.flash('busted');
    for (const u of this.units) { u.chasing = false; u.sirenOn = false; }
  }

  wasted(player, ui) {
    this.heat = 0; this.setWanted(0);
    player.money = Math.max(0, player.money - 150);
    if (player.vehicle) player.exitVehicle();
    const n = this.world.nodes[3][Math.floor(GRID / 2)];
    player.pos.set(n.x - 8, 0, n.z + 8);
    player.heal();
    ui.toast('HOSPITALISÉ ! Frais : -$150');
    ui.flash('wasted');
  }
}
