import * as THREE from 'three';
import { CONFIG } from '../game/Config';
import { gameState } from '../game/GameState';
import { audio } from '../systems/Audio';
import { modelLoader } from '../systems/ModelLoader';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _moveDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDown = new THREE.Vector3(0, -1, 0);
const _screenCenter = new THREE.Vector2(0, 0);
const _euler = new THREE.Euler();

export class Player {
    constructor(scene, camera, inputManager) {
        this.camera = camera;
        this.inputManager = inputManager;
        this.input = inputManager.input;
        this.scene = scene;

        this.position = new THREE.Vector3(0, 50, 0);
        this.velocity = new THREE.Vector3();
        this.onGround = false;

        // Player Rig
        this.yawObject = new THREE.Object3D();
        scene.add(this.yawObject);

        this.pitchObject = new THREE.Object3D();
        this.yawObject.add(this.pitchObject);

        // Camera POV
        this.camera.position.set(0, 0, 0);
        this.camera.near = 0.05;
        this.camera.far = 2000;
        this.camera.updateProjectionMatrix();
        this.pitchObject.add(this.camera);

        // Eye level
        this.pitchObject.position.y = 1.7;

        this.raycaster = new THREE.Raycaster();
        this.raycaster.far = 1000; // Increased for better ground detection

        this.weapons = [];
        this.isLoaded = false;

        this.loadModels();

        this.reloadTimer = 0;
        this.lastShotTime = 0;

        inputManager.onChangeWeapon = (idx) => {
            if ((gameState.weaponsUnlocked[idx] || idx === 0) && !gameState.isReloading) {
                gameState.activeWeapon = idx;
                this.updateWeaponVisibility();
            }
        };
        inputManager.onReload = () => this.startReload();
    }

    async loadModels() {
        const weaponPaths = [
            '/3dModels/weapons/pistol__usp_no_silencer_weapon_model_cs2.glb',
            '/3dModels/weapons/sci-fi_gun.glb',
            '/3dModels/weapons/ray_gun_-_call_of_duty.glb',
            '/3dModels/weapons/rifle__ak-47_ver.2_weapon_model_cs2.glb'
        ];

        try {
            for (let i = 0; i < weaponPaths.length; i++) {
                const gltf = await modelLoader.load(weaponPaths[i]);
                const cloned = modelLoader.clone(gltf);
                if (!cloned) continue;

                const wmesh = cloned.scene;
                const scale = (i === 3) ? 0.3 : 0.4;
                wmesh.scale.setScalar(scale);
                wmesh.position.set(0.3, -0.4, -0.8);
                wmesh.rotation.y = Math.PI;

                this.pitchObject.add(wmesh);
                wmesh.visible = (i === gameState.activeWeapon);
                this.weapons.push(wmesh);
            }
            this.isLoaded = true;
            this.updateWeaponVisibility();
        } catch (e) {
            console.error("Player: Weapon load error", e);
        }
    }

    updateWeaponVisibility() {
        const activeIdx = gameState.activeWeapon;
        this.weapons.forEach((w, i) => {
            w.visible = (i === activeIdx);
            w.traverse(c => { if (c.isMesh) c.visible = (i === activeIdx); });
        });
    }

    startReload() {
        if (gameState.isReloading || !this.isLoaded) return;
        const w = gameState.activeWeapon;
        const mag = gameState.magazines[w];
        if (mag[0] >= mag[1] || (w !== 0 && gameState.reserves[w] <= 0)) return;

        gameState.isReloading = true;
        this.reloadTimer = gameState.reloadTimes[w];
        document.dispatchEvent(new CustomEvent('reload-start', { detail: { weapon: w, time: this.reloadTimer } }));

        const weapon = this.weapons[w];
        if (weapon) {
            weapon.position.y -= 0.2;
            weapon.rotation.x += 0.5;
            setTimeout(() => {
                this.finishReload();
                weapon.position.y += 0.2;
                weapon.rotation.x -= 0.5;
            }, this.reloadTimer * 1000);
        } else {
            this.finishReload();
        }
    }

    finishReload() {
        const w = gameState.activeWeapon;
        const mag = gameState.magazines[w];
        const needed = mag[1] - mag[0];
        if (w === 0) mag[0] = mag[1];
        else {
            const available = Math.min(needed, gameState.reserves[w]);
            mag[0] += available;
            gameState.reserves[w] -= available;
        }
        gameState.isReloading = false;
        document.dispatchEvent(new CustomEvent('reload-end'));
    }

    update(dt, terrainMesh) {
        if (!this.inputManager.isLocked || !this.isLoaded) return;

        // Rotation
        const sensitivity = 0.002;
        this.yawObject.rotation.y -= this.input.mouseX * sensitivity;
        this.pitchObject.rotation.x -= this.input.mouseY * sensitivity;
        this.pitchObject.rotation.x = Math.max(-1.4, Math.min(1.4, this.pitchObject.rotation.x));
        this.inputManager.resetMouseDelta();

        // Direction vectors
        _euler.set(0, this.yawObject.rotation.y, 0);
        _forward.set(0, 0, -1).applyEuler(_euler);
        _right.set(1, 0, 0).applyEuler(_euler);

        _moveDir.set(0, 0, 0);
        if (this.input.forward) _moveDir.add(_forward);
        if (this.input.backward) _moveDir.sub(_forward);
        if (this.input.right) _moveDir.add(_right);
        if (this.input.left) _moveDir.sub(_right);

        const moving = _moveDir.lengthSq() > 0;
        if (moving) _moveDir.normalize();

        const speed = (this.input.shift ? CONFIG.player.runSpeed : CONFIG.player.speed) * (gameState.flyMode ? 2 : 1);

        if (gameState.flyMode) {
            // Noclip / Fly behavior
            this.velocity.set(0, 0, 0);
            this.position.addScaledVector(_moveDir, speed * dt);
            if (this.input.jump) this.position.y += speed * dt;
            if (this.input.shift) this.position.y -= speed * dt; // Using Shift to fly down in Fly Mode
        } else {
            // Normal Physics
            this.velocity.y -= CONFIG.physics.gravity * dt;
            this.velocity.x += (_moveDir.x * speed - this.velocity.x) * 10 * dt;
            this.velocity.z += (_moveDir.z * speed - this.velocity.z) * 10 * dt;

            this.position.x += this.velocity.x * dt;
            this.position.z += this.velocity.z * dt;

            // Ground detection
            _rayOrigin.set(this.position.x, this.position.y + 10, this.position.z);
            this.raycaster.set(_rayOrigin, _rayDown);
            const intersects = this.raycaster.intersectObject(terrainMesh, true);
            const groundHeight = (intersects.length > 0) ? intersects[0].point.y : -100;

            if (this.position.y <= groundHeight + 0.1) {
                this.position.y = groundHeight;
                this.velocity.y = Math.max(0, this.velocity.y);
                this.onGround = true;
            } else {
                this.onGround = false;
            }

            if (this.onGround && this.input.jump) {
                this.velocity.y = CONFIG.player.jump;
                this.onGround = false;
            }
            this.position.y += this.velocity.y * dt;
        }

        this.yawObject.position.copy(this.position);

        // Procedural Weapon Anim
        if (this.isLoaded) {
            const currentW = this.weapons[gameState.activeWeapon];
            if (currentW) {
                if (moving && !gameState.flyMode) {
                    const bobFreq = this.input.shift ? 16 : 10;
                    const bobAmp = this.input.shift ? 0.04 : 0.02;
                    currentW.position.y = THREE.MathUtils.lerp(currentW.position.y, -0.4 + Math.sin(performance.now() * 0.001 * bobFreq) * bobAmp, dt * 10);
                    currentW.position.x = THREE.MathUtils.lerp(currentW.position.x, 0.3 + Math.cos(performance.now() * 0.001 * bobFreq * 0.5) * bobAmp, dt * 10);
                } else {
                    currentW.position.y = THREE.MathUtils.lerp(currentW.position.y, -0.4, dt * 5);
                    currentW.position.x = THREE.MathUtils.lerp(currentW.position.x, 0.3, dt * 5);
                }
                currentW.position.z = THREE.MathUtils.lerp(currentW.position.z, -0.8, dt * 10);
            }
        }

        const targetFOV = this.input.aim ? 35 : 60;
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFOV, dt * 10);
        this.camera.updateProjectionMatrix();

        if (this.input.fire && !gameState.isReloading && performance.now() - this.lastShotTime > this.getFirerate() * 1000) {
            this.shoot();
            this.lastShotTime = performance.now();
        }
    }

    getFirerate() { return [0.2, 0.8, 0.12, 0.15][gameState.activeWeapon] || 0.2; }
    getDamage() { return [20, 100, 15, 25][gameState.activeWeapon] || 20; }

    shoot() {
        if (!this.isLoaded) return;
        const wIdx = gameState.activeWeapon;
        const mag = gameState.magazines[wIdx];
        if (mag[0] <= 0) { this.startReload(); return; }
        mag[0]--;
        audio.shoot(wIdx);

        this.pitchObject.rotation.x += 0.04;
        const weapon = this.weapons[wIdx];
        if (weapon) weapon.position.z += 0.15;

        this.raycaster.setFromCamera(_screenCenter, this.camera);
        const hits = this.raycaster.intersectObjects(this.scene.children, true);
        for (let i = 0; i < hits.length; i++) {
            let obj = hits[i].object;
            let hitSelf = false;
            this.weapons.forEach(w => { if (w === obj || w.getObjectById(obj.id)) hitSelf = true; });
            if (hitSelf) continue;

            while (obj && !obj.userData.entity) obj = obj.parent;
            if (obj && obj.userData.entity) {
                const ent = obj.userData.entity;
                const dmg = this.getDamage() * gameState.damageMultiplier;
                if (ent.takeDamage) ent.takeDamage(dmg);
                document.dispatchEvent(new CustomEvent('damage-dealt', { detail: { amount: dmg, position: hits[i].point } }));
                break;
            }
        }
    }
}
