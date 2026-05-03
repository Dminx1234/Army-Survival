// js/engine.js
function enemyBaseStats() {
    return { hp: 20 * Math.pow(HP_SCALE, G.wave-1), atk: 4 * Math.pow(ATK_SCALE, G.wave-1), speed: 0.9 * Math.pow(SPD_SCALE, G.wave-1) };
}
function enemyGold() { return Math.max(3, 4 + Math.floor(G.wave * 1.5)); }

function spawnEnemy() {
    let baseType = 'goblin';
    const r = Math.random();
    if (G.wave>=25 && r<.1) baseType='dragon';
    else if (G.wave>=15 && r<.25) baseType='demon';
    else if (G.wave>=9 && r<.4) baseType='troll';
    else if (G.wave>=4 && r<.6) baseType='orc';

    const et = ENEMY_TYPES[baseType];
    const bs = enemyBaseStats();
    
    let hp = bs.hp * (et.hpMult||1), atk = bs.atk * (et.atkMult||1), speed = bs.speed * (et.speedMult||1);
    const goldReward = enemyGold() + (et.goldBonus||0);

    const angle = Math.random() * Math.PI * 2;
    const radius = Math.max(bfW(), bfH()) / 2 + 50; 
    const sx = bfW()/2 + Math.cos(angle)*radius, sy = bfH()/2 + Math.sin(angle)*radius;

    const el = makeEntityEl('enemy');
    el.querySelector('.sprite').className = 'sprite '+et.cls;
    el.querySelector('.sprite').textContent = et.emoji;
    el.style.left=sx+'px'; el.style.top=sy+'px';
    document.getElementById('battlefield').appendChild(el);

    G.eList.push({el,hp,maxHP:hp,atk,speed,goldReward,x:sx,y:sy,alive:true,lastAtk:0,slowTimer:0, tauntedBy:null, tauntTimer:0, burnTimer:0, burnDmg:0, lastBurnTick:0});
}

function spawnProjectile(u, target, dmg, type) {
    const el = document.createElement('div');
    el.className = 'projectile ' + type + '-proj';
    el.style.left = u.x + 'px'; el.style.top = u.y + 'px';
    document.getElementById('battlefield').appendChild(el);
    const projSpeed = type === 'sniper' ? 18 : (type === 'archer' ? 12 : 9);
    G.pList.push({el, x:u.x, y:u.y, target, dmg, type, speed: projSpeed, alive:true, owner: u});
}

function drawLightningArc(u, e) {
    const dx = e.x - u.x, dy = e.y - u.y;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const arc = document.createElement('div');
    arc.className = 'lightning-arc';
    arc.style.width = dist + 'px';
    arc.style.left = u.x + 'px'; arc.style.top = u.y + 'px';
    arc.style.transform = `rotate(${angle}rad)`;
    document.getElementById('battlefield').appendChild(arc);
    setTimeout(() => arc.remove(), 150);
}

function updateUnits(now, dt) {
    const enemies = G.eList.filter(e=>e.alive);

    for (const u of G.uList) {
        if (!u.alive) continue;
        u.el.classList.remove('atk-anim');
        
        const activeAtk = u.atk * u.buffMult;
        const activeAspd = u.aspd / u.buffMult;

        // SEPARATION: Anti-Overlap logic for ALL units
        if (u.movement !== 'stationary') {
            let sepX = 0, sepY = 0;
            for (const other of G.uList) {
                if (other === u || !other.alive) continue;
                const dx = u.x - other.x;
                const dy = u.y - other.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 0 && dist < 35) { // Collision radius
                    sepX += (dx / dist) * (35 - dist);
                    sepY += (dy / dist) * (35 - dist);
                }
            }
            u.x += sepX * dt * 0.005;
            u.y += sepY * dt * 0.005;
        }

        // KNIGHT TAUNT LOGIC
        if (u.key === 'knight' && now - (u.lastTaunt || 0) >= 3000) {
            let tauntedAny = false;
            for(let e of enemies) {
                if (Math.hypot(e.x-u.x, e.y-u.y) <= u.range) {
                    e.tauntedBy = u; e.tauntTimer = 3000; tauntedAny = true;
                }
            }
            if (tauntedAny) {
                u.lastTaunt = now;
                spawnParticles(u.x, u.y, '#e74c3c', 10);
                const tEl = document.createElement('div'); tEl.className = 'taunt-indicator'; tEl.textContent='💢';
                u.spriteWrap.appendChild(tEl); setTimeout(()=>tEl.remove(), 1000);
            }
        }

        // NECROMANCER LOGIC
        if (u.type === 'spawner' && u.key === 'necromancer') {
            u.minions = u.minions || [];
            u.minions = u.minions.filter(m => m.alive);
            const maxSkeletons = 3 + Math.floor(u.level / 2); // Scales with level
            if (u.minions.length < maxSkeletons && now - u.lastAtk >= activeAspd) {
                const angle = Math.random() * Math.PI * 2;
                const sx = u.x + Math.cos(angle) * 35;
                const sy = u.y + Math.sin(angle) * 35;
                
                const skel = spawnUnitRaw('skeleton', sx, sy);
                skel.isMinion = true; skel.owner = u;
                skel.spawnX = u.x; skel.spawnY = u.y; // Tether to necromancer
                
                const mult = 1 + (u.level - 1) * 0.4; // Skeleton stats scale with necro level
                skel.maxHP *= mult; skel.hp = skel.maxHP;
                skel.atk *= mult;
                
                u.minions.push(skel);
                u.lastAtk = now; u.el.classList.add('atk-anim');
            }
        }

        // GARDENER LOGIC - Vine Spawning
        if (u.type === 'spawner' && u.key === 'gardener') {
            u.vines = u.vines || [];
            
            // Ensure we have exactly 6 vine slots
            while (u.vines.length < 6) {
                u.vines.push({el: null, x: 0, y: 0, active: false, lastUsed: 0});
            }
            
            // Try to spawn/regenerate inactive vines
            const nowMs = Date.now();
            for (let i = 0; i < 6; i++) {
                if (!u.vines[i].active && (nowMs - u.vines[i].lastUsed >= 3000)) {
                    // Random position within range, but not too close to center or edges
                    const angle = Math.random() * Math.PI * 2;
                    const dist = 40 + Math.random() * (u.range - 40);
                    const vx = u.x + Math.cos(angle) * dist;
                    const vy = u.y + Math.sin(angle) * dist;
                    
                    // Clamp to battlefield bounds
                    const clampedX = Math.max(20, Math.min(bfW() - 20, vx));
                    const clampedY = Math.max(20, Math.min(bfH() - 20, vy));
                    
                    // Create vine element
                    const vineEl = document.createElement('div');
                    vineEl.className = 'vine-entity';
                    vineEl.innerHTML = '<div class="sprite-wrap"><div class="sprite vine-spr">🌿</div></div>';
                    vineEl.style.left = clampedX + 'px';
                    vineEl.style.top = clampedY + 'px';
                    document.getElementById('battlefield').appendChild(vineEl);
                    
                    u.vines[i] = {el: vineEl, x: clampedX, y: clampedY, active: true, lastUsed: nowMs};
                }
            }
        }

        // BEASTMASTER LOGIC - Dog Spawning & Targeting
        if (u.type === 'melee' && u.key === 'beastmaster') {
            const detectionRange = u.detectionRange || 250;
            
            // Initialize lastTarget if not set
            if (u.lastTarget === undefined) u.lastTarget = null;
            
            // Find nearest enemy within detection range
            let nearestEnemy = null, nearestDist = Infinity;
            for (const e of enemies) {
                if (!e.alive) continue;
                const d = Math.hypot(e.x - u.x, e.y - u.y);
                if (d < detectionRange && d < nearestDist) {
                    nearestDist = d;
                    nearestEnemy = e;
                }
            }
            
            // Handle dog lifecycle
            if (!u.dog || !u.dog.alive) {
                // Dog is dead or doesn't exist - check for new target
                const isNewTarget = nearestEnemy && (u.lastTarget === null || u.lastTarget !== nearestEnemy.id);
                
                if (isNewTarget) {
                    // New target detected - spawn fresh dog
                    const nowMs = Date.now();
                    const dogEl = document.createElement('div');
                    dogEl.className = 'dog-entity';
                    dogEl.innerHTML = '<div class="sprite-wrap"><div class="buff-tag">🐕</div><div class="sprite dog-spr">🐕</div><div class="hp-bar-wrap"><div class="hp-fill"></div></div></div>';
                    dogEl.style.left = u.x + 'px';
                    dogEl.style.top = u.y + 'px';
                    document.getElementById('battlefield').appendChild(dogEl);
                    
                    u.dog = {
                        el: dogEl, x: u.x, y: u.y, alive: true,
                        hp: 45, maxHP: 45, atk: Math.floor(u.atk * u.buffMult * 0.1),
                        targetId: nearestEnemy.id, state: 'charging', // charging -> taunting -> returning
                        lastTauntEnd: 0, returnTimer: 0
                    };
                    u.lastTarget = nearestEnemy.id;
                }
            } else if (u.dog.alive) {
                const dog = u.dog;
                
                // If original target died, run back to Beastmaster
                if (!nearestEnemy || nearestEnemy.id !== dog.targetId) {
                    if (dog.state !== 'returning') {
                        dog.state = 'returning';
                        dog.returnTimer = Date.now();
                    }
                    
                    const dx = u.x - dog.x, dy = u.y - dog.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist > 5) {
                        dog.x += (dx/dist) * 3.0 * dt * 0.2;
                        dog.y += (dy/dist) * 3.0 * dt * 0.2;
                    } else {
                        // Reached Beastmaster - despawn
                        dog.alive = false;
                        if (dog.el.parentNode) dog.el.remove();
                        u.dog = null;
                    }
                } else {
                    // Target still alive - dog chases or taunts
                    const dx = nearestEnemy.x - dog.x, dy = nearestEnemy.y - dog.y;
                    const dist = Math.hypot(dx, dy);
                    
                    if (dist > 40) {
                        // Still charging toward enemy
                        dog.state = 'charging';
                        dog.x += (dx/dist) * 3.0 * dt * 0.2;
                        dog.y += (dy/dist) * 3.0 * dt * 0.2;
                    } else if (dog.state !== 'taunting') {
                        // Reached enemy - start taunting
                        dog.state = 'taunting';
                        dog.lastTauntEnd = now + 5000; // Taunt for 5s
                        
                        // Apply taunt to all enemies in range
                        for (const e of enemies) {
                            if (!e.alive) continue;
                            const dToDog = Math.hypot(e.x - dog.x, e.y - dog.y);
                            if (dToDog <= 150) { // Taunt range
                                e.tauntedBy = dog;
                                e.tauntTimer = 5000;
                            }
                        }
                    }
                    
                    // Dog deals damage while taunting
                    if (dog.state === 'taunting' && now - (dog.lastAtk || 0) >= u.aspd) {
                        dealDamageToEnemy(nearestEnemy, dog.atk, u);
                        dog.lastAtk = now;
                    }
                }
                
                dog.el.style.left = dog.x + 'px';
                dog.el.style.top = dog.y + 'px';
            }
        }

        let target = null, targetDist = Infinity;
        
        if(u.movement === 'global' || u.movement === 'leash') {
            for (const e of enemies) {
                if (!e.alive) continue;
                const searchOriginX = u.movement === 'leash' ? u.spawnX : u.x;
                const searchOriginY = u.movement === 'leash' ? u.spawnY : u.y;
                const distToOrigin = Math.hypot(e.x-searchOriginX, e.y-searchOriginY);
                
                if(u.movement === 'global' || distToOrigin <= u.range) {
                    const dToMe = Math.hypot(e.x-u.x, e.y-u.y);
                    if(dToMe < targetDist){targetDist=dToMe; target=e;}
                }
            }
            
            if(target) {
                if(targetDist > 30) {
                    u.x += ((target.x - u.x)/targetDist)*u.speed*dt*.2;
                    u.y += ((target.y - u.y)/targetDist)*u.speed*dt*.2;
                }
                if(targetDist <= 45 && now - u.lastAtk >= activeAspd) {
                    dealDamageToEnemy(target, activeAtk, u);
                    u.el.classList.add('atk-anim'); u.lastAtk = now;
                }
            } else {
                const dS = Math.hypot(u.spawnX-u.x, u.spawnY-u.y);
                if(dS > 2) { u.x += (u.spawnX-u.x)*0.05; u.y += (u.spawnY-u.y)*0.05; }
            }
        }
        else if (u.movement === 'stationary') {
            u.x = u.spawnX; u.y = u.spawnY;
            
            if(u.type === 'ranged') {
                if(u.isLightning && now - u.lastAtk >= activeAspd) {
                    let hitAny = false;
                    for (const e of enemies) {
                        if (!e.alive) continue;
                        if (Math.hypot(e.x-u.x, e.y-u.y) <= u.range) {
                            dealDamageToEnemy(e, activeAtk, u); drawLightningArc(u, e); hitAny = true;
                        }
                    }
                    if(hitAny) { u.el.classList.add('atk-anim'); u.lastAtk = now; }
                } else {
                    for (const e of enemies) {
                        if (!e.alive) continue;
                        const d = Math.hypot(e.x-u.x, e.y-u.y);
                        if(d <= u.range && d < targetDist) { targetDist=d; target=e; }
                    }
                    if (target && now - u.lastAtk >= activeAspd) {
                        let pType = u.key;
                        if(u.isFrost) pType = 'frost';
                        if(u.isFire) pType = 'fire';
                        spawnProjectile(u, target, activeAtk, pType);
                        u.el.classList.add('atk-anim'); u.lastAtk = now;
                    }
                }
            }
            else if (u.type === 'support') {
                if (now - u.lastAtk >= activeAspd) { 
                    const needsHeal = G.uList.some(a => a.alive && a.hp < a.maxHP && Math.hypot(a.x-u.x, a.y-u.y) <= u.range);
                    if (needsHeal) {
                        const aoe = document.createElement('div');
                        aoe.className = 'aoe-heal'; aoe.style.left = u.x+'px'; aoe.style.top = u.y+'px';
                        aoe.style.setProperty('--range', (u.range*2)+'px'); document.getElementById('battlefield').appendChild(aoe);
                        setTimeout(()=>aoe.remove(), 400);
                        
                        const effectiveHeal = u.healAmt * u.buffMult;
                        G.uList.forEach(a => {
                            if(a.alive && a.hp < a.maxHP && Math.hypot(a.x-u.x, a.y-u.y) <= u.range) {
                                const healed = Math.min(effectiveHeal, a.maxHP-a.hp);
                                a.hp += healed; setUnitHP(a);
                                showDmgNum(a.x, a.y-25, '+'+Math.floor(healed), true);
                            }
                        });
                        u.el.classList.add('atk-anim'); u.lastAtk = now;
                    }
                }
            }
        }
        u.x = Math.max(20, Math.min(bfW()-20, u.x));
        u.y = Math.max(20, Math.min(bfH()-20, u.y));
        u.el.style.left = u.x+'px'; u.el.style.top = u.y+'px';
    }
}

function updateProjectiles(dt) {
    for (let p of G.pList) {
        if (!p.alive) continue;
        if (!p.target.alive) { p.alive = false; continue; }
        
        const dx = p.target.x - p.x, dy = p.target.y - p.y;
        const dist = Math.hypot(dx, dy);
        
        if (dist < 20) {
            dealDamageToEnemy(p.target, p.dmg, p.owner);
            if (p.type === 'frost') p.target.slowTimer = 2000;
            if (p.type === 'fire') {
                p.target.burnTimer = 3000;
                p.target.burnDmg = p.dmg * 0.25; 
                p.target.burnOwner = p.owner;
                p.target.el.classList.add('burning');
            }
            p.alive = false;
        } else {
            p.x += (dx/dist) * p.speed * (dt/16); p.y += (dy/dist) * p.speed * (dt/16);
            p.el.style.left = p.x + 'px'; p.el.style.top = p.y + 'px';
            if (p.type !== 'fire' && p.type !== 'frost') p.el.style.transform = `translate(-50%,-50%) rotate(${Math.atan2(dy,dx)}rad)`;
        }
    }
}

function updateEnemies(now, dt) {
    const cx = bfW()/2, cy = bfH()/2;
    const aliveUnits = G.uList.filter(u=>u.alive);

    for (const e of G.eList) {
        if (!e.alive) continue;

        // SEPARATION: Anti-Overlap logic for Enemies
        let sepX = 0, sepY = 0;
        for (const other of G.eList) {
            if (other === e || !other.alive) continue;
            const dx = e.x - other.x;
            const dy = e.y - other.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < 35) {
                sepX += (dx / dist) * (35 - dist);
                sepY += (dy / dist) * (35 - dist);
            }
        }
        e.x += sepX * dt * 0.005;
        e.y += sepY * dt * 0.005;

        // Status Effects
        let activeSpeed = e.speed;
        if (e.slowTimer > 0) {
            e.slowTimer -= dt; activeSpeed *= 0.5;
            e.el.querySelector('.sprite').style.filter = 'hue-rotate(180deg) brightness(1.3)';
        } else if(!e.burnTimer) {
            e.el.querySelector('.sprite').style.filter = '';
        }

        // BEASTMASTER DOG TAUNT INDICATOR & TARGETING
        const beastmasters = G.uList.filter(u => u.type === 'melee' && u.key === 'beastmaster' && u.alive);
        for (let bm of beastmasters) {
            if (!bm.dog || !bm.dog.el || !bm.dog.alive) continue;
            
            // Show taunt indicator when dog is taunting
            if (bm.dog.state === 'taunting' && now - bm.dog.lastTauntEnd < 5000) {
                let tEl = bm.dog.tauntEl;
                if (!tEl) {
                    tEl = document.createElement('div');
                    tEl.className = 'taunt-indicator';
                    tEl.textContent = '💢';
                    bm.dog.el.appendChild(tEl);
                    bm.dog.tauntEl = tEl;
                }
            } else if (bm.dog.tauntEl) {
                bm.dog.tauntEl.remove();
                bm.dog.tauntEl = null;
            }
            
            // Update taunt timer for dog's targets - remove taunts if dog is no longer in range or not taunting
            const enemiesNearDog = G.eList.filter(en => en.alive && Math.hypot(en.x - bm.dog.x, en.y - bm.dog.y) <= 150);
            for (let en of G.eList) {
                if (!en.alive || en.tauntedBy !== bm.dog) continue;
                
                const inRange = enemiesNearDog.includes(en);
                if (!inRange || bm.dog.state !== 'taunting') {
                    en.tauntedBy = null;
                    en.tauntTimer = 0;
                } else {
                    // Keep taunting - ensure timer is set
                    if (en.tauntTimer <= 0) en.tauntTimer = 5000;
                }
            }
        }

        // GARDENER VINE COLLISION CHECK
        const gardeners = G.uList.filter(u => u.type === 'spawner' && u.key === 'gardener' && u.alive);
        let onVine = false;
        for (let g of gardeners) {
            if (!g.vines) continue;
            
            for (let vine of g.vines) {
                if (!vine || !vine.active) continue;
                
                const dist = Math.hypot(e.x - vine.x, e.y - vine.y);
                if (dist < 30) { // Vine collision radius
                    onVine = true;
                    
                    // Apply slow effect while on vine
                    activeSpeed *= 0.5;
                    e.el.querySelector('.sprite').style.filter = 'hue-rotate(180deg) brightness(1.3)';
                    
                    // Deal damage scaled from Gardener's ATK (with cooldown to prevent rapid ticks)
                    const nowMs = Date.now();
                    if (!e.vineHitThisFrame || nowMs - e.lastVineDamage >= 500) {
                        const dmg = Math.floor(g.atk * g.buffMult * 0.6);
                        dealDamageToEnemy(e, dmg, g);
                        
                        // Mark vine as inactive for regeneration
                        vine.active = false;
                        vine.lastUsed = nowMs;
                        
                        // Destroy vine visual after brief flash
                        if (vine.el) {
                            vine.el.style.transition = 'opacity 0.2s';
                            vine.el.style.opacity = '0';
                            setTimeout(() => {
                                if (vine.el && vine.el.parentNode) vine.el.remove();
                            }, 200);
                        }
                        
                        e.vineHitThisFrame = true;
                        e.lastVineDamage = nowMs; // Cooldown for next damage tick
                    }
                    
                    break; // Only one vine contact per enemy per frame
                }
            }
        }

        if (e.burnTimer > 0) {
            e.burnTimer -= dt;
            if (now - e.lastBurnTick >= 500) { 
                e.lastBurnTick = now;
                dealDamageToEnemy(e, e.burnDmg, e.burnOwner, true);
            }
            if(e.burnTimer <= 0) e.el.classList.remove('burning');
        }

        // Reset vine hit flag for next frame
        e.vineHitThisFrame = false;

        if (Math.hypot(cx - e.x, cy - e.y) < 30) {
            e.alive = false; G.playerHP -= Math.ceil(e.atk / 2);
            spawnParticles(cx, cy, '#e74c3c', 8); updateHUD();
            if (G.playerHP <= 0) doGameOver();
            continue;
        }

        let tx = cx, ty = cy; 
        let nearestU = null, nearestUDist = Infinity;
        
        if (e.tauntTimer > 0 && e.tauntedBy) {
            // Check if tauntedBy is a unit or dog
            const tauntTarget = e.tauntedBy.alive ? e.tauntedBy : null;
            if (tauntTarget) {
                e.tauntTimer -= dt;
                nearestU = tauntTarget;
                nearestUDist = Math.hypot(nearestU.x-e.x, nearestU.y-e.y);
            } else {
                // Taunt target died - reset and find new target
                e.tauntedBy = null;
                e.tauntTimer = 0;
                
                for (const u of aliveUnits) {
                    const d = Math.hypot(u.x-e.x, u.y-e.y);
                    if(d < nearestUDist){nearestUDist=d;nearestU=u;}
                }
            }
        } else {
            // Check all units and active dogs for nearest target
            for (const u of aliveUnits) {
                const d = Math.hypot(u.x-e.x, u.y-e.y);
                if(d < nearestUDist){nearestUDist=d;nearestU=u;}
            }
            
            // Also check for nearby active dogs
            const beastmasters = G.uList.filter(bm => bm.type === 'melee' && bm.key === 'beastmaster' && bm.alive);
            for (let bm of beastmasters) {
                if (!bm.dog || !bm.dog.el || !bm.dog.alive) continue;
                
                const dToDog = Math.hypot(bm.dog.x-e.x, bm.dog.y-e.y);
                if(dToDog < nearestUDist){nearestUDist=dToDog;nearestU=bm.dog;}
            }
        }

        if (nearestU && nearestUDist < 60) { tx = nearestU.x; ty = nearestU.y; }

        // Handle damage to dog vs unit
        if (nearestU && nearestUDist <= 45 && now - e.lastAtk >= 1000) {
            e.lastAtk = now;
            let dmg = Math.max(1, Math.floor(e.atk * (.9+Math.random()*.2)));
            
            // Check if target is a dog (has hp/maxHP but not in uList)
            const beastmasters = G.uList.filter(bm => bm.type === 'melee' && bm.key === 'beastmaster' && bm.alive);
            let isDogTarget = false;
            for (let bm of beastmasters) {
                if (bm.dog && bm.dog === nearestU) { isDogTarget = true; break; }
            }
            
            if (isDogTarget) {
                // Dog takes damage
                nearestU.hp -= dmg;
                const pct = Math.max(0, nearestU.hp/nearestU.maxHP*100);
                nearestU.el.querySelector('.hp-fill').style.width=pct+'%';
                
                if (nearestU.hp <= 0) {
                    nearestU.alive = false;
                    spawnParticles(nearestU.x, nearestU.y, '#d4ac0d', 6);
                    if (nearestU.el.parentNode) nearestU.el.remove();
                    // Find beastmaster and nullify dog reference
                    for (let bm of beastmasters) {
                        if (bm.dog === nearestU) bm.dog = null;
                    }
                }
            } else if (nearestU.alive !== undefined) {
                // Regular unit takes damage
                dealDamageToUnit(nearestU, dmg);
            }
            
            e.el.classList.add('atk-anim'); setTimeout(()=>e.el.classList.remove('atk-anim'),200);
        }
        
        const dx = tx - e.x, dy = ty - e.y, dMove = Math.hypot(dx,dy);
        if(dMove > 0){
            e.x += (dx/dMove) * activeSpeed * dt * .12;
            e.y += (dy/dMove) * activeSpeed * dt * .12;
        }
        e.el.style.left = e.x+'px'; e.el.style.top = e.y+'px';
    }
}