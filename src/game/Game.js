import * as THREE from 'three';
import { InputManager } from '../systems/Input';
import { BiomeManager } from '../world/BiomeManager';
import { Player } from '../entities/Player';
import { gameState } from './GameState';
import { CONFIG } from './Config';

export class Game {
    constructor() {
        this.container = document.getElementById('game-container');
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 2000);
        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            powerPreference: "high-performance"
        });
        this.clock = new THREE.Clock();

        this.initRenderer();
        this.initLights();

        this.inputManager = new InputManager();
        this.player = new Player(this.scene, this.camera, this.inputManager);
        this.biomeManager = new BiomeManager(this.scene);

        this.ui = {
            health: document.getElementById('health-display'),
            weaponName: document.getElementById('weapon-name'),
            ammoCount: document.getElementById('ammo-count'),
            reloadBar: document.getElementById('reload-bar'),
            reloadFill: document.getElementById('reload-bar-fill'),
            biomeName: document.getElementById('biome-name'),
            totemCounter: document.getElementById('totem-counter'),
            roundDisplay: document.getElementById('round-display'),
            enemyCounter: document.getElementById('enemy-counter'),
            comboDisplay: document.getElementById('combo-display'),
            overlay: document.getElementById('overlay-msg'),
            overlayTitle: document.getElementById('overlay-title'),
            overlaySub: document.getElementById('overlay-sub'),
            barsContainer: document.getElementById('floating-bars')
        };

        this.setupUIListeners();
        this.setupGameListeners();

        this.roundInProgress = false;
        this.roundEndTimer = 0;
        this.lastHUDState = { hp: -1, weapon: -1, ammo: "", enemies: "", combo: -1 };
        this.devOptions = {};

        this.renderer.setAnimationLoop(() => this.update());
    }

    initRenderer() {
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        // DISABLED ALL POST PROCESSING / FILTERS
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.container.appendChild(this.renderer.domElement);

        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });
    }

    initLights() {
        const hemiLight = new THREE.HemisphereLight(0x88aaff, 0x445522, 1.2);
        this.scene.add(hemiLight);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
        this.scene.add(ambientLight);

        this.sunLight = new THREE.DirectionalLight(0xffeedd, 1.5);
        this.sunLight.position.set(200, 500, 200);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(1024, 1024);

        const d = 300;
        this.sunLight.shadow.camera.left = -d;
        this.sunLight.shadow.camera.right = d;
        this.sunLight.shadow.camera.top = d;
        this.sunLight.shadow.camera.bottom = -d;
        this.scene.add(this.sunLight);
    }

    setupUIListeners() {
        const btn = document.getElementById('start-btn');
        btn.addEventListener('click', async () => {
            if (btn.disabled) return;

            // Capture Developer Options
            this.devOptions = {
                biome: parseInt(document.getElementById('dev-biome').value),
                flymode: document.getElementById('dev-flymode').checked
            };

            gameState.flyMode = this.devOptions.flymode;

            btn.innerText = "INITIALIZING...";
            btn.disabled = true;

            await this.loadBiome(this.devOptions.biome);

            document.getElementById('start-screen').style.display = 'none';
            this.inputManager.setupPointerLock();
            this.inputManager.enabled = true;
            document.body.requestPointerLock();
        });
    }

    setupGameListeners() {
        document.addEventListener('damage-dealt', (e) => {
            this.createFloatingText(e.detail.amount, e.detail.position);
        });

        document.addEventListener('portal-enter', () => {
            gameState.biomeLevel++;
            this.loadBiome(gameState.biomeLevel);
        });

        document.addEventListener('boss-portal-enter', () => {
            gameState.biomeLevel++;
            gameState.difficultyScale += 0.5;
            this.loadBiome(gameState.biomeLevel);
        });

        document.addEventListener('boss-defeated', () => {
            this.showOverlayMsg("BOSS DEFEATED!", "Secure the exit platform.");
            this.biomeManager.spawnBossPlatform(this.player);
        });

        document.addEventListener('reload-start', () => {
            if (this.ui.reloadBar) this.ui.reloadBar.style.display = 'block';
        });

        document.addEventListener('reload-end', () => {
            if (this.ui.reloadBar) {
                this.ui.reloadBar.style.display = 'none';
                this.ui.reloadFill.style.width = '0%';
            }
        });
    }

    async loadBiome(idx) {
        this.roundInProgress = false;

        // Cleanup entities
        [...gameState.enemies, ...gameState.interactables].forEach(e => {
            if (e.mesh && e.mesh.parent) e.mesh.parent.remove(e.mesh);
            if (e.hpBar && e.hpBar.parentNode) e.hpBar.remove();
        });
        gameState.enemies = [];
        gameState.interactables = [];

        gameState.totemsActivated = 0;
        gameState.bossActive = false;
        gameState.bossDefeated = false;

        // Teleport player high to drop safely
        this.player.position.set(0, 100, 0);
        this.player.velocity.set(0, 0, 0);

        const biomeInfo = await this.biomeManager.generate(idx, this.player, this.devOptions);

        if (this.ui.biomeName) this.ui.biomeName.innerText = biomeInfo.name.toUpperCase();
        if (this.ui.totemCounter) this.ui.totemCounter.innerText = "TOTEMS: 0/3";

        this.showOverlayMsg(`WORLD: ${biomeInfo.name}`, `Mission Active.`);
        this.startRound();
    }

    startRound() {
        this.roundInProgress = true;
        this.biomeManager.spawnRoundEnemies(this.player, this.devOptions);
        this.updateHUD(true);
    }

    endRound() {
        this.roundInProgress = false;
        gameState.round++;
        this.showOverlayMsg("ROUND CLEAR!", `Next wave incoming.`);
        this.roundEndTimer = 4;
    }

    update() {
        const dt = Math.min(this.clock.getDelta(), 0.1);

        if (this.roundEndTimer > 0) {
            this.roundEndTimer -= dt;
            if (this.roundEndTimer <= 0) this.startRound();
        }

        if (this.roundInProgress && gameState.enemiesRemaining <= 0 && gameState.enemies.length === 0) {
            this.endRound();
        }

        const terrain = this.biomeManager.mesh;
        if (terrain && this.player.isLoaded) {
            this.player.update(dt, terrain);
            const ray = this.biomeManager.raycaster;
            for (let e of gameState.enemies) {
                e.update(dt, ray, terrain);
            }
        }

        for (let it of gameState.interactables) it.update(dt);

        this.cleanupEntities();
        this.updateHUD();
        this.renderer.render(this.scene, this.camera);
    }

    cleanupEntities() {
        gameState.interactables = gameState.interactables.filter(it => it.active);
        gameState.enemies = gameState.enemies.filter(e => e.active);
    }

    updateHUD(force = false) {
        if (!this.ui.health) return;

        const hp = Math.round(gameState.hp);
        if (force || hp !== this.lastHUDState.hp) {
            this.ui.health.innerText = `HP: ${hp}`;
            this.lastHUDState.hp = hp;
        }

        const wIdx = gameState.activeWeapon;
        if (force || wIdx !== this.lastHUDState.weapon) {
            const names = ['PISTOL', 'SHOTGUN', 'PLASMA', 'RIFLE'];
            this.ui.weaponName.innerText = names[wIdx] || 'UNKNOWN';
            this.lastHUDState.weapon = wIdx;
        }

        const mag = gameState.magazines[wIdx];
        const res = gameState.reserves[wIdx];
        const ammoText = wIdx === 0 ? `${mag[0]}/${mag[1]}` : `${mag[0]}/${mag[1]} | ${res}`;
        if (force || ammoText !== this.lastHUDState.ammo) {
            this.ui.ammoCount.innerText = ammoText;
            this.lastHUDState.ammo = ammoText;
        }

        if (gameState.isReloading) {
            this.ui.reloadFill.style.width = (gameState.reloadProgress * 100) + '%';
        }

        const enemiesKey = `${gameState.round}-${gameState.enemiesRemaining}`;
        if (force || enemiesKey !== this.lastHUDState.enemies) {
            this.ui.roundDisplay.innerText = `ROUND ${gameState.round}`;
            this.ui.enemyCounter.innerText = `ENEMIES: ${gameState.enemiesRemaining}/${gameState.enemiesTotal}`;
            this.ui.totemCounter.innerText = `TOTEMS: ${gameState.totemsActivated}/3`;
            this.lastHUDState.enemies = enemiesKey;
        }

        if (force || gameState.combo !== this.lastHUDState.combo) {
            this.ui.comboDisplay.style.display = gameState.combo > 1 ? 'block' : 'none';
            this.ui.comboDisplay.innerText = `COMBO x${gameState.combo}`;
            this.lastHUDState.combo = gameState.combo;
        }
    }

    showOverlayMsg(title, sub) {
        if (!this.ui.overlayTitle) return;
        this.ui.overlayTitle.innerText = title;
        this.ui.overlaySub.innerText = sub;
        this.ui.overlay.classList.add('visible');
        if (this._overlayTimer) clearTimeout(this._overlayTimer);
        this._overlayTimer = setTimeout(() => this.ui.overlay.classList.remove('visible'), 4000);
    }

    createFloatingText(amount, pos) {
        const el = document.createElement('div');
        el.className = 'damage-text';
        el.innerText = Math.round(amount);
        document.body.appendChild(el);
        const p = pos.clone().project(this.camera);
        el.style.left = (p.x * 0.5 + 0.5) * window.innerWidth + 'px';
        el.style.top = (-p.y * 0.5 + 0.5) * window.innerHeight + 'px';
        el.addEventListener('animationend', () => el.remove());
    }
}
