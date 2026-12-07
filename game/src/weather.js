// Ciel physique, cycle jour/nuit, soleil/lune, météo dynamique (pluie, orage, brouillard)
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export const WEATHERS = ['clear', 'cloudy', 'rain', 'storm'];

export class Weather {
  constructor(scene, renderer, camera) {
    this.scene = scene; this.renderer = renderer; this.camera = camera;
    this.timeOfDay = 9.5;            // heures du jeu
    this.timeScale = 24 / (60 * 12); // 1 jour réelle = 12 min
    this.type = 'clear';
    this.targetType = 'clear';
    this.wetness = 0;
    this.flash = 0;
    this.nextChange = 120 + Math.random() * 180;

    this.sky = new Sky();
    this.sky.scale.setScalar(40000);
    scene.add(this.sky);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6; u.rayleigh.value = 2; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.8;

    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10; this.sun.shadow.camera.far = 500;
    const s = 160;
    this.sun.shadow.camera.left = -s; this.sun.shadow.camera.right = s;
    this.sun.shadow.camera.top = s; this.sun.shadow.camera.bottom = -s;
    this.sun.shadow.bias = -0.0004;
    scene.add(this.sun); scene.add(this.sun.target);
    this.sunDir = new THREE.Vector3(0, 1, 0);

    this.moon = new THREE.DirectionalLight(0x8899ff, 0);
    scene.add(this.moon);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x3a3f30, 0.7);
    scene.add(this.hemi);

    this.fog = new THREE.FogExp2(0xa8c4e0, 0.0016);
    scene.fog = this.fog;

    // environnement réfléchissant (PMREM du ciel) régénéré périodiquement
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.envTimer = 99;

    // pluie : points autour de la caméra
    const RAIN_N = 2600;
    const pos = new Float32Array(RAIN_N * 3);
    for (let i = 0; i < RAIN_N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 40;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMat = new THREE.PointsMaterial({ color: 0x9fb8d8, size: 0.14, transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.Points(g, this.rainMat);
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    this.rainVel = new Float32Array(RAIN_N);
    for (let i = 0; i < RAIN_N; i++) this.rainVel[i] = 32 + Math.random() * 20;

    // éclairs
    this.flashLight = new THREE.PointLight(0xcfe0ff, 0, 900, 1.2);
    scene.add(this.flashLight);

    this.sceneMatCache = [];
  }

  registerWetMaterials(list) { this.sceneMatCache = list; }

  _regenEnv() {
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.sky, 0, 0.1, 20000);
    this.scene.environment = this.envRT.texture;
    if (old) old.dispose();
  }

  update(dt, playerPos, audio) {
    this.timeOfDay = (this.timeOfDay + dt * this.timeScale) % 24;
    this.nextChange -= dt;
    if (this.nextChange <= 0) {
      this.nextChange = 150 + Math.random() * 240;
      this.targetType = WEATHERS[Math.floor(Math.random() * (Math.random() < 0.65 ? 2 : WEATHERS.length))];
    }
    // transition douce de météo
    const targetRain = (this.targetType === 'rain') ? 0.7 : (this.targetType === 'storm') ? 1 : 0;
    const targetCloud = this.targetType === 'clear' ? 0.15 : this.targetType === 'cloudy' ? 0.6 : 0.9;
    this.rainAmount = (this.rainAmount ?? 0) + (targetRain - (this.rainAmount ?? 0)) * dt * 0.15;
    this.cloudiness = (this.cloudiness ?? 0.15) + (targetCloud - (this.cloudiness ?? 0.15)) * dt * 0.15;
    this.wetness = Math.max(0, this.wetness + ((this.rainAmount > 0.3 ? 1 : 0) - this.wetness) * dt * 0.1);

    // position du soleil
    const ang = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(ang) * 1.0, az = Math.cos(ang);
    this.sunDir.set(az * 0.6, Math.max(elev, -0.35), az * 0.35 + 0.4).normalize();
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);
    const day = Math.max(0, Math.sin(ang));
    const dusk = Math.max(0, 1 - Math.abs(Math.sin(ang)) * 4);

    const u = this.sky.material.uniforms;
    u.turbidity.value = 2 + this.cloudiness * 12;
    u.rayleigh.value = 1.2 + dusk * 2.2;
    u.mieCoefficient.value = 0.004 + this.cloudiness * 0.01;

    this.sun.position.copy(playerPos).addScaledVector(this.sunDir, 220);
    this.sun.target.position.copy(playerPos);
    const sunI = day * (1 - this.cloudiness * 0.75);
    this.sun.intensity = sunI * 3.0;
    this.sun.color.setRGB(1, 0.94 - dusk * 0.25, 0.85 - dusk * 0.45);
    this.sun.castShadow = sunI > 0.05;
    this.moon.intensity = Math.max(0, -Math.sin(ang)) * 0.25 * (1 - this.cloudiness * 0.5);
    this.moon.position.copy(playerPos).addScaledVector(this.sunDir, -200);
    this.hemi.intensity = 0.15 + day * 0.55 + this.cloudiness * 0.1;

    // exposition + brouillard
    const night = 1 - day;
    this.renderer.toneMappingExposure = 0.35 + day * 0.35 * (1 - this.cloudiness * 0.3);
    const fogDay = new THREE.Color(0xa8c4e0), fogDusk = new THREE.Color(0xd88a5a), fogNight = new THREE.Color(0x0a1020);
    const fc = fogNight.clone().lerp(fogDay, day).lerp(fogDusk, dusk * 0.6 * (1 - this.cloudiness * 0.5));
    this.fog.color.copy(fc);
    this.fog.density = 0.0011 + this.cloudiness * 0.0009 + this.rainAmount * 0.0016 + night * 0.0006;

    // pluie suit la caméra
    const raining = this.rainAmount > 0.02;
    this.rainMat.opacity = this.rainAmount * 0.55;
    if (raining) {
      this.rain.position.set(playerPos.x, playerPos.y, playerPos.z);
      const p = this.rain.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - this.rainVel[i] * dt;
        if (y < 0) y = 40 + Math.random() * 6;
        p.setY(i, y);
      }
      p.needsUpdate = true;
    }
    if (audio) audio.setRain(this.rainAmount);

    // orage : éclairs
    if (this.targetType === 'storm' && this.rainAmount > 0.5) {
      if (Math.random() < dt * 0.12) {
        this.flash = 1;
        this.flashLight.position.set(playerPos.x + (Math.random() - 0.5) * 300, 120, playerPos.z + (Math.random() - 0.5) * 300);
        if (audio) audio.thunder();
      }
    }
    this.flash = Math.max(0, this.flash - dt * 3);
    this.flashLight.intensity = this.flash * 2500;
    this.renderer.toneMappingExposure += this.flash * 0.5;

    // routes mouillées
    if (this.sceneMatCache.length) {
      for (const m of this.sceneMatCache) {
        if (!m.userData.baseRough) m.userData.baseRough = m.roughness;
        m.roughness = m.userData.baseRough * (1 - this.wetness * 0.65);
        m.envMapIntensity = 0.3 + this.wetness * 1.4;
      }
    }

    // fenêtres des bâtiments allumées la nuit
    if (this.windowMats) for (const m of this.windowMats) m.emissiveIntensity = 0.02 + night * 0.9;

    // environnement : regénérer toutes les ~30s ou à grands changements
    this.envTimer += dt;
    if (this.envTimer > 20) { this.envTimer = 0; this._regenEnv(); }
  }

  getHourString() {
    const h = Math.floor(this.timeOfDay), m = Math.floor((this.timeOfDay % 1) * 60);
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  isNight() { return this.timeOfDay < 6.2 || this.timeOfDay > 19.8; }
}
