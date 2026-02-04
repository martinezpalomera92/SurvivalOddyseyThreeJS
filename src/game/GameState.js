// Global Game State
export const gameState = {
    // Player Stats
    hp: 100,
    maxHp: 100,
    damageMultiplier: 1.0,
    flyMode: false,

    // Weapons
    activeWeapon: 0,
    weaponsUnlocked: [true, false, false, false],
    // [current, max] for each weapon
    magazines: [[12, 12], [8, 8], [30, 30], [30, 30]], // Pistol, Shotgun, Plasma, Rifle
    reserves: [Infinity, 40, 150, 90], // Reserve ammo
    isReloading: false,
    reloadProgress: 0,
    reloadTimes: [1.5, 2.5, 2.0, 2.2], // Seconds to reload

    // Progression
    biomeLevel: 0,
    round: 1,
    maxRound: 10,
    enemiesRemaining: 0,
    enemiesTotal: 0,
    totemsActivated: 0,

    // Boss flags
    bossActive: false,
    bossDefeated: false,

    // Combo System
    combo: 0,
    maxCombo: 0,

    // Scaling - tracks difficulty multiplier (doesn't reset with round 10 portal)
    difficultyScale: 1.0,

    // Entity lists
    enemies: [],
    interactables: [],

    // Reset for new biome via totems (full reset)
    resetForTotemPortal() {
        this.round = 1;
        this.difficultyScale = 1.0;
        this.totemsActivated = 0;
        this.bossActive = false;
        this.bossDefeated = false;
        this.combo = 0; // Combo resets on totem portal
    },

    // Reset for new biome via boss platform (partial reset)
    resetForBossPortal() {
        // Round and difficulty continue!
        this.totemsActivated = 0;
        this.bossActive = false;
        this.bossDefeated = false;
        // Combo continues
    },

    // Called when player takes damage
    onPlayerDamage() {
        this.combo = 0;
    },

    // Called when enemy killed
    onEnemyKill() {
        this.combo++;
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
        this.enemiesRemaining--;
    }
};
