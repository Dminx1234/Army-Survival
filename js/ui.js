// js/ui.js
const bf = document.getElementById('battlefield');

function makeEntityEl(cls) {
    const el = document.createElement('div');
    el.className = 'entity '+cls;
    el.innerHTML = '<div class="sprite-wrap"><div class="buff-tag">⚔️</div><div class="sprite"></div><div class="hp-bar-wrap"><div class="hp-fill"></div></div></div>';
    return el;
}

function spawnUnitRaw(key, sx, sy) {
    const d = UNIT_DEFS[key];
    G.unitIdCounter++;

    // Initialize XP bucket for this unit type if not exists
    if (!G.xpBuckets[key]) {
        G.xpBuckets[key] = { xp: 0, level: 1 };
    }
    
    const currentLevel = G.xpBuckets[key].level;

    const el = makeEntityEl('unit');
    el.querySelector('.sprite').className = 'sprite '+d.cls;
    el.querySelector('.sprite').textContent = d.emoji;
    const badge = document.createElement('span'); badge.className='level-badge'; badge.textContent=`Lv.${currentLevel}`;
    el.appendChild(badge);

    el.style.left = sx+'px'; el.style.top = sy+'px';
    bf.appendChild(el);

    let auraEl = null;
    if(d.type === 'aura') {
        auraEl = document.createElement('div'); auraEl.className = 'commander-aura';
        auraEl.style.width = (d.range*2)+'px'; auraEl.style.height = (d.range*2)+'px';
        auraEl.style.left = sx+'px'; auraEl.style.top = sy+'px'; bf.appendChild(auraEl);
    }

    const u = {
        id: G.unitIdCounter, el, auraEl, spriteWrap: el.querySelector('.sprite-wrap'), badge, key, level: currentLevel,
        maxHP: d.hp, hp: d.hp, atk: d.atk, speed: d.speed, range: d.range, aspd: d.aspd, healAmt: d.healAmt, 
        spawnX: sx, spawnY: sy, x: sx, y: sy, alive: true, lastAtk: 0, 
        type: d.type, movement: d.movement, isFrost: d.isFrost, isLightning: d.isLightning, isFire: d.isFire,
        buffMult: 1.0, minions: []
    };
    
    el.addEventListener('click', (e) => { e.stopPropagation(); if(!G.placementKey) selectUnit(u); });
    G.uList.push(u);
    return u;
}

function spawnUnit(key, sx, sy) {
    const d = UNIT_DEFS[key];
    G.gold -= d.cost;
    spawnUnitRaw(key, sx, sy);
    updateHUD();
}

function showDmgNum(x,y,text,isHeal,forceCrit=false, isBurn=false) {
    const el = document.createElement('div');
    let cls = 'dmg-num';
    if(isHeal) cls+=' heal-num';
    if(!isHeal&&forceCrit) cls+=' crit-num';
    if(isBurn) cls+=' burn-num';
    el.className = cls;
    el.textContent = text; el.style.left=x+'px'; el.style.top=y+'px';
    bf.appendChild(el); setTimeout(()=>el.remove(),700);
}

function spawnParticles(x,y,color,n) {
    for (let i=0;i<n;i++){
        const p = document.createElement('div'); p.className='particle';
        const sz=3+Math.random()*4; p.style.width=sz+'px';p.style.height=sz+'px'; p.style.background=color;
        const dx=(Math.random()-.5)*70, dy=(Math.random()-.5)*70-20;
        p.style.setProperty('--dx',dx+'px');p.style.setProperty('--dy',dy+'px');
        p.style.left=x+'px';p.style.top=y+'px';
        bf.appendChild(p); setTimeout(()=>p.remove(),450);
    }
}

function updateHUD() {
    document.getElementById('gold-val').textContent = Math.floor(G.gold);
    document.getElementById('wave-val').textContent = G.wave;
    const hpPct = G.playerHP / G.playerMaxHP;
    const hpEl = document.getElementById('hp-stat');
    hpEl.style.color = hpPct<=.3?'#e74c3c':hpPct<=.6?'#f39c12':'#e0e0e0';
    document.getElementById('hp-val').textContent = Math.max(0,G.playerHP)+'/'+G.playerMaxHP;
    
    const btnNext = document.getElementById('btn-next-wave');
    btnNext.disabled = G.state === 'playing';

    if(G.selectedUnit) updateSelectedPanel();
}

function renderShop() {
    const area = document.getElementById('scroll-area');
    let html = '';
    for (const [key, d] of Object.entries(UNIT_DEFS)) {
        if (d.hidden) continue; // Don't show minions in the shop directly
        
        // Check unlock status based on wave
        const isUnlocked = G.wave >= (d.minWave || 1);
        
        // Get collective XP/level data for this unit type
        const bucket = G.xpBuckets[key];
        const level = bucket ? bucket.level : 1;
        const xp = bucket ? bucket.xp : 0;
        const maxXp = getLevelXpRequirement(level);
        
        // Calculate upgrade cost (gold alternative)
        const goldUpgradeCost = Math.floor(d.cost * 1.4 * Math.pow(1.5, level - 1));
        const canBuy = G.gold >= d.cost && !G.gameOver && isUnlocked;
        const isSel = G.placementKey === key;
        
        // Show key stats based on unit type (use actual placed units' current stats if available)
        let statText = '';
        const placedUnitsOfThisType = G.uList.filter(u => u.alive && u.key === key);
        const avgStats = placedUnitsOfThisType.length > 0 ? {
            hp: Math.floor(placedUnitsOfThisType.reduce((sum, u) => sum + u.maxHP, 0) / placedUnitsOfThisType.length),
            atk: Math.floor(placedUnitsOfThisType.reduce((sum, u) => sum + u.atk, 0) / placedUnitsOfThisType.length),
        } : { hp: d.hp, atk: d.atk };
        
        if (d.type === 'ranged' || d.type === 'aura') {
            const range = placedUnitsOfThisType.length > 0 ? Math.floor(placedUnitsOfThisType.reduce((sum, u) => sum + u.range, 0) / placedUnitsOfThisType.length) : d.range;
            statText = `HP:${avgStats.hp} ATK:${avgStats.atk} RNG:${range}`;
        } else if (d.type === 'support') {
            const healAmt = placedUnitsOfThisType.length > 0 ? Math.floor(placedUnitsOfThisType.reduce((sum, u) => sum + (u.healAmt||0), 0) / placedUnitsOfThisType.length) : (d.healAmt||0);
            statText = `HP:${avgStats.hp} Heal:${healAmt}`;
        } else if (d.type === 'spawner' && key === 'gardener') {
            statText = `HP:${avgStats.hp} Vines:6`;
        } else if (d.type === 'spawner' && key === 'beastmaster') {
            statText = `HP:${avgStats.hp} ATK:${avgStats.atk}`;
        } else {
            const speed = placedUnitsOfThisType.length > 0 ? (placedUnitsOfThisType[0].speed || d.speed) : d.speed;
            statText = `HP:${avgStats.hp} ATK:${avgStats.atk} SPD:${speed}`;
        }
        
        // Locked class applies if not yet unlocked OR can't afford
        const lockedClass = (!isUnlocked || !canBuy) ? 'locked' : '';
        
        html += `<div class="shop-card ${lockedClass} ${isSel?'selected':''}" onclick="${isUnlocked?`togglePlacement('${key}')`:''}">`;
        
        // Header row: name + level/unlock info
        if (isUnlocked) {
            html += `<div class="sc-header"><span class="sc-name">${d.emoji} ${d.name}</span><span class="sc-level">Lv.${level}</span></div>`;
        } else {
            html += `<div class="sc-header"><span class="sc-name" style="opacity:.5">🔒 ${d.name}</span><span class="sc-unlock-info">Unlocks Wave ${d.minWave}</span></div>`;
        }
        
        // Stats row (only show if unlocked)
        if (isUnlocked) {
            html += `<div class="sc-stats">${statText}</div>`;
            html += `<div class="sc-desc">${d.desc}</div>`;
            // XP bar
            const xpPct = Math.min(100, (xp / maxXp) * 100);
            html += `<div class="sc-xp-wrap"><div class="sc-xp-bar" style="width:${xpPct}%"></div></div>`;
            html += `<div class="sc-xp-text">${xp}/${maxXp} XP</div>`;
            // Bottom row: buy cost + upgrade button
            html += `<div class="sc-bottom">`;
            html += `<span class="sc-buy-cost">💰 ${d.cost}</span>`;
            const canUpgrade = G.gold >= goldUpgradeCost && !G.gameOver;
            html += `<button class="sc-up-btn" onclick="event.stopPropagation();upgradeType('${key}')" ${canUpgrade?'':'disabled'}>Up (💰${goldUpgradeCost})</button>`;
            html += `</div></div>`;
        } else {
            // Locked card shows minimal info
            html += `<div class="sc-locked-msg">🔒 Unlocks at Wave ${d.minWave}</div>`;
        }
    }
    area.innerHTML = html;
}

function getLevelXpRequirement(level) {
    // Harder scaling: base 25 * (1.3 ^ level)
    return Math.floor(25 * Math.pow(1.3, level - 1));
}

function selectUnit(u) {
    G.selectedUnit = u;
    const pnl = document.getElementById('selected-unit-panel');
    const sRing = document.getElementById('selected-ring');
    if(!u) {
        pnl.classList.remove('active'); sRing.style.display = 'none';
    } else {
        G.placementKey = null; 
        pnl.classList.add('active');
        sRing.style.display = 'block';
        const r = u.movement==='global' ? 40 : u.range;
        sRing.style.width = (r*2)+'px'; sRing.style.height = (r*2)+'px';
        updateSelectedPanel(); renderShop();
    }
}

function updateSelectedPanel() {
    const u = G.selectedUnit;
    if(!u || !u.alive) return;
    const d = UNIT_DEFS[u.key];
    
    // Show collective level from XP bucket
    const bucket = G.xpBuckets[u.key];
    const colLevel = bucket ? bucket.level : 1;
    const colXp = bucket ? bucket.xp : 0;
    const maxXp = getLevelXpRequirement(colLevel);
    
    document.getElementById('su-name').textContent = `${d.emoji} ${d.name} Lv.${colLevel}`;
    document.getElementById('su-role').textContent = u.type.toUpperCase();
    
    document.getElementById('su-hp').innerHTML = `❤️ ${Math.floor(u.hp)}/${Math.floor(u.maxHP)} <span class="base-stat">(Base: ${d.hp})</span>`;
    
    let atkStr = `⚔️ ${Math.floor(u.atk)} <span class="base-stat">(Base: ${d.atk})</span>`;
    if(u.type==='aura') atkStr = `Buff: +${Math.floor((1.2+(0.05*colLevel)-1)*100)}%`;
    else if(u.type==='support') atkStr = `Heal: ${Math.floor(u.healAmt)} <span class="base-stat">(Base: ${d.healAmt})</span>`;
    else if(u.type==='spawner') {
        if (u.key === 'gardener') {
            const activeVines = u.vines ? u.vines.filter(v => v.active).length : 0;
            atkStr = `Vines: ${activeVines}/6`;
        } else {
            atkStr = `Minions: ${u.minions.length}/${3 + Math.floor(colLevel / 2)}`;
        }
    }
    else if(u.type==='melee' && u.key === 'beastmaster') {
        const dogStatus = u.dog && u.dog.alive ? `🐕 Active (${Math.floor(u.dog.hp)}/${u.dog.maxHP})` : '🐕 Waiting for target';
        atkStr = `Dog: ${dogStatus}`;
    }
    document.getElementById('su-atk').innerHTML = atkStr;
    
    document.getElementById('su-aspd').innerHTML = `⏱️ ${(u.aspd/1000).toFixed(1)}s <span class="base-stat">(Base: ${(d.aspd/1000).toFixed(1)}s)</span>`;
    document.getElementById('su-range').innerHTML = `🎯 ${u.range} <span class="base-stat">(Base: ${d.range})</span>`;
    
    // Show collective XP progress instead of individual
    const xpPct = Math.min(100, (colXp / maxXp) * 100);
    document.getElementById('su-xp').innerHTML = `⭐ <div style="width:60px;height:4px;background:#333;border-radius:2px;overflow:hidden;display:inline-block;vertical-align:middle;"><div style="height:100%;width:${xpPct}%;background:#3498db;"></div></div> ${colXp}/${maxXp}`;
    
    // Update buttons - sell only, upgrades done via shop panel now
    const upBtn = document.getElementById('btn-upgrade');
    const sellBtn = document.getElementById('btn-sell');
    
    if (u.isMinion) {
        upBtn.textContent = `Minion`;
        upBtn.disabled = true;
        sellBtn.disabled = true;
    } else {
        upBtn.style.display = 'none'; // Hide upgrade button - use shop panel instead
        const sellValue = Math.floor(d.cost * 0.4 * colLevel);
        sellBtn.textContent = `Sell (💰 ${sellValue})`;
        sellBtn.disabled = false;
    }
}