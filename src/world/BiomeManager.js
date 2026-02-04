import * as THREE from 'three';
import { CONFIG } from '../game/Config';
import { gameState } from '../game/GameState';
import { modelLoader } from '../systems/ModelLoader';
import { Totem, WeaponPickup, PowerUp, TotemPortal, BossPlatform } from '../entities/Interactables';
import { spawnEnemy, ENEMY_TYPES_BY_BIOME } from '../entities/Enemy';

export class BiomeManager {
    constructor(scene) {
        this.scene = scene;
        this.mesh = null;
        this.currentBiome = null;
        this.maps = {
            Western: '/3dModels/locationMaps/chicken_gun_western_reupload.glb',
            Farm: '/3dModels/locationMaps/abandoned_farm__psx_environment.glb',
            BigHouse: '/3dModels/locationMaps/chicken_gun_bighousefull_pre_4.6.0.glb',
            PS1_Style: '/3dModels/locationMaps/location_ps1_style.glb',
            Lima: '/3dModels/locationMaps/popular_streets_of_lima__ps1_environment.glb'
        };
        this.raycaster = new THREE.Raycaster();
        this.raycaster.far = 1000;
        this._rayDown = new THREE.Vector3(0, -1, 0);
    }

    async generate(levelIdx, player, devOptions = {}) {
        const biomeType = devOptions.biome !== undefined ?
            CONFIG.biomes[devOptions.biome] :
            CONFIG.biomes[levelIdx % CONFIG.biomes.length];

        this.currentBiome = biomeType;

        if (this.mesh) {
            this.scene.remove(this.mesh);
            this.mesh = null;
        }

        console.log(`BiomeManager: Loading environment ${biomeType}...`);
        try {
            const gltf = await modelLoader.load(this.maps[biomeType]);
            this.mesh = gltf.scene;
            this.mesh.scale.setScalar(1.0);
            this.scene.add(this.mesh);

            this.mesh.traverse(c => {
                if (c.isMesh) {
                    c.receiveShadow = true;
                    c.castShadow = true;
                    c.userData.isTerrain = true;
                    if (c.material) {
                        c.material.side = THREE.DoubleSide;
                    }
                }
            });

            this.setupAtmosphere(biomeType);

            // Wait a tick for scene to update before spawning items on ground
            setTimeout(() => {
                this.spawnTotems(player);
                this.spawnPickups(player);
                // Adjust player initial spawn to be on ground
                const pPos = this.getRandomGroundPos();
                if (pPos) player.position.copy(pPos).y += 2;
            }, 100);

            return { mesh: this.mesh, name: biomeType };
        } catch (e) {
            console.error(`BiomeManager: Generation error`, e);
            return { mesh: new THREE.Group(), name: "ERROR" };
        }
    }

    setupAtmosphere(biome) {
        this.scene.fog = null;
        let col = 0x88ccff;
        if (biome === 'Western') col = 0xffeebb;
        if (biome === 'Farm') col = 0x221105;
        if (biome === 'BigHouse') col = 0x050510;
        if (biome === 'Lima') col = 0xaabbcc;
        this.scene.background = new THREE.Color(col);
    }

    spawnTotems(player) {
        for (let i = 0; i < 3; i++) {
            const totem = new Totem({
                onActivate: () => {
                    if (gameState.totemsActivated >= 3) this.spawnTotemPortal(player);
                }
            });
            const pos = this.getRandomGroundPos();
            totem.mesh.position.copy(pos);
            gameState.interactables.push(totem);
            this.scene.add(totem.mesh);
        }
    }

    spawnPickups(player) {
        const nextW = (gameState.biomeLevel + 1) % 4;
        const pickup = new WeaponPickup(nextW, player);
        const pPos = this.getRandomGroundPos();
        pickup.mesh.position.copy(pPos);
        pickup.baseY = pPos.y;
        gameState.interactables.push(pickup);
        this.scene.add(pickup.mesh);

        for (let i = 0; i < 2; i++) {
            const health = new PowerUp(player);
            const hPos = this.getRandomGroundPos();
            health.mesh.position.copy(hPos);
            health.baseY = hPos.y;
            gameState.interactables.push(health);
            this.scene.add(health.mesh);
        }
    }

    async spawnRoundEnemies(player, devOptions = {}) {
        const count = 8 + gameState.round * 2;
        gameState.enemiesRemaining = count;
        gameState.enemiesTotal = count;
        const types = ENEMY_TYPES_BY_BIOME[this.currentBiome] || ENEMY_TYPES_BY_BIOME.Western;

        for (let i = 0; i < count; i++) {
            const type = types[Math.floor(Math.random() * types.length)];
            const pos = this.getRandomGroundPos();
            const enemy = await spawnEnemy(type, pos, player, this.scene);
            if (enemy) {
                enemy.setCamera(player.camera);
                gameState.enemies.push(enemy);
            }
        }
    }

    spawnTotemPortal(player) {
        const portal = new TotemPortal(() => {
            document.dispatchEvent(new CustomEvent('portal-enter'));
        });
        portal.setPlayer(player);
        const pPos = player.position.clone().add(new THREE.Vector3(5, 0, 5));
        const gHeight = this.getGroundHeight(pPos.x, pPos.z);
        if (gHeight !== null) pPos.y = gHeight;
        portal.mesh.position.copy(pPos);
        gameState.interactables.push(portal);
        this.scene.add(portal.mesh);
        document.dispatchEvent(new CustomEvent('portal-opened', { detail: { type: 'totem' } }));
    }

    spawnBossPlatform(player) {
        const platform = new BossPlatform(() => {
            document.dispatchEvent(new CustomEvent('boss-portal-enter'));
        });
        platform.setPlayer(player);
        const bPos = this.getRandomGroundPos();
        platform.mesh.position.copy(bPos);
        gameState.interactables.push(platform);
        this.scene.add(platform.mesh);
    }

    getRandomGroundPos() {
        if (!this.mesh) return new THREE.Vector3(0, 0, 0);

        // Try to find a valid coordinate on the actual map geometry
        for (let i = 0; i < 30; i++) {
            const x = (Math.random() - 0.5) * 250;
            const z = (Math.random() - 0.5) * 250;
            const h = this.getGroundHeight(x, z);
            // Ignore results that are too outlier (likely clipping or skyboxes)
            if (h !== null && h > -30 && h < 200) {
                return new THREE.Vector3(x, h, z);
            }
        }
        return new THREE.Vector3(0, 0, 0);
    }

    getGroundHeight(x, z) {
        if (!this.mesh) return null;
        // Raycast from high up down through everything
        this.raycaster.set(new THREE.Vector3(x, 1000, z), this._rayDown);
        const intersects = this.raycaster.intersectObject(this.mesh, true);

        if (intersects.length > 0) {
            // Find the highest intersection point that isn't a ceiling/tiny detail
            return intersects[0].point.y;
        }
        return null;
    }
}
