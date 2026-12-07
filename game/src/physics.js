// Gestion des collisions : grille spatiale d'AABB 2D + résolution cercle/AABB
export class CollisionWorld {
  constructor() {
    this.colliders = [];          // {minX,maxX,minZ,maxZ,h}
    this.cell = 40;
    this.grid = new Map();
  }

  add(minX, minZ, maxX, maxZ, h = 20) {
    const c = { minX, minZ, maxX, maxZ, h };
    this.colliders.push(c);
    const cs = this.cell;
    for (let gx = Math.floor(minX / cs); gx <= Math.floor(maxX / cs); gx++) {
      for (let gz = Math.floor(minZ / cs); gz <= Math.floor(maxZ / cs); gz++) {
        const k = gx + ':' + gz;
        let a = this.grid.get(k);
        if (!a) { a = []; this.grid.set(k, a); }
        a.push(c);
      }
    }
    return c;
  }

  _near(x, z, r) {
    const cs = this.cell, out = [];
    for (let gx = Math.floor((x - r) / cs); gx <= Math.floor((x + r) / cs); gx++) {
      for (let gz = Math.floor((z - r) / cs); gz <= Math.floor((z + r) / cs); gz++) {
        const a = this.grid.get(gx + ':' + gz);
        if (a) for (const c of a) if (!out.includes(c)) out.push(c);
      }
    }
    return out;
  }

  // Renvoie le vecteur de poussée pour un cercle (x,z,r), ou null
  resolveCircle(x, z, r, maxY = 3) {
    let px = 0, pz = 0, hit = false;
    for (const c of this._near(x, z, r)) {
      if (c.h < maxY - 1.5) continue; // on passe au-dessus des objets bas
      const cx = Math.max(c.minX, Math.min(x, c.maxX));
      const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
      let dx = x - cx, dz = z - cz;
      let d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        hit = true;
        if (d2 < 1e-6) {
          // centre à l'intérieur : pousser vers la face la plus proche
          const l = x - c.minX, rr = c.maxX - x, t = z - c.minZ, b = c.maxZ - z;
          const m = Math.min(l, rr, t, b);
          if (m === l) px -= l + r; else if (m === rr) px += rr + r;
          else if (m === t) pz -= t + r; else pz += b + r;
        } else {
          const d = Math.sqrt(d2), push = (r - d) / d;
          px += dx * push; pz += dz * push;
        }
      }
    }
    return hit ? { x: px, z: pz } : null;
  }

  pointInside(x, z, y = 1) {
    for (const c of this._near(x, z, 0.1)) {
      if (c.h < y) continue;
      if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) return c;
    }
    return null;
  }

  // distance de visibilité le long d'un segment (pour la caméra)
  segmentBlocked(x1, z1, x2, z2, y) {
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.pointInside(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, y)) return t;
    }
    return 0;
  }
}
