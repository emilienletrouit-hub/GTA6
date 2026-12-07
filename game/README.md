# VICE HORIZON — Open World jouable dans le navigateur

Jeu 3D open world inspiré de GTA VI / Vice City, écrit en JavaScript + Three.js (WebGL).
Ville procédurale, circulation IA, piétons, police 5 étoiles, cycle jour/nuit, météo dynamique,
audio spatialisé synthétisé — sans aucun asset externe (tout est généré au lancement).

## Lancer le jeu (3 méthodes)

**1. Zéro installation (recommandé)** — double-cliquez sur **`LANCE-MOI.html`**
(à la racine du dépôt) : le jeu s'ouvre dans le navigateur, rien à installer.

**2. Lanceur Windows** — double-cliquez sur **`LANCE-MOI.bat`** (racine) :
it démarre un serveur local sans dépendance (PowerShell pur) et ouvre le jeu.

**3. Manuel** :

```bash
cd game
python -m http.server 8000
```

Puis ouvrir http://localhost:8000 dans Chrome/Edge/Firefox (PC, GPU recommandé).
Une connexion internet est requise au chargement (Three.js via CDN).

## Commandes (reconfigurables dans Paramètres)

| Touche | Action |
|---|---|
| ZQSD / WASD / Flèches | Déplacement / conduite |
| SHIFT | Sprint |
| ESPACE | Saut |
| E | Interagir / entrer dans un véhicule / parler |
| F | Sortir du véhicule |
| C | Changer de caméra (3e pers. / capot / cinématique) |
| H | Klaxon |
| ÉCHAP | Pause |
| Souris | Caméra · Molette : zoom |

## Contenu

- **Ville** : centre-ville de gratte-ciel, quartiers commerçants/résidentiels/pauvres, villas en bord de plage,
  plage + océan animé, port maritime (conteneurs, grues), aéroport (pistes, hangars, tour), campagne,
  parkings, stations-service, commerces, lampadaires, palmiers, feux de circulation fonctionnels.
- **Personnage** : 3e personne, marche/course/sprint/saut, animations procédurales, entrée/sortie de véhicules.
- **Véhicules** : sportives, supercars, berlines, SUV, motos, police — accélération, freinage, dérapage,
  collisions, roues animées, phares de nuit, klaxon, caméra capot.
- **IA** : circulation sur le graphe routier (voie de droite, feux, évitements, klaxons),
  piétons qui discutent, réagissent, fuient, se font renverser.
- **Police** : 5 niveaux de recherche, patrouilles, poursuites en voiture, arrestation, Amende/hôpital.
- **Graphismes** : ciel physique, ombres temps réel, environnement PMREM réfléchissant, brouillard,
  cycle jour/nuit complet, pluie + routes mouillées, orages avec éclairs.
- **Audio** : moteurs, sirènes spatialisées, pluie, vent, pas, klaxons, ambiances, musique synthwave.
- **Optimisation** : instancing, culling par distance, chargement des IA autour du joueur,
  LOD de simulation, qualité auto-ajustée selon les FPS, 4 préréglages graphiques.

## Architecture

```
LANCE-MOI.html          version 1 fichier, double-clic direct (zéro install)
LANCE-MOI.bat           lanceur Windows (serveur local + navigateur)
game/
  index.html        structure + importmap + HUD/menus
  style.css         interface (esthétique AAA)
  src/
    main.js         bootstrap, boucle de jeu, états, sauvegarde
    world.js        génération de la ville + graphe routier + feux
    physics.js      collisions AABB spatialisées
    player.js       personnage + collectibles
    vehicles.js     physique de conduite + modèles procéduraux
    camera.js       caméras (3e pers., capot, cinématique, menu)
    traffic.js      circulation IA
    npc.js          piétons
    police.js       système de recherche
    weather.js      ciel, jour/nuit, météo
    audio.js        synthèse Web Audio
    ui.js           HUD, minimap, menus, paramètres
    input.js        clavier/souris + remapping
    constants.js    constantes partagées
  server.ps1        serveur local sans dépendance (utilisé par LANCE-MOI.bat)
  assets/           (réservé : modèles/textures/sons — tout est procédural)
tools/
  build_standalone.mjs   régénère LANCE-MOI.html depuis game/
```

## Sauvegarde

`Continuer` / `Sauvegarder` (menu pause) — position, argent, heure, véhicule (localStorage).
