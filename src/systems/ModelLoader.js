import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

class ModelLoader {
    constructor() {
        this.loader = new GLTFLoader();
        this.cache = new Map();
        this.loading = new Map();
    }

    async load(path) {
        if (this.cache.has(path)) return this.cache.get(path);
        if (this.loading.has(path)) return this.loading.get(path);

        const promise = new Promise((resolve, reject) => {
            this.loader.load(path,
                (gltf) => {
                    this.cache.set(path, gltf);
                    resolve(gltf);
                },
                undefined,
                (err) => {
                    console.error("ModelLoader error:", err);
                    reject(err);
                }
            );
        });

        this.loading.set(path, promise);
        return promise;
    }

    clone(gltf) {
        if (!gltf || !gltf.scene) return null;
        try {
            // SkeletonUtils is essential for skinned meshes
            const scene = SkeletonUtils.clone(gltf.scene);

            // Critical fix for GLTF materials: 
            // Ensure they are not sharing states that might cause visual issues
            scene.traverse(node => {
                if (node.isMesh) {
                    node.castShadow = true;
                    node.receiveShadow = true;
                    if (node.material) {
                        node.material = node.material.clone();
                        // Disable expensive/buggy features if needed
                        node.material.depthWrite = true;
                        node.material.depthTest = true;
                    }
                }
            });

            return { scene, animations: gltf.animations || [] };
        } catch (e) {
            console.warn("ModelLoader: Clone fallback", e);
            return { scene: gltf.scene.clone(), animations: gltf.animations || [] };
        }
    }
}

export const modelLoader = new ModelLoader();
