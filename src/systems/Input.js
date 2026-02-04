export class InputManager {
    constructor() {
        this.input = { forward: false, backward: false, left: false, right: false, jump: false, aim: false, fire: false, shift: false };

        document.addEventListener('keydown', (e) => this.onKeyDown(e));
        document.addEventListener('keyup', (e) => this.onKeyUp(e));
        document.addEventListener('mousedown', (e) => this.onMouseDown(e));
        document.addEventListener('mouseup', (e) => this.onMouseUp(e));

        this.onChangeWeapon = null; // Callback
        this.enabled = false;
    }

    onKeyDown(e) {
        if (!this.enabled) return;
        if (this.onChangeWeapon) {
            if (e.key === '1') this.onChangeWeapon(0);
            if (e.key === '2') this.onChangeWeapon(1);
            if (e.key === '3') this.onChangeWeapon(2);
            if (e.key === '4') this.onChangeWeapon(3);
        }

        if (e.code === 'KeyR' && this.onReload) {
            this.onReload();
        }

        switch (e.code) {
            case 'ArrowUp':
            case 'KeyW': this.input.forward = true; break;
            case 'ArrowLeft':
            case 'KeyA': this.input.left = true; break;
            case 'ArrowDown':
            case 'KeyS': this.input.backward = true; break;
            case 'ArrowRight':
            case 'KeyD': this.input.right = true; break;
            case 'Space': this.input.jump = true; break;
            case 'ShiftLeft': this.input.shift = true; break;
        }
    }

    onKeyUp(e) {
        if (!this.enabled) return;
        switch (e.code) {
            case 'ArrowUp':
            case 'KeyW': this.input.forward = false; break;
            case 'ArrowLeft':
            case 'KeyA': this.input.left = false; break;
            case 'ArrowDown':
            case 'KeyS': this.input.backward = false; break;
            case 'ArrowRight':
            case 'KeyD': this.input.right = false; break;
            case 'ShiftLeft': this.input.shift = false; break;
        }
    }

    onMouseDown(e) {
        if (!this.enabled) return;
        if (!this.isLocked) {
            document.body.requestPointerLock();
        }
        if (e.button === 0) this.input.fire = true;
        if (e.button === 2) this.input.aim = true;
    }

    onMouseUp(e) {
        if (!this.enabled) return;
        if (e.button === 0) this.input.fire = false;
        if (e.button === 2) this.input.aim = false;
    }

    setupPointerLock() {
        document.addEventListener('mousemove', (e) => {
            if (document.pointerLockElement === document.body) {
                this.input.mouseX = e.movementX || 0;
                this.input.mouseY = e.movementY || 0;
            } else {
                this.input.mouseX = 0;
                this.input.mouseY = 0;
            }
        });

        document.addEventListener('pointerlockchange', () => {
            this.isLocked = document.pointerLockElement === document.body;
        });
    }

    resetMouseDelta() {
        this.input.mouseX = 0;
        this.input.mouseY = 0;
    }
}
