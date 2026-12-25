export const TYPES = ['shield', 'archer', 'rider', 'heavy', 'attackLamp', 'defenseLamp', 'scoutLamp', 'horn'];
export const LABELS = { shield: 'Щитоносец', archer: 'Лукарь', rider: 'Конный лучник', heavy: 'Тяжёлая конница', attackLamp: 'Барабан', defenseLamp: 'Знамя', scoutLamp: 'Командир', horn: 'Горн' };
export const TEAM_NAMES = ['Синие', 'Красные'];
export const DEFAULT_CONFIG = {
  "version": 1,
  "archerEdgeDamageBonus": 3,
  "geometry": "hex",
  "size": 5,
  "auraDefenseCap": -1,
  "army": {
    "groups": 2,
    "shields": 2,
    "archers": 2,
    "attackLamps": 1,
    "defenseLamps": 1,
    "scoutLamps": 1,
    "centralShields": 1,
    "rearArchers": 0,
    "rearShields": 0,
    "rearSupportOffset": 1,
    "horns": 1
  },
  "shieldPromotion": {
    "aura": 1,
    "damageBonus": 1,
    "rangeBonus": 2,
    "defenseBonus": 1,
    "maxRange": 3,
    "allies": {
      "aura": 1,
      "damageBonus": 1,
      "defenseBonus": 1,
      "rangeBonus": 1
    }
  },
  "stats": {
    "shield": {
      "move": 1,
      "damage": 5,
      "range": 1,
      "fortitude": 5,
      "aura": 1,
      "damageBonus": 0,
      "rangeBonus": 0,
      "defenseBonus": 1
    },
    "archer": {
      "move": 2,
      "damage": 2,
      "range": 4,
      "fortitude": 3,
      "aura": 0,
      "damageBonus": 0,
      "rangeBonus": 0,
      "defenseBonus": 0
    },
    "attackLamp": {
      "move": 2,
      "damage": 0,
      "range": 0,
      "fortitude": 3,
      "aura": 2,
      "damageBonus": 0,
      "rangeBonus": 0,
      "defenseBonus": 0
    },
    "defenseLamp": {
      "move": 2,
      "damage": 0,
      "range": 0,
      "fortitude": 3,
      "aura": 3,
      "damageBonus": 0,
      "rangeBonus": 0,
      "defenseBonus": 1
    },
    "scoutLamp": {
      "move": 2,
      "damage": 3,
      "range": 2,
      "fortitude": 3,
      "aura": 2,
      "damageBonus": 0,
      "rangeBonus": 1,
      "defenseBonus": 0
    },
    "horn": {
      "move": 2,
      "damage": 0,
      "range": 0,
      "fortitude": 3,
      "aura": 2,
      "damageBonus": 1,
      "rangeBonus": 0,
      "defenseBonus": 0
    }
  },
  "experiments": {
    "squareDiagonals": true,
    "lampShieldBlocking": true,
    "allyShotsPass": true,
    "aurasThroughShields": true,
    "allowPass": false
  },
  "victoryCondition": "flag-or-combat",
  "drawRules": { "repetition": 4, "noProgress": 100, "progress": "casualties", "outcome": "mutual-defeat" },
  "deploymentOffset": 0,
  "shieldDefenseOnly": false,
  "drumShieldMoveBonus": 1,
  "centerArchers": true,
  "drumMoveAllies": true
};

export const CAVALRY_CONFIG = {
  ...DEFAULT_CONFIG,
  isolateSupport: true,
  army: { ...DEFAULT_CONFIG.army, rearArchers: 1, riders: 2, heavy: 2 },
  stats: {
    ...DEFAULT_CONFIG.stats,
    archer: { ...DEFAULT_CONFIG.stats.archer, range: 3 },
    scoutLamp: { ...DEFAULT_CONFIG.stats.scoutLamp, damage: 0, range: 0 },
    defenseLamp: { ...DEFAULT_CONFIG.stats.defenseLamp, aura: 2, defenseBonus: 1 },
    rider: { ...DEFAULT_CONFIG.stats.archer, move: 3, damage: 3, range: 2, fortitude: 3 },
    heavy: { ...DEFAULT_CONFIG.stats.shield, move: 3, damage: 6, fortitude: 4, aura: 0, defenseBonus: 0 }
  }
};

export const PREVIOUS_SINGLE_RANK_WIDE_CONFIG = {
  ...DEFAULT_CONFIG,
  hexSideExtension: 3,
  deploymentOffset: 1,
  nonStackingSupportAuras: true,
  army: { ...DEFAULT_CONFIG.army, shields: 4, archers: 3 }
};

export const PREVIOUS_TWO_RANK_WIDE_CONFIG = {
  ...PREVIOUS_SINGLE_RANK_WIDE_CONFIG,
  army: { ...DEFAULT_CONFIG.army, shields: 5, archers: 3, centralShields: 0, rearShields: 10, rearArchers: 5 }
};

export const PREVIOUS_FILLED_WIDE_CONFIG = {
  ...PREVIOUS_TWO_RANK_WIDE_CONFIG,
  // Extend the ends while keeping the existing rows at the same width.
  size: PREVIOUS_TWO_RANK_WIDE_CONFIG.size + 1,
  hexSideExtension: PREVIOUS_TWO_RANK_WIDE_CONFIG.hexSideExtension - 1,
  army: { ...PREVIOUS_TWO_RANK_WIDE_CONFIG.army, rearArchers: 7 }
};

export const PREVIOUS_TRIMMED_WIDE_CONFIG = {
  ...PREVIOUS_FILLED_WIDE_CONFIG,
  army: { ...PREVIOUS_FILLED_WIDE_CONFIG.army, rearShields: 9 }
};

export const PREVIOUS_CENTER_GAP_WIDE_CONFIG = {
  ...PREVIOUS_TRIMMED_WIDE_CONFIG,
  army: { ...PREVIOUS_TRIMMED_WIDE_CONFIG.army, rearShields: 8, rearArchers: 6 }
};

export const PREVIOUS_WIDE_SUPPORT_CONFIG = {
  ...PREVIOUS_CENTER_GAP_WIDE_CONFIG,
  army: { ...PREVIOUS_CENTER_GAP_WIDE_CONFIG.army, rearArchers: 8, attackLamps: 2, scoutLamps: 2, horns: 2 }
};

export const WIDE_PLAYTEST_CONFIG = {
  ...CAVALRY_CONFIG,
  size: 7,
  hexSideExtension: 1,
  nonStackingSupportAuras: true,
  army: {
    ...CAVALRY_CONFIG.army, shields: 5, archers: 3, rearArchers: 7,
    riders: 4, heavy: 4, attackLamps: 2, scoutLamps: 2, horns: 2
  }
};

export const PREVIOUS_WIDE_PLAYTEST_CONFIG = {
  ...PREVIOUS_SINGLE_RANK_WIDE_CONFIG,
  deploymentOffset: 0,
  army: { ...PREVIOUS_SINGLE_RANK_WIDE_CONFIG.army, archers: 4, scoutLamps: 2 }
};

export const PREVIOUS_SMALL_PLAYTEST_CONFIG = {
  ...DEFAULT_CONFIG,
  hexSideExtension: -1,
  army: { ...DEFAULT_CONFIG.army, shields: 1, scoutLamps: 0 }
};

export const SMALL_PLAYTEST_CONFIG = {
  ...CAVALRY_CONFIG,
  hexSideExtension: 0,
  boardPreset: 'small',
  army: { ...CAVALRY_CONFIG.army, shields: 1, rearArchers: 0, scoutLamps: 0, heavy: 0 }
};

// Preserve the previous local preset for historical migrations and regressions.
export const PREVIOUS_LOCAL_CONFIG = {
  "version": 1,
  "geometry": "hex",
  "size": 5,
  "auraDefenseCap": -1,
  "army": {
    "groups": 2,
    "shields": 2,
    "archers": 2,
    "attackLamps": 1,
    "defenseLamps": 1,
    "scoutLamps": 1,
    "centralShields": 1,
    "rearArchers": 0,
    "rearShields": 0,
    "rearSupportOffset": 1
  },
  "shieldPromotion": {
    "aura": 1,
    "damageBonus": 1,
    "rangeBonus": 2,
    "defenseBonus": 1,
    "maxRange": 3,
    "allies": {
      "aura": 1,
      "damageBonus": 1,
      "defenseBonus": 1,
      "rangeBonus": 1
    }
  },
  "stats": {
    "shield": {
      "move": 1,
      "damage": 5,
      "range": 1,
      "fortitude": 5,
      "aura": 1,
      "damageBonus": 0,
      "rangeBonus": 0,
      "defenseBonus": 1
    },
    "archer": {
      "move": 2,
      "damage": 2,
      "range": 4,
      "fortitude": 3,
      "aura": 0,
      "damageBonus": 0,
      "rangeBonus": 0,
      "defenseBonus": 0
    },
    "attackLamp": {
      "move": 2,
      "damage": 0,
      "range": 0,
      "fortitude": 3,
      "aura": 1,
      "damageBonus": 1,
      "rangeBonus": 0,
      "defenseBonus": 0
    },
    "defenseLamp": {
      "move": 2,
      "damage": 0,
      "range": 0,
      "fortitude": 3,
      "aura": 3,
      "damageBonus": 0,
      "rangeBonus": 0,
      "defenseBonus": 1
    },
    "scoutLamp": {
      "move": 2,
      "damage": 0,
      "range": 0,
      "fortitude": 3,
      "aura": 2,
      "damageBonus": 0,
      "rangeBonus": 1,
      "defenseBonus": 0
    }
  },
  "experiments": {
    "squareDiagonals": true,
    "lampShieldBlocking": true,
    "allyShotsPass": true,
    "aurasThroughShields": true,
    "allowPass": false
  },
  "victoryCondition": "flag-or-combat",
  "deploymentOffset": 0,
  "shieldDefenseOnly": true,
  "drumShieldMoveBonus": 1,
  "centerArchers": true
};

// Frozen historical defaults keep old saves and earlier migration stages unchanged.
export const PREVIOUS_SCOUT_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":-1,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1},"shieldPromotion":{"aura":1,"damageBonus":9,"rangeBonus":2,"defenseBonus":9,"maxRange":3},"stats":{"shield":{"move":2,"damage":15,"range":1,"fortitude":15,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":9},"archer":{"move":2,"damage":8,"range":3,"fortitude":6,"aura":1,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":0,"rangeBonus":0,"defenseBonus":4},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":0,"rangeBonus":2,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false}};

export const PREVIOUS_CENTERLESS_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":-1,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1},"shieldPromotion":{"aura":1,"damageBonus":9,"rangeBonus":2,"defenseBonus":9,"maxRange":3,"allies":{"aura":1,"damageBonus":3,"defenseBonus":6,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":15,"range":1,"fortitude":15,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":6},"archer":{"move":2,"damage":8,"range":3,"fortitude":6,"aura":1,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":0,"rangeBonus":0,"defenseBonus":4},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0};

export const PREVIOUS_FORMATION_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":-1,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":9,"rangeBonus":2,"defenseBonus":9,"maxRange":3,"allies":{"aura":1,"damageBonus":3,"defenseBonus":6,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":15,"range":1,"fortitude":15,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":6},"archer":{"move":2,"damage":8,"range":3,"fortitude":6,"aura":1,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":0,"rangeBonus":0,"defenseBonus":4},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0};

export const PREVIOUS_SMALL_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":2,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":2,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":4,"range":1,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":1,"range":3,"fortitude":4,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":2,"aura":2,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":2,"aura":2,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":2,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0,"shieldDefenseOnly":true};

export const PREVIOUS_ARCHER_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":2,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":2,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":4,"range":1,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":4,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":2,"aura":2,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":2,"aura":2,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":2,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0,"shieldDefenseOnly":true};

export const PREVIOUS_SUPPORT_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":2,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":2,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":4,"range":1,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":4,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0,"shieldDefenseOnly":true};

export const PREVIOUS_MELEE_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":2,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":1,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":5,"range":2,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":4,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0,"shieldDefenseOnly":true};

export const PREVIOUS_FLAG_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":2,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":1,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":5,"range":2,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":4,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":3,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0,"shieldDefenseOnly":true};

// Frozen revision 15: identical deployment and combat stats, with the former defense cap.
export const PREVIOUS_ADJACENT_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":2,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":1,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":5,"range":1,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":4,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":3,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0,"shieldDefenseOnly":true};
export const PREVIOUS_UNCAPPED_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":-1,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":2},"shieldPromotion":{"aura":1,"damageBonus":1,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":5,"range":1,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":4,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":3,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"combat-units","deploymentOffset":0,"shieldDefenseOnly":true};
export const PREVIOUS_DRUM_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":-1,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":1,"rearShields":1},"shieldPromotion":{"aura":1,"damageBonus":1,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":5,"range":1,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":3,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":1,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":3,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"flag-or-combat","deploymentOffset":0,"shieldDefenseOnly":true,"drumShieldMoveBonus":1};
export const PREVIOUS_SMALL_ARMY_CONFIG = {"version":1,"geometry":"hex","size":5,"auraDefenseCap":-1,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1,"scoutLamps":1,"centralShields":1,"rearArchers":0,"rearShields":0,"rearSupportOffset":1},"shieldPromotion":{"aura":1,"damageBonus":1,"rangeBonus":2,"defenseBonus":1,"maxRange":3,"allies":{"aura":1,"damageBonus":1,"defenseBonus":1,"rangeBonus":1}},"stats":{"shield":{"move":1,"damage":5,"range":1,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"archer":{"move":2,"damage":2,"range":4,"fortitude":3,"aura":0,"damageBonus":0,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":1,"damageBonus":1,"rangeBonus":0,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":3,"damageBonus":0,"rangeBonus":0,"defenseBonus":1},"scoutLamp":{"move":2,"damage":0,"range":0,"fortitude":3,"aura":2,"damageBonus":0,"rangeBonus":1,"defenseBonus":0}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false},"victoryCondition":"flag-or-combat","deploymentOffset":0,"shieldDefenseOnly":true,"drumShieldMoveBonus":1};
export const BALANCE_REVISION = 23;
export const PREVIOUS_AREA_CONFIG = {"version":1,"geometry":"hex","size":4,"auraDefenseCap":-1,"army":{"groups":2,"shields":2,"archers":2,"attackLamps":1,"defenseLamps":1},"shieldPromotion":{"aura":1,"damageBonus":9,"rangeBonus":2,"defenseBonus":9,"maxRange":3},"stats":{"shield":{"move":2,"damage":15,"range":1,"fortitude":15,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":9},"archer":{"move":2,"damage":8,"range":3,"fortitude":6,"aura":1,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":2,"damageBonus":4,"rangeBonus":1,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":2}},"experiments":{"squareDiagonals":true,"lampShieldBlocking":true,"allyShotsPass":true,"aurasThroughShields":true,"allowPass":false}};
const PREVIOUS_STATS = {"shield": {"move": 1, "damage": 4, "range": 1, "fortitude": 4, "aura": 1, "damageBonus": 0, "rangeBonus": 0, "defenseBonus": 1}, "archer": {"move": 2, "damage": 2, "range": 4, "fortitude": 2, "aura": 0, "damageBonus": 0, "rangeBonus": 0, "defenseBonus": 0}, "attackLamp": {"move": 2, "damage": 0, "range": 0, "fortitude": 3, "aura": 2, "damageBonus": 2, "rangeBonus": 1, "defenseBonus": 0}, "defenseLamp": {"move": 2, "damage": 0, "range": 0, "fortitude": 3, "aura": 2, "damageBonus": 0, "rangeBonus": 0, "defenseBonus": 1}};
const PREVIOUS_PROMOTION = {"aura": 1, "damageBonus": 1, "rangeBonus": 1, "defenseBonus": 1, "maxRange": 2};
// Upgrade the previous defaults once; explicit imports and later settings keep their values.
const PREVIOUS_RAY_STATS = {"shield":{"move":2,"damage":15,"range":1,"fortitude":15,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":9},"archer":{"move":2,"damage":8,"range":3,"fortitude":6,"aura":1,"damageBonus":4,"rangeBonus":0,"defenseBonus":0},"attackLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":3,"damageBonus":4,"rangeBonus":1,"defenseBonus":0},"defenseLamp":{"move":2,"damage":0,"range":0,"fortitude":5,"aura":1,"damageBonus":0,"rangeBonus":0,"defenseBonus":2}};
const PREVIOUS_RAY_PROMOTION = {"aura":1,"damageBonus":9,"rangeBonus":2,"defenseBonus":9,"maxRange":3};
const SOLID_AURA_CHANGES = {"attackLamp":{"aura":2}};
export function updateSavedBalance(config, revision) {
  const next = JSON.parse(JSON.stringify(config));
  if ((revision ?? 0) >= BALANCE_REVISION) return next;
  // Upgrade only the complete preceding standard preset; custom and imported rules stay intact.
  if (revision === 22 && sameSettings(config, { ...DEFAULT_CONFIG, archerEdgeDamageBonus: 2 })) next.archerEdgeDamageBonus = 3;
  // Arm only the existing local13 commander's former 0/0 profile. Preserve
  // every other stat and the saved position; explicit custom attack stays put.
  const current13 = { groups: 2, shields: 2, archers: 2, attackLamps: 1, defenseLamps: 1, scoutLamps: 1, centralShields: 1, rearArchers: 0, rearShields: 0, horns: 1 };
  const current13Army = Object.entries(current13).every(([field, value]) => next.army?.[field] === value);
  const commanderArmed = revision === 20 && current13Army && next.stats.scoutLamp?.damage === 0 && next.stats.scoutLamp?.range === 0;
  if (commanderArmed) {
    next.stats.scoutLamp.damage = 3;
    next.stats.scoutLamp.range = 1;
  }
  if ((revision === 21 || commanderArmed) && current13Army && next.stats.scoutLamp?.damage === 3 && next.stats.scoutLamp?.range === 1) {
    next.stats.scoutLamp.range = 2;
  }
  if ((revision ?? 0) < 1) {
    if (next.stats.shield.aura === 0 && next.stats.shield.defenseBonus === 0) {
      next.stats.shield.aura = 1;
      next.stats.shield.defenseBonus = 1;
    }
    if (next.stats.attackLamp.move === 1) next.stats.attackLamp.move = 2;
  }
  if ((revision ?? 0) < 2 && next.stats.archer.damage === 1) next.stats.archer.damage = 2;
  if ((revision ?? 0) < 3) {
    if (next.stats.attackLamp.damage === 2) next.stats.attackLamp.damage = 0;
    if (next.stats.attackLamp.range === 3) next.stats.attackLamp.range = 0;
    if (next.stats.attackLamp.damageBonus === 1) next.stats.attackLamp.damageBonus = 2;
  }
  // Integer damage > old fortitude is equivalent to damage >= old fortitude + 1.
  // Only migrate historical defaults; explicit imports and other custom values stay intact.
  if ((revision ?? 0) < 4) {
    const previousFortitude = { shield: 3, archer: 1, attackLamp: 2, defenseLamp: 2 };
    for (const [type, value] of Object.entries(previousFortitude)) {
      if (next.stats[type].fortitude === value) next.stats[type].fortitude = value + 1;
    }
  }
  // Replace only the complete previous combat profile; keep custom settings and layout.
  if ((revision ?? 0) < 5 &&
      Object.entries(PREVIOUS_STATS).every(([type, fields]) => Object.entries(fields).every(([field, value]) => next.stats[type][field] === value)) &&
      Object.entries(PREVIOUS_PROMOTION).every(([field, value]) => next.shieldPromotion?.[field] === value)) {
    next.stats = JSON.parse(JSON.stringify(PREVIOUS_AREA_CONFIG.stats));
    next.shieldPromotion = JSON.parse(JSON.stringify(PREVIOUS_SCOUT_CONFIG.shieldPromotion));
  }
  // Adopt the solid-aura balance only for the complete former standard combat profile.
  if ((revision ?? 0) < 6 &&
      Object.entries(PREVIOUS_RAY_STATS).every(([type, fields]) => Object.entries(fields).every(([field, value]) => next.stats[type][field] === value)) &&
      Object.entries(PREVIOUS_RAY_PROMOTION).every(([field, value]) => next.shieldPromotion?.[field] === value)) {
    for (const [type, fields] of Object.entries(SOLID_AURA_CHANGES)) Object.assign(next.stats[type], fields);
  }
  const scoutPreset = (revision ?? 0) < 7 ? upgradeScoutFieldPreset(next) : next;
  const selectedPreset = (revision ?? 0) < 8 ? upgradeSelectedBalancePreset(scoutPreset) : scoutPreset;
  const formationPreset = (revision ?? 0) < 9 && sameSettings(selectedPreset, PREVIOUS_CENTERLESS_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_FORMATION_CONFIG)) : selectedPreset;
  const smallPreset = (revision ?? 0) < 10 && sameSettings(formationPreset, PREVIOUS_FORMATION_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_SMALL_CONFIG)) : formationPreset;
  const archerPreset = (revision ?? 0) < 11 && sameSettings(smallPreset, PREVIOUS_SMALL_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_ARCHER_CONFIG)) : smallPreset;
  const supportPreset = (revision ?? 0) < 12 && sameSettings(archerPreset, PREVIOUS_ARCHER_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_SUPPORT_CONFIG)) : archerPreset;
  const meleePreset = (revision ?? 0) < 13 && sameSettings(supportPreset, PREVIOUS_SUPPORT_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_MELEE_CONFIG)) : supportPreset;
  const flagPreset = (revision ?? 0) < 14 && sameSettings(meleePreset, PREVIOUS_MELEE_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_FLAG_CONFIG)) : meleePreset;
  const adjacentPreset = (revision ?? 0) < 15 && sameSettings(flagPreset, PREVIOUS_FLAG_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_ADJACENT_CONFIG)) : flagPreset;
  const uncappedPreset = (revision ?? 0) < 16 && sameSettings(adjacentPreset, PREVIOUS_ADJACENT_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_UNCAPPED_CONFIG)) : adjacentPreset;
  const drumPreset = (revision ?? 0) < 17 && sameSettings(uncappedPreset, PREVIOUS_UNCAPPED_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_DRUM_CONFIG)) : uncappedPreset;
  const smallArmyPreset = (revision ?? 0) < 18 && sameSettings(drumPreset, PREVIOUS_DRUM_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_SMALL_ARMY_CONFIG)) : drumPreset;
  return (revision ?? 0) < 19 && sameSettings(smallArmyPreset, PREVIOUS_SMALL_ARMY_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_LOCAL_CONFIG)) : smallArmyPreset;
}

function sameSettings(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => sameSettings(a[key], b[key]));
}
export function upgradeScoutFieldPreset(config) {
  const next = JSON.parse(JSON.stringify(config)), legacy = JSON.parse(JSON.stringify(config));
  if ((legacy.army?.scoutLamps ?? 0) !== 0) return next;
  delete legacy.army.scoutLamps;
  if (legacy.stats.scoutLamp && !sameSettings(legacy.stats.scoutLamp, PREVIOUS_SCOUT_CONFIG.stats.scoutLamp)) return next;
  delete legacy.stats.scoutLamp;
  return sameSettings(legacy, PREVIOUS_AREA_CONFIG) ? JSON.parse(JSON.stringify(PREVIOUS_SCOUT_CONFIG)) : next;
}

// Only the complete previous standard preset adopts the selected balance.
// Explicit rule fields, imports and custom values remain as supplied.
export function upgradeSelectedBalancePreset(config) {
  return JSON.parse(JSON.stringify(sameSettings(config, PREVIOUS_SCOUT_CONFIG) ? PREVIOUS_LOCAL_CONFIG : config));
}
