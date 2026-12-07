// Point d'entrée : bootstrap, boucle de jeu, états (menu / jeu / pause), sauvegarde
import * as THREE from 'three';
import { World, CITY_MAX, ORIGIN } from './world.js';
import { CollisionWorld } from './physics.js';
import { Input } from './input.js';
import { AudioSys } from './audio.js';
import { Weather } from './weather.js';
import { Player, Pickups } from './player.js';
import { spawnVehicle, VEHICLE_TYPES } from './vehicles.js';
import { Traffic } from './traffic.js';
import { NPCManager } from './npc.js';
import { Police } from './police.js';
import { CameraRig } from './camera.js';
import { UI } from './ui.js';

const SAVE_KEY = 'gta_vi_save';
const SETTINGS_KEY = 'gta_vi_settings';

class Game {
  constructor() {
    this.state = 'loading';
    this.settings = this.loadSettings();
    this.input = new Input();
    this.audio = new AudioSys();
    this.time = 0;
    this.fpsSamples = [];
    this.clock = new THREE.Clock();
    this.initRenderer();
    this.loadingStep('Moteur 3D...');
  }

  loadSettings() {
    const def = { quality: 'high', master: 0.8, sfx: 1, music: 0.6, sensitivity: 1, fov: 70 };
    try { return { ...def, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch (e) { return def; }
  }
  saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); }

  async init() {
    const step = async (label, fn) => {
      this.loadingStep(label);
      await new Promise(r => setTimeout(r, 30));
      fn();
    };
    await step('Construction de la ville...', () => {
      this.col = new CollisionWorld();
      this.world = new World(this.scene, this.col, this.settings.quality);
    });
    await step('Ciel et météo...', () => {
      this.weather = new Weather(this.scene, this.renderer, this.camera3d);
      this.weather.windowMats = this.world.windowMats;
      this.weather.registerWetMaterials(this.world.roadMats);
    });
    await step('Personnage...', () => {
      this.player = new Player(this.scene, this.col, this.audio);
      this.player.pos.set(ORIGIN + 40, 0, ORIGIN + 40);
    });
    await step('Véhicules...', () => {
      this.vehicles = [];
      // véhicule de départ du joueur
      const start = spawnVehicle(this.scene, 'sport', ORIGIN + 44, ORIGIN + 47, Math.PI / 2);
      this.vehicles.push(start);
      // véhicules garés sur les parkings
      const types = Object.keys(VEHICLE_TYPES).filter(t => t !== 'police');
      for (const sp of this.world.spawnPoints) {
        const t = types[Math.floor(Math.random() * types.length)];
        this.vehicles.push(spawnVehicle(this.scene, t, sp.x, sp.z, sp.rot + (Math.random() - 0.5) * 0.2));
      }
      this.pickups = new Pickups(this.scene, this.world, this.audio);
    });
    await step('Circulation et piétons...', () => {
      const q = this.uiQuality();
      this.traffic = new Traffic(this.scene, this.world, this.col, q.traffic, this.vehicles);
      this.npcs = new NPCManager(this.scene, this.world, this.col, this.audio, q.npcs);
    });
    await step('Police...', () => {
      this.police = new Police(this.scene, this.world, this.col, this.audio);
      this.vehicles.push(...this.police.units);
    });
    await step('Interface...', () => {
      this.camRig = new CameraRig(this.camera3d, this.col);
      this.ui = new UI(this);
      this.ui.showMenu();
      this.bindEvents();
    });
    this.state = 'menu';
    this.$('loading').classList.add('hidden');
    this.clock.start();
    this.loop();
  }

  uiQuality() {
    const Q = { low: { traffic: 8, npcs: 20 }, medium: { traffic: 14, npcs: 32 }, high: { traffic: 20, npcs: 44 }, ultra: { traffic: 26, npcs: 56 } };
    return Q[this.settings.quality] || Q.high;
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.6;
    document.getElementById('game-container').appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera3d = new THREE.PerspectiveCamera(this.settings.fov, window.innerWidth / window.innerHeight, 0.1, 2600);
    this.camera3d.position.set(60, 40, 120);
    window.addEventListener('resize', () => {
      this.camera3d.aspect = window.innerWidth / window.innerHeight;
      this.camera3d.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  $(id) { return document.getElementById(id); }
  loadingStep(t) { const el = this.$('loading-text'); if (el) el.textContent = t; }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (this.input.wasPressed('pause') || e.code === 'Escape') {
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused') this.resume();
      }
      if (this.state !== 'playing') return;
      this.input.requestLock(this.renderer.domElement);
      if (this.input.wasPressed('camera')) {
        this.camRig.cycleMode();
        this.ui.toast(['Caméra 3e personne', 'Caméra capot', 'Caméra cinématique'][this.camRig.mode]);
      }
      const p = this.player;
      if (!p.vehicle && this.input.wasPressed('interact')) {
        const v = p.nearestVehicle(this.vehicles);
        if (v) p.enterVehicle(v);
        else {
          const npc = this.npcs.nearestInteractive(p.pos);
          if (npc) this.ui.toast(this.npcs.talkLines());
        }
      }
      if (p.vehicle && this.input.wasPressed('exit')) {
        const v = p.vehicle;
        p.exitVehicle();
        const push = this.col.resolveCircle(p.pos.x, p.pos.z, 0.45, 2);
        if (push) { p.pos.x += push.x; p.pos.z += push.z; }
      }
    });
    // démarrage audio au premier geste
    const audioStart = () => { this.audio.init(); this.audio.resume(); this.audio.setVolumes(this.settings); };
    window.addEventListener('pointerdown', audioStart, { once: true });
    window.addEventListener('keydown', audioStart, { once: true });
  }

  startNewGame() {
    localStorage.removeItem(SAVE_KEY);
    this.resetPlayerState();
    this.beginPlay();
  }

  continueGame() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!s) { this.beginPlay(); return; }
      this.resetPlayerState();
      this.player.pos.set(s.x, 0, s.z);
      this.player.money = s.money;
      this.player.health = s.health;
      this.weather.timeOfDay = s.hour;
      if (s.vehicleId) {
        const v = this.vehicles.find(v => v.id === s.vehicleId);
        if (v) this.player.enterVehicle(v);
      }
      this.beginPlay();
    } catch (e) { this.beginPlay(); }
  }

  resetPlayerState() {
    const p = this.player;
    if (p.vehicle) p.exitVehicle();
    p.pos.set(ORIGIN + 44, 0, ORIGIN + 52);
    p.heal();
    p.money = 500;
    this.police.heat = 0; this.police.setWanted(0);
  }

  beginPlay() {
    this.state = 'playing';
    this.ui.showHud();
    this.audio.init(); this.audio.resume();
    this.input.requestLock(this.renderer.domElement);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.showPause();
    this.input.exitLock();
  }

  resume() {
    if (this.state !== 'paused') return;
    // fermer les panneaux ouverts
    this.ui.showPanel(null);
    this.state = 'playing';
    this.ui.showHud();
    this.input.endFrame();
    this.input.requestLock(this.renderer.domElement);
  }

  toMainMenu() {
    this.saveGame();
    this.state = 'menu';
    this.ui.showMenu();
    this.input.exitLock();
  }

  saveGame() {
    const p = this.player;
    const s = {
      x: p.pos.x, z: p.pos.z, money: p.money, health: p.health,
      hour: this.weather.timeOfDay,
      vehicleId: p.vehicle ? p.vehicle.id : null,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  }

  applyQuality() {
    this.ui.applySettings(this.settings);
    const q = this.uiQuality();
    this.traffic.count = q.traffic;
    this.npcs.count = q.npcs;
  }

  applySettings(s) { if (this.ui) this.ui.applySettings(s); }

  // ---------- boucle principale ----------
  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.state === 'playing') this.updateGame(dt);
    else if (this.state === 'menu' || this.state === 'loading') {
      this.time += dt;
      this.camRig && this.camRig.menuShot(this.time);
      this.weather && this.weather.update(dt * 3, new THREE.Vector3(0, 0, 0), null);
    }
    this.renderer.render(this.scene, this.camera3d);
    this.trackFps(dt);
  }

  updateGame(dt) {
    this.time += dt;
    const input = this.input, p = this.player;
    const camYaw = this.camRig.yaw;

    // véhicule du joueur : commandes
    let playerVehicle = null;
    if (p.vehicle) {
      const v = p.vehicle;
      // frein : touche reculer quand on avance, avancer quand on recule
      let b = 0, th = 0;
      if (input.isDown('forward')) { if (v.speed < -0.5) b = 1; else th = 1; }
      if (input.isDown('back')) { if (v.speed > 0.5) b = 1; else th = -1; }
      const steer = -input.axis('left', 'right');
      v.update(dt, th, b, steer, this.col, this.vehicles);
      if (v._lastImpact > 6) {
        this.audio.crash(v._lastImpact);
        this.camRig.addShake(Math.min(0.8, v._lastImpact * 0.03));
        if (v._lastImpact > 18) p.damage(v._lastImpact * 0.3);
        this.police.reportHitAndRun(v, v._lastImpact);
      }
      input.isDown('horn') ? this.audio.horn(true) : this.audio.horn(false);
      if (input.isDown('horn')) this.npcs.scare(v.pos.x, v.pos.z, 10, 0.6);
      if (v.isPolice && this.police.wanted === 0) this.police.setWanted(1);
      this.audio.engineUpdate('player-' + v.id, v.engineOn, Math.abs(v.speed) / v.spec.maxSpeed, Math.max(0, th));
      v.setHeadlights(this.weather.isNight());
      playerVehicle = v;
      if (Math.abs(v.speed) > 30 && this.camRig.shake < 0.05) this.camRig.addShake(0.04);
    } else {
      this.audio.horn(false);
      this.audio.engineUpdate('player-none', false, 0, 0);
    }

    // joueur piéton
    const wasHealth = p.health;
    p.update(dt, input, camYaw, this.world, this.weather, this.vehicles, (n) => p.damage(n));
    if (p.health <= 0 && wasHealth > 0) this.police.wasted(p, this.ui);

    // caméra
    this.camRig.update(dt, input, p.vehicle ? p.vehicle.pos : p.pos, !!p.vehicle,
      p.vehicle ? p.vehicle.heading : p.heading, p);

    // systèmes
    this.weather.update(dt, p.pos, this.audio);
    this.world.updateTrafficLights(this.time);
    this.traffic.setFocus(p.pos);
    this.traffic.update(dt, p, this.vehicles, this.police);
    this.npcs.update(dt, p, this.vehicles, this.police, this.ui);
    this.police.update(dt, p, this.vehicles, this.ui, this.camRig);
    this.pickups.update(dt, p, this.ui);
    // sync des nouvelles unités de police + culling de distance des véhicules
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.removed) { this.vehicles.splice(i, 1); continue; }
      if (v.driver === 'police' && !this.police.units.includes(v)) this.police.units.push(v);
      const d = Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z);
      v.group.visible = d < 320;
      if (v !== playerVehicle && v.driver !== 'ai' && v.driver !== 'police') {
        v.updateSiren(this.time);
      }
    }

    // HUD
    this.ui.updateHud(p, this.police, this.weather, playerVehicle);
    // invite contextuelle
    if (!p.vehicle) {
      const v = p.nearestVehicle(this.vehicles, 3.6);
      const npc = this.npcs.nearestInteractive(p.pos, 2.5);
      if (v) this.ui.setPrompt(`[${this.input.map.interact[0].replace('Key', '')}] Entrer dans ${v.spec.name}`);
      else if (npc) this.ui.setPrompt(`[${this.input.map.interact[0].replace('Key', '')}] Parler`);
      else this.ui.setPrompt(null);
    } else this.ui.setPrompt(null);

    this.input.endFrame();
  }

  trackFps(dt) {
    if (this.state !== 'playing') return;
    this.fpsSamples.push(1 / Math.max(dt, 0.001));
    if (this.fpsSamples.length > 120) {
      this.fpsSamples.shift();
      if (this.fpsSamples.length === 120 && !this._qualityChecked) {
        this._qualityChecked = true;
        const avg = this.fpsSamples.reduce((a, b) => a + b) / 120;
        const order = ['ultra', 'high', 'medium', 'low'];
        const idx = order.indexOf(this.settings.quality);
        if (avg < 26 && idx < order.length - 1) {
          this.settings.quality = order[idx + 1];
          this.applyQuality();
          this.saveSettings();
          this.ui.toast('Qualité ajustée automatiquement : ' + this.settings.quality);
        }
      }
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const game = new Game();
  window.game = game;
  game.init().catch(err => {
    console.error(err);
    const el = document.getElementById('loading-text');
    if (el) el.textContent = 'Erreur : ' + err.message;
  });
});
