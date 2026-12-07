// Interface : HUD, minimap, wanted stars, menus, paramètres graphiques et commandes
import { GRID, CELL, ORIGIN, CITY_MAX } from './world.js';

const QUALITIES = {
  low: { pixelRatio: 0.75, shadow: 512, far: 700, fogMul: 1.5, traffic: 8, npcs: 20 },
  medium: { pixelRatio: 1, shadow: 1024, far: 1200, fogMul: 1.15, traffic: 14, npcs: 32 },
  high: { pixelRatio: 1.25, shadow: 2048, far: 1800, fogMul: 1, traffic: 20, npcs: 44 },
  ultra: { pixelRatio: 1.6, shadow: 4096, far: 2600, fogMul: 0.85, traffic: 26, npcs: 56 },
};

export class UI {
  constructor(game) {
    this.game = game;
    this.$ = (id) => document.getElementById(id);
    this.hud = this.$('hud');
    this.toastTimer = 0;
    this.promptTimer = 0;
    this._buildMinimap();
    this._bindMenus();
    this.applySettings(game.settings);
  }

  quality(name) { return QUALITIES[name] || QUALITIES.high; }

  _buildMinimap() {
    this.mapCanvas = this.$('minimap-canvas');
    this.staticMap = document.createElement('canvas');
    this.staticMap.width = this.staticMap.height = 512;
    const ctx = this.staticMap.getContext('2d');
    this.game.world.drawMinimap(ctx, 512);
    this.scale = 512 / (GRID * CELL + 700);
  }

  worldToMap(x, z) {
    const off = 256;
    return [off + x * this.scale, off + z * this.scale];
  }

  drawMinimap(player, police, heading) {
    const ctx = this.mapCanvas.getContext('2d');
    const W = this.mapCanvas.width;
    const [px, pz] = this.worldToMap(player.pos.x, player.pos.z);
    ctx.save();
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.translate(W / 2, W / 2);
    ctx.rotate(-heading);
    ctx.translate(-px, -pz);
    ctx.drawImage(this.staticMap, 0, 0);
    // blips police
    for (const u of police.units) {
      const [ux, uz] = this.worldToMap(u.pos.x, u.pos.z);
      ctx.fillStyle = u.sirenOn ? '#3b82f6' : '#1e3a8a';
      ctx.beginPath(); ctx.arc(ux, uz, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // flèche joueur (toujours vers le haut)
    ctx.save();
    ctx.translate(W / 2, W / 2);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  setPrompt(txt) {
    const el = this.$('prompt');
    if (txt) { el.textContent = txt; el.style.display = 'block'; }
    else el.style.display = 'none';
  }

  toast(txt) {
    const el = this.$('toast');
    el.textContent = txt;
    el.classList.remove('hidden');
    el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => { el.classList.remove('show'); el.classList.add('hidden'); }, 2600);
  }

  flash(kind) {
    const el = this.$('fullscreen-flash');
    el.className = kind === 'busted' ? 'busted' : 'wasted';
    el.textContent = kind === 'busted' ? 'ARRÊTÉ' : 'HOSPITALISÉ';
    setTimeout(() => { el.className = ''; el.textContent = ''; }, 2400);
  }

  updateHud(player, police, weather, vehicle) {
    this.$('hud-money').textContent = '$' + player.money.toLocaleString('en-US');
    this.$('hud-time').textContent = weather.getHourString();
    const hp = this.$('hud-health-bar');
    hp.style.width = player.health + '%';
    hp.style.background = player.health > 40 ? 'linear-gradient(90deg,#22c55e,#4ade80)' : 'linear-gradient(90deg,#dc2626,#f87171)';
    // étoiles
    const starsEl = this.$('hud-stars');
    let s = '';
    for (let i = 0; i < 5; i++) s += `<span class="star ${i < police.wanted ? 'on' : ''}">★</span>`;
    starsEl.innerHTML = s;
    // vitesse
    const spd = vehicle ? Math.abs(vehicle.speed) * 3.6 : 0;
    this.$('hud-speed').textContent = Math.round(spd);
    this.$('hud-speed-box').style.display = vehicle ? 'flex' : 'none';
    this.$('hud-vehicle').textContent = vehicle ? vehicle.spec.name : '';
    this.drawMinimap(player, police, player.vehicle ? player.vehicle.heading : player.heading);
  }

  // ------- menus -------
  _bindMenus() {
    const g = this.game;
    this.$('btn-new').addEventListener('click', () => g.startNewGame());
    this.$('btn-continue').addEventListener('click', () => g.continueGame());
    this.$('btn-settings-menu').addEventListener('click', () => this.showPanel('panel-settings'));
    this.$('btn-credits').addEventListener('click', () => this.showPanel('panel-credits'));
    document.querySelectorAll('[data-back]').forEach(b =>
      b.addEventListener('click', () => this.showPanel(null)));
    this.$('btn-resume').addEventListener('click', () => g.resume());
    this.$('btn-pause-settings').addEventListener('click', () => {
      this.$('pause-menu').classList.add('hidden');
      this.showPanel('panel-settings', true);
    });
    this.$('btn-quit').addEventListener('click', () => g.toMainMenu());
    this.$('btn-save').addEventListener('click', () => { g.saveGame(); this.toast('Partie sauvegardée'); });
    this._bindSettings();
  }

  showPanel(id, inPause = false) {
    ['panel-settings', 'panel-credits'].forEach(p => this.$(p).classList.add('hidden'));
    if (id) {
      this.$(id).classList.remove('hidden');
      this.$(id).dataset.inPause = inPause ? '1' : '';
    }
  }

  _bindSettings() {
    const g = this.game;
    const q = this.$('set-quality');
    q.innerHTML = Object.keys(QUALITIES).map(k => `<option value="${k}">${k}</option>`).join('');
    q.value = g.settings.quality;
    q.addEventListener('change', () => { g.settings.quality = q.value; g.applyQuality(); g.saveSettings(); });
    const bindRange = (id, key, fmt) => {
      const el = this.$(id);
      el.value = g.settings[key];
      const lbl = this.$(id + '-val');
      const upd = () => { lbl.textContent = fmt(el.value); };
      upd();
      el.addEventListener('input', () => { g.settings[key] = parseFloat(el.value); upd(); g.applySettings(g.settings); g.saveSettings(); });
    };
    bindRange('set-master', 'master', v => Math.round(v * 100) + '%');
    bindRange('set-sfx', 'sfx', v => Math.round(v * 100) + '%');
    bindRange('set-music', 'music', v => Math.round(v * 100) + '%');
    bindRange('set-sens', 'sensitivity', v => (+v).toFixed(2));
    bindRange('set-fov', 'fov', v => Math.round(v) + '°');
    // remapping touches
    const actions = [
      ['forward', 'Avancer'], ['back', 'Reculer'], ['left', 'Gauche'], ['right', 'Droite'],
      ['run', 'Courir / Sprint'], ['jump', 'Sauter'], ['interact', 'Interagir / Entrer'],
      ['exit', 'Sortir du véhicule'], ['camera', 'Caméra'], ['horn', 'Klaxon'], ['pause', 'Pause'],
    ];
    const list = this.$('keybind-list');
    list.innerHTML = '';
    for (const [act, label] of actions) {
      const row = document.createElement('div');
      row.className = 'keybind-row';
      const name = document.createElement('span'); name.textContent = label;
      const btn = document.createElement('button');
      btn.className = 'keybind-btn';
      btn.textContent = g.input.map[act][0].replace('Key', '').replace('Arrow', '');
      btn.addEventListener('click', () => {
        btn.textContent = '...';
        btn.classList.add('listening');
        g.input.rebindTarget = act;
      });
      document.addEventListener('rebound', (e) => {
        if (e.detail.action === act) btn.textContent = e.detail.code.replace('Key', '').replace('Arrow', '');
        btn.classList.remove('listening');
      });
      row.appendChild(name); row.appendChild(btn);
      list.appendChild(row);
    }
  }

  applySettings(s) {
    const q = this.quality(s.quality);
    const r = this.game.renderer;
    r.setPixelRatio(s.quality === 'low' ? 0.75 : Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    r.shadowMap.enabled = s.quality !== 'low';
    if (this.game.weather) {
      this.game.weather.sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (this.game.weather.sun.shadow.map) {
        this.game.weather.sun.shadow.map.dispose();
        this.game.weather.sun.shadow.map = null;
      }
    }
    if (this.game.camera3d) {
      this.game.camera3d.far = q.far;
      this.game.camera3d.fov = s.fov;
      this.game.camera3d.updateProjectionMatrix();
    }
    if (this.game.camRig) this.game.camRig.sensitivity = s.sensitivity;
    if (this.game.audio) this.game.audio.setVolumes(s);
  }

  showMenu() {
    this.$('main-menu').classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.$('pause-menu').classList.add('hidden');
    this.showPanel(null);
    const cont = localStorage.getItem('gta_vi_save');
    this.$('btn-continue').disabled = !cont;
  }

  showHud() {
    this.$('main-menu').classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.$('pause-menu').classList.add('hidden');
    this.showPanel(null);
  }

  showPause() {
    this.$('pause-menu').classList.remove('hidden');
    this.showPanel(null);
  }
}
