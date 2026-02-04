import * as THREE from 'three';

export class ParticleSystem {
    constructor(scene) {
        this.scene = scene;
        this.particles = [];

        // Shared geometry/material for performance
        this.geometry = new THREE.PlaneGeometry(1, 1);
        this.material = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
        });
    }

    emit(pos, color, count = 10) {
        for (let i = 0; i < count; i++) {
            const mesh = new THREE.Mesh(this.geometry, this.material.clone());
            mesh.material.color.setHex(color);

            // Random spread
            mesh.position.copy(pos);
            mesh.position.x += (Math.random() - 0.5) * 2;
            mesh.position.y += (Math.random() - 0.5) * 2;
            mesh.position.z += (Math.random() - 0.5) * 2;

            // Random velocity
            const vel = new THREE.Vector3(
                (Math.random() - 0.5) * 10,
                (Math.random() + 0.5) * 10,
                (Math.random() - 0.5) * 10
            );

            mesh.lookAt(this.scene.position); // Billboard-ish

            this.scene.add(mesh);
            this.particles.push({ mesh, vel, life: 1.0 });
        }
    }

    update(dt) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;

            // Physics
            p.mesh.position.addScaledVector(p.vel, dt);
            p.vel.y -= 20 * dt; // Gravity
            p.mesh.lookAt(p.mesh.position.clone().add(new THREE.Vector3(0, 0, 1))); // Simple orientation
            p.mesh.scale.setScalar(p.life);
            p.mesh.material.opacity = p.life;

            if (p.life <= 0) {
                this.scene.remove(p.mesh);
                p.mesh.geometry.dispose();
                p.mesh.material.dispose();
                this.particles.splice(i, 1);
            }
        }
    }
}
