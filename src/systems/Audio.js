export class SoundManager {
    constructor() {
        // Initialize AudioContext lazily or immediately
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = AudioContext ? new AudioContext() : null;

        if (this.ctx) {
            this.master = this.ctx.createGain();
            this.master.connect(this.ctx.destination);
            this.master.gain.value = 0.3;
        }

        this.activeNodes = new Set();
    }

    resume() {
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    playTone(freq, type, duration, vol = 1) {
        if (!this.ctx) return;
        this.resume();

        // Prevent sound spamming: limit active sounds if needed
        if (this.activeNodes.size > 16) return;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

        gain.gain.setValueAtTime(vol, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);

        osc.connect(gain);
        gain.connect(this.master);

        osc.start();
        osc.stop(this.ctx.currentTime + duration);

        // Tracking nodes for cleanup or limiting
        this.activeNodes.add(osc);
        osc.onended = () => {
            gain.disconnect();
            this.activeNodes.delete(osc);
        };
    }

    shoot(type) {
        switch (type) {
            case 0: // Pistol
                this.playTone(800, 'square', 0.1, 0.4);
                break;
            case 1: // Shotgun
                this.playTone(150, 'sawtooth', 0.25, 0.7);
                setTimeout(() => this.playTone(100, 'sawtooth', 0.15, 0.5), 40);
                break;
            case 2: // Plasma
                this.playTone(1200, 'sine', 0.12, 0.4);
                break;
            case 3: // Rifle
                this.playTone(600, 'square', 0.08, 0.5);
                break;
        }
    }

    hit() { this.playTone(200, 'sawtooth', 0.1, 0.5); }
    collect() { this.playTone(1400, 'sine', 0.2, 0.3); }
    enemyHit() { this.playTone(100, 'square', 0.08, 0.3); }
}

export const audio = new SoundManager();
