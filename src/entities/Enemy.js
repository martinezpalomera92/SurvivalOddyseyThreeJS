import * as THREE from 'three';
import { gameState } from '../game/GameState';
import { audio } from '../systems/Audio';
import { modelLoader } from '../systems/ModelLoader';

const _tempVec3 = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDown = new THREE.Vector3(0, -1, 0);

export class Entity {
    constructor() {
        this.mesh = new THREE.Object3D();
        this.active = true;
    }
    update(dt) { }
    dispose(scene) {
        if (scene) scene.remove(this.mesh);
        this.active = false;
    }
}

export class Enemy extends Entity {
    constructor(pos, playerRef, sceneRef, modelData, config = {}) {
        super();
        this.playerRef = playerRef;
        this.sceneRef = sceneRef;
        this.modelData = modelData;

        this.size = config.size || 'medium';
        // Refined scaling to avoid "extremely giant" models
        let sizeScale = 1.0;
        if (this.size === 'small') sizeScale = 0.5;
        else if (this.size === 'medium') sizeScale = 0.8;
        else if (this.size === 'big') sizeScale = 1.5;
        else if (this.size === 'colosal') sizeScale = 4.0;

        this.mesh = modelData.scene;
        this.mesh.scale.setScalar(sizeScale);

        // Use provided height or drop from small height to ground
        this.mesh.position.copy(pos);

        this.mesh.userData.entity = this;
        this.mesh.traverse(c => {
            if (c.isMesh) {
                c.castShadow = true;
                c.receiveShadow = true;
                if (c.material) {
                    c.material.alphaTest = 0.5;
                    c.material.side = THREE.DoubleSide;
                }
            }
        });

        const scale = gameState.difficultyScale;
        const roundMult = 1 + (gameState.round - 1) * 0.15;
        this.maxHp = (config.hp || 100) * scale * roundMult;
        this.hp = this.maxHp;
        this.damage = (config.damage || 10) * scale * roundMult;
        this.speed = (config.speed || 4);
        this.attackRange = config.attackRange || 2.5;
        this.attackRangeSq = this.attackRange * this.attackRange;
        this.attackCooldown = config.attackCooldown || 1.8;
        this.lastAttack = 0;

        this.isBoss = config.isBoss || false;
        this.state = 'IDLE';
        this.lastHit = -10;
        this.baseY = this.mesh.position.y;

        this.mixer = new THREE.AnimationMixer(this.mesh);
        this.actions = {};
        modelData.animations.forEach(clip => {
            const name = clip.name.toLowerCase();
            const action = this.mixer.clipAction(clip);
            this.actions[name] = action;

            if (name.includes('idle')) this.actions.idle = action;
            if (name.includes('walk') || name.includes('run') || name.includes('move')) this.actions.move = action;
            if (name.includes('attack') || name.includes('hit')) this.actions.attack = action;
            if (name.includes('die') || name.includes('death')) this.actions.die = action;
            if (name.includes('damage') || name.includes('take_hit')) this.actions.hit = action;
        });

        if (!this.actions.idle) this.actions.idle = this.actions[Object.keys(this.actions)[0]];

        this.currentAction = null;
        this.playAction('idle');

        this.hpBar = null;
        this.hpBarFill = null;
        this.cameraRef = null;

        sceneRef.add(this.mesh);
    }

    setCamera(cam) { this.cameraRef = cam; }

    playAction(name) {
        if (!this.actions[name] || this.currentAction === this.actions[name]) return;
        if (this.currentAction) this.currentAction.fadeOut(0.2);
        this.currentAction = this.actions[name];
        this.currentAction.reset().fadeIn(0.2).play();
    }

    createHpBar() {
        if (this.hpBar) return;
        this.hpBar = document.createElement('div');
        this.hpBar.className = 'hp-bar-container';
        if (this.isBoss) this.hpBar.classList.add('boss-bar');
        this.hpBar.innerHTML = '<div class="hp-bar-fill"></div>';
        this.hpBarFill = this.hpBar.firstElementChild;
        const barContainer = document.getElementById('floating-bars');
        if (barContainer) barContainer.appendChild(this.hpBar);
    }

    update(dt, raycaster, terrainMesh) {
        if (!this.active) return;
        this.mixer.update(dt);

        const playerPos = this.playerRef.position;
        const distSq = this.mesh.position.distanceToSquared(playerPos);

        const detectRange = this.isBoss ? 500 : 150;
        if (distSq < detectRange * detectRange) this.state = 'CHASE';

        // Periodic ground locking
        _rayOrigin.set(this.mesh.position.x, this.mesh.position.y + 10, this.mesh.position.z);
        raycaster.set(_rayOrigin, _rayDown);
        const intersects = raycaster.intersectObject(terrainMesh, true);
        if (intersects.length > 0) {
            this.baseY = intersects[0].point.y;
            this.mesh.position.y = THREE.MathUtils.lerp(this.mesh.position.y, this.baseY, dt * 10);
        }

        if (this.state === 'CHASE') {
            _lookTarget.set(playerPos.x, this.mesh.position.y, playerPos.z);
            this.mesh.lookAt(_lookTarget);

            if (distSq > this.attackRangeSq) {
                _forward.set(0, 0, 1).applyQuaternion(this.mesh.quaternion);
                this.mesh.position.addScaledVector(_forward, this.speed * dt);
                this.playAction('move');
            } else {
                this.playAction('idle');
                const now = performance.now() * 0.001;
                if (now - this.lastAttack > this.attackCooldown) {
                    this.attack();
                    this.lastAttack = now;
                }
            }
        }

        this.updateHpBar();
    }

    attack() {
        if (gameState.hp <= 0) return;
        this.playAction('attack');
        setTimeout(() => {
            if (!this.active) return;
            gameState.hp = Math.max(0, gameState.hp - this.damage);
            gameState.onPlayerDamage();
            audio.enemyHit();
        }, 500);
    }

    takeDamage(amount) {
        if (this.hp <= 0) return;
        this.hp -= amount;
        this.lastHit = performance.now() * 0.001;
        if (!this.hpBar) this.createHpBar();

        if (this.hp <= 0) {
            this.die();
            return;
        }

        this.playAction('hit');
        this.mesh.traverse(c => {
            if (c.isMesh && c.material && c.material.emissive) {
                const old = c.material.emissive.getHex();
                c.material.emissive.set(0xff3333);
                setTimeout(() => { if (c.material) c.material.emissive.setHex(old); }, 100);
            }
        });
    }

    updateHpBar() {
        if (!this.hpBar || !this.cameraRef || !this.active) return;
        const now = performance.now() * 0.001;
        if (now - this.lastHit < 4 || this.isBoss) {
            _tempVec3.copy(this.mesh.position);
            _tempVec3.y += (this.size === 'colosal' ? 12 : this.size === 'big' ? 5 : 2.5);
            _tempVec3.project(this.cameraRef);
            if (_tempVec3.z > 1) { this.hpBar.style.display = 'none'; return; }
            this.hpBar.style.display = 'block';
            this.hpBar.style.left = (_tempVec3.x * 0.5 + 0.5) * window.innerWidth + 'px';
            this.hpBar.style.top = (-_tempVec3.y * 0.5 + 0.5) * window.innerHeight + 'px';
            this.hpBarFill.style.width = (this.hp / this.maxHp) * 100 + '%';
        } else {
            this.hpBar.style.display = 'none';
        }
    }

    die() {
        if (!this.active) return;
        this.active = false;
        this.playAction('die');
        gameState.onEnemyKill();
        if (this.isBoss) {
            gameState.bossDefeated = true;
            document.dispatchEvent(new CustomEvent('boss-defeated'));
        }
        setTimeout(() => {
            if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
            if (this.hpBar && this.hpBar.parentNode) this.hpBar.remove();
        }, 2500);
    }
}

export const ENEMY_MODELS = {
    walker_med: '/3dModels/enemies/walker-medium-contact_zombi.glb',
    crawler_fast: '/3dModels/enemies/crawler(fast)-small-contact_cave_crawler.glb',
    crawler_med: '/3dModels/enemies/crawler-medium-contact_worm_monster.glb',
    flyer_slow: '/3dModels/enemies/flyer(slow)-medium-contact-projectile_vision_monster.glb',
    flyer_small: '/3dModels/enemies/flyer-small-contact-projectile_krasue_eyes_horror_game.glb',
    static_small: '/3dModels/enemies/static-small-contact_monster_gc2.glb',
    boss_train: '/3dModels/enemies/bosses/big(fast)-contact_train_eater_rig.glb',
    boss_queen: '/3dModels/enemies/bosses/big-contact-projectile_xenomorph_queen.glb',
    boss_angel: '/3dModels/enemies/bosses/colosal(slow)-contact-projectile_biblically_accurate_throne_angel.glb'
};

export async function spawnEnemy(typeKey, pos, player, scene) {
    const path = ENEMY_MODELS[typeKey];
    if (!path) return null;
    const gltf = await modelLoader.load(path);
    const cloned = modelLoader.clone(gltf);

    let config = { hp: 100, damage: 10, speed: 4 };
    if (typeKey.includes('fast')) config.speed = 8;
    if (typeKey.includes('small')) config.size = 'small';
    if (typeKey.includes('big')) { config.size = 'big'; config.isBoss = true; config.hp = 1200; }
    if (typeKey.includes('colosal')) { config.size = 'colosal'; config.isBoss = true; config.hp = 3500; }
    if (typeKey.includes('boss')) { config.isBoss = true; config.hp = 2000; }

    return new Enemy(pos, player, scene, cloned, config);
}

export const ENEMY_TYPES_BY_BIOME = {
    Western: ['walker_med', 'crawler_med', 'crawler_fast'],
    Farm: ['walker_med', 'crawler_med', 'static_small'],
    BigHouse: ['flyer_small', 'static_small', 'crawler_fast'],
    PS1_Style: ['walker_med', 'flyer_slow'],
    Lima: ['walker_med', 'crawler_fast', 'flyer_small']
};
