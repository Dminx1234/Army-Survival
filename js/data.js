// js/data.js
const UNIT_DEFS = {
    warrior: {name:'Warrior', emoji:'⚔️', cls:'warrior-spr', hp:90, atk:12, speed:1.4, range:2000, aspd:800, cost:25, type:'melee', movement:'global', desc:'Hunts across the whole map.', minWave:1},
    archer: {name:'Archer', emoji:'🏹', cls:'archer-spr', hp:40, atk:16, speed:0, range:220, aspd:900, cost:45, type:'ranged', movement:'stationary', desc:'Stationary ranged tower.', minWave:1},
    knight: {name:'Knight', emoji:'🛡️', cls:'knight-spr', hp:160, atk:8, speed:1.0, range:120, aspd:1100, cost:40, type:'melee', movement:'leash', desc:'Defends spawn. Taunts enemies every 3s.', minWave:3},
    sniper: {name:'Sniper', emoji:'🎯', cls:'sniper-spr', hp:30, atk:55, speed:0, range:420, aspd:2200, cost:90, type:'ranged', movement:'stationary', desc:'Long-range heavy damage.', minWave:4},
    healer: {name:'Healer', emoji:'💚', cls:'healer-spr', hp:60, atk:0, speed:0, range:180, aspd:1500, cost:65, type:'support', movement:'stationary', healAmt:20, desc:'Heals allies in range.', minWave:4},
    frost: {name:'Frost Mage', emoji:'❄️', cls:'frost-spr', hp:40, atk:12, speed:0, range:240, aspd:1400, cost:75, type:'ranged', movement:'stationary', isFrost:true, desc:'Slows enemies.', minWave:5},
    fire: {name:'Fire Mage', emoji:'🔥', cls:'fire-spr', hp:40, atk:20, speed:0, range:260, aspd:1500, cost:85, type:'ranged', movement:'stationary', isFire:true, desc:'Applies burn Damage over Time.', minWave:5},
    lightning: {name:'Lightning Mage', emoji:'⚡', cls:'lightning-spr', hp:35, atk:18, speed:0, range:240, aspd:1400, cost:80, type:'ranged', movement:'stationary', isLightning:true, desc:'Arcs damage to ALL enemies in range.', minWave:6},
    commander:{name:'Commander',emoji:'🚩', cls:'commander-spr', hp:120, atk:0, speed:0, range:150, aspd:1000, cost:110, type:'aura', movement:'stationary', desc:'Buffs ATK and ASPD of nearby towers.', minWave:7},
    gardener: {name:'Gardener', emoji:'⛏️', cls:'gardener-spr', hp:65, atk:10, speed:0, range:180, aspd:2200, cost:70, type:'spawner', movement:'stationary', desc:'Spawns vines that slow and damage enemies.', minWave:7},
    beastmaster:{name:'Beastmaster',emoji:'🪖', cls:'beastmaster-spr', hp:160, atk:28, speed:0.4, range:30, aspd:1100, cost:70, type:'melee', movement:'global', detectionRange:250, desc:'Slow but powerful. Sends dog to taunt enemies.', lastTarget:null, minWave:8},
    necromancer: {name:'Necromancer', emoji:'🧟', cls:'necro-spr', hp:80, atk:0, speed:0, range:300, aspd:3000, cost:100, type:'spawner', movement:'stationary', desc:'Summons skeleton minions.', minWave:9},
    skeleton: {name:'Skeleton', emoji:'💀', cls:'skeleton-spr', hp:45, atk:14, speed:1.4, range:300, aspd:900, cost:0, type:'melee', movement:'leash', desc:'Undead minion.', hidden: true}
  };
  
  const ENEMY_TYPES = {
    goblin:{name:'Goblin',emoji:'👺',cls:'goblin-spr',hpMult:1},
    orc:{name:'Orc',emoji:'👹',cls:'orc-spr',hpMult:1.5,atkMult:1.2,goldBonus:3,minWave:4},
    troll:{name:'Troll',emoji:'🧌',cls:'troll-spr',hpMult:2.4,atkMult:1.1,goldBonus:6,minWave:9},
    demon:{name:'Demon',emoji:'😈',cls:'demon-spr',hpMult:1.8,atkMult:1.6,speedMult:1.3,goldBonus:10,minWave:15},
    dragon:{name:'Dragon',emoji:'🐉',cls:'dragon-spr',hpMult:3.5,atkMult:1.5,goldBonus:20,minWave:25}
  };
  
  const HP_SCALE = 1.18, ATK_SCALE = 1.15, SPD_SCALE = 1.02;
  const WAVE_ENEMY_BASE = 5, ENEMY_SPAWN_INTERVAL_MIN = 300;
  
  // Global Game State
  let G = null;
  
  function freshState() {
    return {
      gold: 150, wave: 1, playerHP: 20, playerMaxHP: 20, gameOver: false,
      uList: [], eList: [], pList: [], auras: [],
      state: 'prep', // 'prep' or 'playing'
      totalInWave: 5, spawnedCount: 0,
      lastTick: Date.now(), spawnAccum: 0, tickMs: 32,
      placementKey: null, selectedUnit: null, unitIdCounter: 0,
      // Collective XP system per unit type
      xpBuckets: {}, // { warrior: {xp: 0, level: 1}, knight: {...}, etc }
    };
  }
  
  function bfW(){return document.getElementById('battlefield').clientWidth;}
  function bfH(){return document.getElementById('battlefield').clientHeight;}