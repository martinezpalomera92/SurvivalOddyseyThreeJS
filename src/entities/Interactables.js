import * as THREE from 'three';
import { gameState } from '../game/GameState';
import { audio } from '../systems/Audio';
import { modelLoader } from '../systems/ModelLoader';

const _tempVec = new THREE.Vector3();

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

// ============== TOTEM ==============

export class Totem extends Entity {
    constructor(callbacks) {
        super();
        this.callbacks = callbacks || {};
        this.type = 'totem';
        this.health = 50;
        this.activated = false;

        this.loadModel();
    }

    async loadModel() {
        // Use a distinctive model for totem
        const gltf = await modelLoader.load('/3dModels/enemies/static-small-contact_monster_gc2.glb');
        const cloned = modelLoader.clone(gltf);
        this.mesh.add(cloned.scene);
        this.mesh.scale.setScalar(2.0);
        this.mesh.userData.entity = this;

        this.mesh.traverse(c => { if (c.isMesh) { c.material = c.material.clone(); c.material.emissive.setHex(0x330000); } });

        this.light = new THREE.PointLight(0xff0000, 2, 12);
        this.light.position.y = 2;
        this.mesh.add(this.light);
    }

    takeDamage(dmg) {
        if (this.activated) return;
        this.health -= dmg;
        this.flash(0xffaaaa);
        if (this.health <= 0) this.activate();
    }

    flash(hex) {
        this.mesh.traverse(c => { if (c.isMesh && c.material.emissive) c.material.emissive.setHex(hex); });
        setTimeout(() => { if (!this.activated) this.flash(0x330000); }, 100);
    }

    activate() {
        this.activated = true;
        this.flash(0x00ff00);
        this.light.color.setHex(0x00ff00);
        this.light.intensity = 4;
        audio.collect();
        gameState.totemsActivated++;
        if (this.callbacks.onActivate) this.callbacks.onActivate();
    }
}

// ============== WEAPON PICKUP ==============

export class WeaponPickup extends Entity {
    constructor(wType, playerRef) {
        super();
        this.type = 'weapon';
        this.wType = wType;
        this.playerRef = playerRef;
        this.baseY = 0;
        this.elapsed = 0;

        this.loadModel();
    }

    async loadModel() {
        const paths = [
            '/3dModels/weapons/pistol__usp_no_silencer_weapon_model_cs2.glb',
            '/3dModels/weapons/sci-fi_gun.glb',
            '/3dModels/weapons/ray_gun_-_call_of_duty.glb',
            '/3dModels/weapons/rifle__ak-47_ver.2_weapon_model_cs2.glb'
        ];
        const gltf = await modelLoader.load(paths[this.wType]);
        const cloned = modelLoader.clone(gltf);
        this.mesh.add(cloned.scene);
        this.mesh.scale.setScalar(0.8);
        this.mesh.userData.entity = this;
    }

    update(dt) {
        this.elapsed += dt;
        this.mesh.rotation.y += dt * 2;
        this.mesh.position.y = this.baseY + Math.sin(this.elapsed * 3) * 0.2;

        const distSq = this.playerRef.position.distanceToSquared(this.mesh.position);
        if (distSq < 16) {
            const names = ['PISTOL', 'SHOTGUN', 'PLASMA', 'RIFLE'];
            gameState.weaponsUnlocked[this.wType] = true;
            gameState.reserves[this.wType] += (this.wType === 3 ? 60 : 30);
            audio.collect();
            document.dispatchEvent(new CustomEvent('pickup-item', { detail: { name: `+ ${names[this.wType]} UNLOCKED` } }));
            this.active = false;
        }
    }
}

// ============== POWER UP (HEALTH) ==============

export class PowerUp extends Entity {
    constructor(playerRef) {
        super();
        this.type = 'powerup';
        this.playerRef = playerRef;
        this.baseY = 0;
        this.elapsed = 0;

        this.loadModel();
    }

    async loadModel() {
        const gltf = await modelLoader.load('/3dModels/assorted/HealthPointsItem_first_aid.glb');
        const cloned = modelLoader.clone(gltf);
        this.mesh.add(cloned.scene);
        this.mesh.scale.setScalar(1.5);
        this.mesh.userData.entity = this;
    }

    update(dt) {
        this.elapsed += dt;
        this.mesh.rotation.y += dt;
        this.mesh.position.y = this.baseY + Math.sin(this.elapsed * 2) * 0.15;
        if (this.playerRef.position.distanceToSquared(this.mesh.position) < 12) {
            gameState.hp = Math.min(gameState.hp + 40, gameState.maxHp);
            audio.collect();
            document.dispatchEvent(new CustomEvent('pickup-item', { detail: { name: '+ HEALTH (+40)' } }));
            this.active = false;
        }
    }
}

// ============== PORTALS ==============

export class TotemPortal extends Entity {
    constructor(onEnter) {
        super();
        this.type = 'totem-portal';
        this.onEnter = onEnter;
        this.playerRef = null;
        this.canEnter = true;
        this.loadModel();
    }

    async loadModel() {
        const gltf = await modelLoader.load('/3dModels/assorted/totemPortal_magical_orb.glb');
        const cloned = modelLoader.clone(gltf);
        this.mesh.add(cloned.scene);
        this.mesh.scale.setScalar(3.0);
        this.light = new THREE.PointLight(0x00ffaa, 5, 20);
        this.mesh.add(this.light);
    }

    setPlayer(p) { this.playerRef = p; }

    update(dt) {
        this.mesh.rotation.y += dt * 3;
        if (this.canEnter && this.playerRef && this.playerRef.position.distanceToSquared(this.mesh.position) < 25) {
            this.canEnter = false;
            gameState.resetForTotemPortal();
            this.onEnter();
        }
    }
}

export class BossPlatform extends Entity {
    constructor(onEnter) {
        super();
        this.type = 'boss-platform';
        this.onEnter = onEnter;
        this.playerRef = null;
        this.canEnter = true;
        this.loadModel();
    }

    async loadModel() {
        const gltf = await modelLoader.load('/3dModels/assorted/2ndBossPortal_portal.glb');
        const cloned = modelLoader.clone(gltf);
        this.mesh.add(cloned.scene);
        this.mesh.scale.setScalar(4.0);
        this.light = new THREE.PointLight(0xffaa00, 5, 25);
        this.mesh.add(this.light);
    }

    setPlayer(p) { this.playerRef = p; }

    update(dt) {
        this.mesh.rotation.y -= dt * 2;
        if (this.canEnter && this.playerRef && this.playerRef.position.distanceToSquared(this.mesh.position) < 36) {
            this.canEnter = false;
            gameState.resetForBossPortal();
            this.onEnter();
        }
    }
}

// Backwards compatibility
export class Portal extends TotemPortal { constructor(onEnter) { super(onEnter); } }
