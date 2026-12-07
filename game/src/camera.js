// Caméra : 3e personne, capot/intérieure, cinématique — orbit souris + anti-clip bâtiments
import * as THREE from 'three';

export class CameraRig {
  constructor(camera, col) {
    this.camera = camera;
    this.col = col;
    this.mode = 0; // 0: 3e pers., 1: capot, 2: cinématique large
    this.yaw = 0;
    this.pitch = 0.25;
    this.dist = 6.5;
    this.cur = new THREE.Vector3(0, 3, 8);
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.sensitivity = 1;
  }

  cycleMode() { this.mode = (this.mode + 1) % 3; }

  mouseLook(dx, dy, sens) {
    this.yaw -= dx * sens;
    this.pitch = Math.max(-0.9, Math.min(1.2, this.pitch + dy * sens));
  }

  update(dt, input, target, inVehicle, forwardHeading) {
    const sens = this.sensitivity;
    // rotation souris
    if (inVehicle && this.mode !== 1) {
      this.yaw -= input.mouse.dx * 0.0022 * sens;
      this.pitch = Math.max(-0.5, Math.min(1.0, this.pitch + input.mouse.dy * 0.0018 * sens));
      // retour auto derrière le véhicule
      if (Math.abs(input.mouse.dx) < 0.5) {
        let d = forwardHeading - this.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.yaw += d * Math.min(1, dt * 1.6);
      }
    } else {
      this.yaw -= input.mouse.dx * 0.0024 * sens;
      this.pitch = Math.max(-0.9, Math.min(1.2, this.pitch + input.mouse.dy * 0.0019 * sens));
    }
    if (input.mouse.wheel) this.dist = Math.max(2.5, Math.min(16, this.dist + input.mouse.wheel * 0.7));

    const focus = new THREE.Vector3(target.x, target.y + (inVehicle ? 1.2 : 1.7), target.z);
    let desired;
    if (inVehicle && this.mode === 1) {
      // capot / intérieure
      const f = new THREE.Vector3(Math.sin(forwardHeading), 0, Math.cos(forwardHeading));
      const right = new THREE.Vector3(f.z, 0, -f.x);
      desired = focus.clone().addScaledVector(f, 0.4).addScaledVector(right, 0.35);
      desired.y += 0.5;
      const lookAhead = focus.clone().addScaledVector(f, 12);
      lookAhead.y += -this.pitch * 8;
      this.camera.position.lerp(desired, Math.min(1, dt * 30));
      this.camera.lookAt(lookAhead);
    } else {
      const dist = this.dist * (inVehicle ? (this.mode === 2 ? 1.9 : 1.15) : 1) + (inVehicle ? Math.abs(target.userData?.speed || 0) * 0.05 : 0);
      const dir = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        Math.cos(this.yaw) * Math.cos(this.pitch),
      );
      desired = focus.clone().addScaledVector(dir, dist);
      desired.y = Math.max(0.8, desired.y);
      // anti-clip : raccourcir si un bâtiment bloque
      const t = this.col.segmentBlocked(focus.x, focus.z, desired.x, desired.z, focus.y);
      if (t > 0) desired.lerpVectors(focus, desired, Math.max(0.12, t - 0.03));
      this.cur.lerp(desired, Math.min(1, dt * (inVehicle ? 8 : 10)));
      this.camera.position.copy(this.cur);
      this.camera.lookAt(focus);
    }

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2);
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.4;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.4;
    }
    this._focus = focus;
  }

  addShake(v) { this.shake = Math.min(1, this.shake + v); }

  // caméra cinématique du menu principal (orbite lente au-dessus de la ville)
  menuShot(t) {
    const r = 240;
    const x = Math.cos(t * 0.05) * r, z = Math.sin(t * 0.05) * r;
    this.camera.position.set(x, 90 + Math.sin(t * 0.11) * 25, z);
    this.camera.lookAt(0, 20, 0);
  }
}
