// Circulation IA : véhicules autonomes sur le graphe routier, feux, évitements
import * as THREE from 'three';
import { GRID, CELL, ORIGIN, LANE_OFF } from './constants.js';
import { Vehicle } from './vehicles.js';

export class Traffic {
  constructor(scene, world, col, count, gameVehicles) {
    this.scene = scene; this.world = world; this.col = col;
    this.gameVehicles = gameVehicles;
    this.cars = [];
    this.pool = [];
    this.count = count;
    this.spawnTimer = 0;
    for (let k = 0; k < count; k++) this._spawn(true);
  }

  _types() {
    const r = Math.random();
    if (r < 0.2) return 'sport';
    if (r < 0.35) return 'suv';
    if (r < 0.4) return 'super';
    return 'sedan';
  }

  _spawn(anywhere) {
    const v = this.pool.pop();
    const node = anywhere || !this.focus ? this._randomNode() : this._nodeNearFocus();
    const dir = node.links[Math.floor(Math.random() * node.links.length)];
    let x, z, heading;
    const dx = Math.sign(dir.i - node.i), dz = Math.sign(dir.j - node.j);
    // conduite à droite : décalage latéral selon l'axe
    if (dx !== 0) { x = node.x; z = node.z + (dx > 0 ? LANE_OFF : -LANE_OFF); heading = dx > 0 ? Math.PI / 2 : -Math.PI / 2; }
    else { x = node.x + (dz > 0 ? -LANE_OFF : LANE_OFF); z = node.z; heading = dz > 0 ? 0 : Math.PI; }
    const car = v || this._makeCar(this._types());
    car.pos.set(x, 0, z);
    car.heading = heading;
    car.speed = 8 + Math.random() * 8;
    car.driver = 'ai';
    car.routeFrom = node;
    car.routeTo = dir;
    car.stuck = 0;
    car.wait = 0;
    car.honkCd = 0;
    car.group.visible = true;
    if (!v) this.scene.add(car.group);
    this.cars.push(car);
    this.gameVehicles.push(car);
    return true;
  }

  _makeCar(type) {
    return new Vehicle(type, 0, 0, 0);
  }

  _randomNode() {
    const i = Math.floor(Math.random() * (GRID + 1)), j = Math.floor(Math.random() * (GRID + 1));
    return this.world.nodes[i][j];
  }

  _nodeNearFocus() {
    const ci = Math.round((this.focus.x - ORIGIN) / CELL);
    const cj = Math.round((this.focus.z - ORIGIN) / CELL);
    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const i = cl(ci + Math.floor(Math.random() * 7) - 3, 0, GRID);
    const j = cl(cj + Math.floor(Math.random() * 7) - 3, 0, GRID);
    return this.world.nodes[i][j];
  }

  setFocus(p) { this.focus = p; }

  update(dt, player, vehicles, police) {
    if (!this.focus) this.focus = player.pos;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.cars.length < this.count) {
      this.spawnTimer = 0.3;
      this._spawn(false);
    }
    const toRemove = [];
    for (const car of this.cars) {
      const distP = Math.hypot(car.pos.x - this.focus.x, car.pos.z - this.focus.z);
      if (distP > 320) { toRemove.push(car); continue; }
      // frustum/perf : loin => update allégé
      const near = distP < 180;
      if (!near) { continue; }

      // direction vers le noeud suivant, en gardant la voie de droite
      const to = car.routeTo;
      const dx = Math.sign(to.i - car.routeFrom.i), dz = Math.sign(to.j - car.routeFrom.j);
      let tx, tz;
      if (dx !== 0) { tx = to.x; tz = to.z + (dx > 0 ? LANE_OFF : -LANE_OFF); }
      else { tx = to.x + (dz > 0 ? -LANE_OFF : LANE_OFF); tz = to.z; }
      const aheadDx = tx - car.pos.x, aheadDz = tz - car.pos.z;
      const targetHeading = Math.atan2(aheadDx, aheadDz);
      let dh = targetHeading - car.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      const steer = Math.max(-1, Math.min(1, dh * 2.2));

      // vitesse cible
      let want = 12 + Math.random() * 0.1;
      const distNode = Math.hypot(tx - car.pos.x, tz - car.pos.z);
      // feu rouge à l'approche de l'intersection
      if (distNode < 16 && distNode > 7) {
        const axis = dx !== 0 ? 0 : 1;
        if (!this.world.lightGreen(to.i, to.j, axis)) want = 0;
      }
      // véhicule devant ?
      const f = new THREE.Vector3(Math.sin(car.heading), 0, Math.cos(car.heading));
      for (const o of vehicles) {
        if (o === car || o.removed) continue;
        const rx = o.pos.x - car.pos.x, rz = o.pos.z - car.pos.z;
        const fd = rx * f.x + rz * f.z;
        if (fd > 0 && fd < 11) {
          const side = Math.abs(rx * f.z - rz * f.x);
          if (side < 2.4) want = Math.min(want, Math.max(0, (fd - 5) * 2.2));
        }
      }
      // joueur piéton devant => freiner (et klaxonner)
      if (!player.vehicle) {
        const rx = player.pos.x - car.pos.x, rz = player.pos.z - car.pos.z;
        const fd = rx * f.x + rz * f.z;
        if (fd > 0 && fd < 9 && Math.abs(rx * f.z - rz * f.x) < 2.2) {
          want = 0;
          car.honkCd -= dt;
          if (car.honkCd <= 0) { car.honkCd = 2.5; police && police.onHonk(car); }
        }
      }
      // piétons IA devant => freiner
      const acc = want > car.speed ? 0.7 : 0;
      const brake = want < car.speed - 1 ? Math.min(1, (car.speed - want) * 0.25) : 0;
      car.update(dt, acc, brake, steer, this.col, vehicles);
      if (car._lastImpact > 8 && police) police.reportHitAndRun(car, car._lastImpact);

      // noeud atteint => suivant
      if (distNode < 4) {
        car.routeFrom = to;
        const options = to.links.filter(n => n !== car.routeFrom);
        car.routeTo = options[Math.floor(Math.random() * options.length)] || to.links[0];
      }
      // bloqué trop longtemps => respawn ailleurs
      if (Math.abs(car.speed) < 0.5 && want > 1) { car.stuck += dt; if (car.stuck > 12) toRemove.push(car); }
      else car.stuck = 0;
    }
    for (const car of toRemove) {
      let idx = this.cars.indexOf(car);
      if (idx >= 0) this.cars.splice(idx, 1);
      idx = this.gameVehicles.indexOf(car);
      if (idx >= 0) this.gameVehicles.splice(idx, 1);
      car.driver = null;
      car.group.visible = false;
      this.pool.push(car);
    }
  }
}
