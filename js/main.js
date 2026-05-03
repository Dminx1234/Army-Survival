// js/main.js
const ghost = document.getElementById('placement-ghost');
const sRing = document.getElementById('selected-ring');

document.getElementById('battlefield').addEventListener('mousemove', e => {
    if (!G || G.gameOver) return;
    const rect = document.getElementById('battlefield').getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    
    if (G.placementKey) {
        const d = UNIT_DEFS[G.placementKey];
        ghost.style.left = x+'px'; ghost.style.top = y+'px';
        const r = d.movement==='global' ? 40 : d.range;
        ghost.style.width = (r*2)+'px'; ghost.style.height = (r*2)+'px';
        ghost.style.display = 'block';
    } else {
        ghost.style.display = 'none';
    }
});

document.getElementById('battlefield').addEventListener('click', e => {
    if (!G || G.gameOver) return;
    if (G.placementKey) {
        const d = UNIT_DEFS[G.placementKey];
        if (G.gold >= d.cost) {
            const rect = document.getElementById('battlefield').getBoundingClientRect();
            spawnUnit(G.placementKey, e.clientX - rect.left, e.clientY - rect.top);
            renderShop();
        } else {
            G.placementKey = null; renderShop(); ghost.style.display = 'none';
        }
        return;
    }
    if(e.target.id === 'battlefield' || e.target.id === 'health-cube') selectUnit(null);
});

window.addEventListener('keydown', e => { if(e.key === 'Escape') { G.placementKey=null; selectUnit(null); renderShop(); ghost.style.display='none'; } });
document.getElementById('battlefield').addEventListener('contextmenu', e => { e.preventDefault(); G.placementKey=null; selectUnit(null); renderShop(); ghost.style.display='none'; });

function forceNextWave() {
    if(!G || G.gameOver || G.state === 'playing') return;
    G.state = 'playing';
    G.totalInWave = Math.floor(WAVE_ENEMY_BASE + G.wave * 2.5);
    G.spawnedCount = 0; G.spawnAccum = 0;
    
    const ann = document.getElementById('wave-announce');
    ann.textContent = 'WAVE ' + G.wave;
    ann.classList.remove('show'); void ann.offsetWidth; ann.classList.add('show');
    updateHUD();
}

function processWaveSpawning() {
    if (G.state !== 'playing' || G.spawnedCount >= G.totalInWave) return;
    const interval = Math.max(ENEMY_SPAWN_INTERVAL_MIN, 1300 - G.wave*20);
    G.spawnAccum += G.tickMs;
    
    while (G.spawnAccum >= interval && G.spawnedCount < G.totalInWave) {
        G.spawnAccum -= interval; spawnEnemy(); G.spawnedCount++;
    }
    document.getElementById('wave-bar').style.width = Math.min(100,(G.spawnedCount/G.totalInWave)*100)+'%';
}

function checkWaveComplete() {
    if (G.state !== 'playing' || G.spawnedCount < G.totalInWave) return;
    const aliveEnemies = G.eList.filter(e=>e.alive);
    
    if (aliveEnemies.length === 0) {
        G.state = 'prep';
        G.gold += 15 + Math.floor(G.wave * 4);
        G.playerHP = Math.min(G.playerMaxHP, G.playerHP + 3);
        
        const ann = document.getElementById('wave-announce');
        ann.textContent = 'WAVE ' + G.wave + ' CLEARED!'; 
        ann.classList.remove('show'); void ann.offsetWidth; ann.classList.add('show');
        
        G.wave++; updateHUD();

        setTimeout(() => {
            if (G.gameOver) return;
            if(document.getElementById('auto-wave').checked) forceNextWave();
        }, 3000);
    }
}

function tick() {
    if (G.gameOver) return;
    const now = Date.now();
    const dt = Math.min(now - G.lastTick, 100);
    G.lastTick = now;
    const ticks = Math.max(1, Math.floor(dt / G.tickMs));

    for (let t=0;t<ticks;t++) {
        processWaveSpawning();
        
        for(let u of G.uList) { u.buffMult = 1.0; u.el.classList.remove('is-buffed'); }
        const commanders = G.uList.filter(u => u.type === 'aura' && u.alive);
        for(let c of commanders) {
            const strength = 1.2 + (0.05 * c.level); 
            for(let u of G.uList) {
                if(!u.alive || u === c) continue;
                if(Math.hypot(u.x - c.x, u.y - c.y) <= c.range) { u.buffMult = Math.max(u.buffMult, strength); u.el.classList.add('is-buffed'); }
            }
        }

        updateUnits(now, dt);
        updateEnemies(now, dt);
        updateProjectiles(dt);
        checkWaveComplete();
    }

    if(G.selectedUnit && G.selectedUnit.alive) { sRing.style.left = G.selectedUnit.x+'px'; sRing.style.top = G.selectedUnit.y+'px'; } 
    else if(G.selectedUnit && !G.selectedUnit.alive) selectUnit(null);

    if (now % 64 < 2) {
        G.eList = G.eList.filter(e => { if(!e.alive){e.el.remove();return false;} return true; });
        G.uList = G.uList.filter(u => { 
            if(!u.alive){
                u.el.remove(); 
                if(u.auraEl) u.auraEl.remove(); 
                // Clean up Gardener vines when unit dies
                if (u.vines) {
                    for (let vine of u.vines) {
                        if (vine && vine.el && vine.el.parentNode) vine.el.remove();
                    }
                }
                // Clean up Beastmaster dog when unit dies
                if (u.dog && u.dog.alive !== false) {
                    if (u.dog.el && u.dog.el.parentNode) u.dog.el.remove();
                }
                return false; 
            } 
            return true; 
        });
        G.pList = G.pList.filter(p => { if(!p.alive){p.el.remove();return false;} return true; });
    }
    requestAnimationFrame(tick);
}

function dealDamageToEnemy(enemy, dmg, attacker, isBurn = false) {
    if (!enemy.alive) return; // FIXES MULTI-KILL GOLD BUG FROM OVERLAPPING UNITS

    enemy.hp -= dmg;
    const isCrit = !isBurn && Math.random() < .08;
    if (isCrit) dmg = Math.floor(dmg * 1.8); 
    
    const pct = Math.max(0, enemy.hp/enemy.maxHP*100);
    enemy.el.querySelector('.hp-fill').style.width=pct+'%';
    enemy.el.querySelector('.hp-fill').style.background = pct>60?'#e74c3c':pct>30?'#e67e22':'#c0392b';
    
    if(isBurn) showDmgNum(enemy.x, enemy.y-25, '-'+Math.floor(dmg), false, false, true);
    else showDmgNum(enemy.x, enemy.y-25, '-'+Math.floor(dmg), false, isCrit);

    if (enemy.hp <= 0) {
        enemy.alive = false; 
        G.gold += enemy.goldReward; 
        spawnParticles(enemy.x, enemy.y, '#e74c3c', 6);
        
        // Collective XP bucket system
        let xpEarner = attacker;
        if (attacker && attacker.isMinion) xpEarner = attacker.owner;
        
        if (xpEarner && xpEarner.alive && !xpEarner.isMinion && xpEarner.key) {
            const key = xpEarner.key;
            if (!G.xpBuckets[key]) G.xpBuckets[key] = { xp: 0, level: 1 };
            
            G.xpBuckets[key].xp += enemy.goldReward;
            checkAndLevelUpType(key);
        }

        updateHUD(); renderShop();
    }
}

function dealDamageToUnit(u, dmg) {
    u.hp -= dmg; setUnitHP(u);
    if (u.hp <= 0) { u.alive = false; spawnParticles(u.x, u.y, '#bdc3c7', 6); if(G.selectedUnit === u) selectUnit(null); }
    if(G.selectedUnit === u) updateSelectedPanel();
}

function setUnitHP(u) {
    const pct = Math.max(0, u.hp/u.maxHP*100);
    u.el.querySelector('.hp-fill').style.width=pct+'%';
    u.el.querySelector('.hp-fill').style.background = pct>60?'#2ecc71':pct>30?'#f39c12':'#e74c3c';
}

function doGameOver() {
    G.gameOver = true;
    document.getElementById('final-wave').textContent = G.wave;
    document.getElementById('game-over-overlay').classList.add('show');
}

window.startGame = function() {
    document.getElementById('start-screen').style.display='none';
    document.getElementById('game-container').classList.add('active');
    G = freshState();
    document.querySelectorAll('.entity,.particle,.dmg-num,.projectile,.aoe-heal,.commander-aura,.lightning-arc,.vine-entity,.dog-entity').forEach(e=>e.remove());
    document.getElementById('game-over-overlay').classList.remove('show');
    selectUnit(null); updateHUD(); renderShop(); 
    requestAnimationFrame(tick);
};

window.togglePlacement = function(key) {
    if(G.gameOver || G.gold < UNIT_DEFS[key].cost) return;
    selectUnit(null); G.placementKey = G.placementKey === key ? null : key; renderShop();
};

// Collective level up function for XP system (replaces individual levelUpUnit)
function checkAndLevelUpType(key) {
    const bucket = G.xpBuckets[key];
    if (!bucket) return;
    
    const maxXp = getLevelXpRequirement(bucket.level);
    while (bucket.xp >= maxXp) {
        bucket.xp -= maxXp;
        bucket.level++;
        
        // Apply level up to all existing units of this type
        for (const u of G.uList) {
            if (!u.alive || u.key !== key) continue;
            
            const d = UNIT_DEFS[key];
            const hpGain = u.maxHP > 100 ? 35 : 15;
            const atkGain = u.type === 'ranged' ? 6 : (u.atk > 40 ? 12 : 3);
            
            u.level++;
            u.maxHP += hpGain; u.hp += Math.min(hpGain, u.maxHP - u.hp); // Heal the gain amount
            if(u.type!=='aura' && u.type!=='support' && u.type!=='spawner') u.atk += atkGain;
            if(u.type==='support') u.healAmt += 4;
            u.aspd = Math.max(200, u.aspd - 30);
            if(u.type==='aura' && u.auraEl) { u.range += 5; u.auraEl.style.width = (u.range*2)+'px'; u.auraEl.style.height = (u.range*2)+'px'; }
            
            // Update visual badge
            u.badge.textContent = `Lv.${u.level}`;
            setUnitHP(u);
        }
        
        spawnParticles(bfW()/2, bfH()/2, '#f1c40f', 20); // Big celebration effect
    }
    
    renderShop();
}

// Gold upgrade function for collective system
window.upgradeType = function(key) {
    const bucket = G.xpBuckets[key];
    if (!bucket || !G.gameOver === false) return;
    
    const d = UNIT_DEFS[key];
    const goldUpgradeCost = Math.floor(d.cost * 1.4 * Math.pow(1.5, bucket.level - 1));
    
    if (G.gold < goldUpgradeCost) return;
    
    G.gold -= goldUpgradeCost;
    bucket.level++;
    
    // Apply level up to all existing units of this type
    for (const u of G.uList) {
        if (!u.alive || u.key !== key) continue;
        
        const hpGain = u.maxHP > 100 ? 35 : 15;
        const atkGain = u.type === 'ranged' ? 6 : (u.atk > 40 ? 12 : 3);
        
        u.level++;
        u.maxHP += hpGain; u.hp += Math.min(hpGain, u.maxHP - u.hp);
        if(u.type!=='aura' && u.type!=='support' && u.type!=='spawner') u.atk += atkGain;
        if(u.type==='support') u.healAmt += 4;
        u.aspd = Math.max(200, u.aspd - 30);
        if(u.type==='aura' && u.auraEl) { u.range += 5; u.auraEl.style.width = (u.range*2)+'px'; u.auraEl.style.height = (u.range*2)+'px'; }
        
        u.badge.textContent = `Lv.${u.level}`;
        setUnitHP(u);
    }
    
    spawnParticles(bfW()/2, bfH()/2, '#2980b9', 15);
    updateHUD(); renderShop();
};

// Keep sellSelected but remove upgradeSelected (replaced by gold upgrades in shop)
window.sellSelected = function() {
    const u = G.selectedUnit;
    if(!u || !u.alive) return;
    
    // Sell returns based on current level
    const d = UNIT_DEFS[u.key];
    const sellValue = Math.floor(d.cost * 0.4 * u.level);
    G.gold += sellValue;
    spawnParticles(u.x, u.y, '#f39c12', 6);
    
    // Kill associated minions
    if (u.minions) u.minions.forEach(m => m.alive = false);
    if (u.dog && u.dog.alive !== undefined) { /* dog cleanup handled elsewhere */ }
    
    u.alive = false; selectUnit(null); updateHUD(); renderShop();
};