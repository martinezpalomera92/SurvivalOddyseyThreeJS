import * as THREE from 'three';
import { SimplexNoise } from '../utils/SimplexNoise';

export class CaveGenerator {
    constructor(scene) {
        this.scene = scene;
        this.rocks = [];
        this.lights = [];
        this.simplex = new SimplexNoise();

        // Shared materials
        this.rockMat = new THREE.MeshStandardMaterial({
            color: 0x444444,
            roughness: 0.9,
            flatShading: true
        });

        this.crystalMat = new THREE.MeshStandardMaterial({
            color: 0x00ffff,
            emissive: 0x008888,
            emissiveIntensity: 2,
            transparent: true,
            opacity: 0.8
        });

        // Reuse geometries
        this.rockGeo = new THREE.DodecahedronGeometry(1);
        this.stalGeo = new THREE.ConeGeometry(1, 1, 6); // Base cone to scale
        this.crystalGeo = new THREE.OctahedronGeometry(2);
    }

    generate(centerX, centerZ, radius = 50, height = 25) {
        this.clear();

        const wallThickness = 12;
        const entranceAngle = Math.random() * Math.PI * 2;
        const entranceWidth = Math.PI / 3;

        // 1. Walls / Dome
        const layers = 6;
        for (let l = 0; l < layers; l++) {
            const hRatio = l / (layers - 1);
            const currentRadius = radius * (1 - hRatio * 0.8);
            const y = hRatio * height;

            const circumference = 2 * Math.PI * currentRadius;
            const rockSize = 6 + Math.random() * 4;
            const count = Math.ceil(circumference / (rockSize * 0.7));

            for (let i = 0; i < count; i++) {
                const angle = (i / count) * Math.PI * 2;

                if (hRatio < 0.4) {
                    const diff = Math.abs(angle - entranceAngle);
                    const wrapDiff = Math.abs(diff - Math.PI * 2);
                    if (Math.min(diff, wrapDiff) < entranceWidth / 2) continue;
                }

                const noise = this.simplex.noise2D(angle * 2, hRatio * 2);
                const mesh = new THREE.Mesh(this.rockGeo, this.rockMat);

                const rVar = currentRadius + noise * 5;
                mesh.position.set(
                    centerX + Math.cos(angle) * rVar,
                    y,
                    centerZ + Math.sin(angle) * rVar
                );

                mesh.scale.set(rockSize, rockSize * (0.8 + Math.random() * 0.4), rockSize);
                mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

                mesh.castShadow = true;
                mesh.receiveShadow = true;

                this.scene.add(mesh);
                this.rocks.push(mesh);
            }
        }

        // 2. Interior Stalactites
        const stalactiteCount = 10;
        for (let i = 0; i < stalactiteCount; i++) {
            const angle = Math.random() * Math.PI * 2;
            const r = Math.random() * (radius * 0.6);
            const x = centerX + Math.cos(angle) * r;
            const z = centerZ + Math.sin(angle) * r;

            if (this.simplex.noise2D(x * 0.1, z * 0.1) > 0.2) {
                const h = 10 + Math.random() * 15;
                const radiusCone = 2 + Math.random();
                const cone = new THREE.Mesh(this.stalGeo, this.rockMat);

                cone.position.set(x, height - 2, z);
                cone.scale.set(radiusCone, h, radiusCone);
                cone.rotation.x = Math.PI;

                this.scene.add(cone);
                this.rocks.push(cone);
            }
        }

        // 3. Lighting
        const pLight = new THREE.PointLight(0xffaa00, 2, radius * 1.5);
        pLight.position.set(centerX, height * 0.6, centerZ);
        pLight.castShadow = true;
        this.scene.add(pLight);
        this.lights.push(pLight);

        // 4. Crystal center
        const crystal = new THREE.Mesh(this.crystalGeo, this.crystalMat);
        crystal.position.set(centerX, height * 0.5, centerZ);
        this.scene.add(crystal);
        this.rocks.push(crystal);

        return {
            entrance: new THREE.Vector3(
                centerX + Math.cos(entranceAngle) * (radius + 10),
                0,
                centerZ + Math.sin(entranceAngle) * (radius + 10)
            )
        };
    }

    clear() {
        for (let i = 0; i < this.rocks.length; i++) {
            const r = this.rocks[i];
            this.scene.remove(r);
            // Don't dispose geom/mat here as they are shared/cached in constructor
        }
        this.rocks.length = 0;

        for (let i = 0; i < this.lights.length; i++) {
            const l = this.lights[i];
            this.scene.remove(l);
            l.dispose();
        }
        this.lights.length = 0;
    }
}
