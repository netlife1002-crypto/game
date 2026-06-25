// app.js - Physics, Rendering, and Game logic for Marble Cannon Draw

// Matter.js Module aliases
const { Engine, World, Bodies, Body, Composite, Constraint, Vector, Events } = Matter;

// Configuration and State
const CONFIG = {
    width: 700,
    height: 900,
    marbleRadius: 14,
    colors: [
        '#00f0ff', // Neon Cyan
        '#ff2a85', // Neon Pink
        '#39ff14', // Neon Green
        '#bd00ff', // Neon Purple
        '#ffb703', // Neon Gold/Yellow
        '#ff5722', // Neon Orange
        '#00dbff', // Light Cyan
        '#ff0055', // Hot Pink
        '#00ffcc', // Turquoise
        '#7000ff'  // Violet
    ]
};

let engine;
let world;
let canvas;
let ctx;
let animationFrameId;

// Game State
let isPlaying = false;
let gameStarted = false;
let namesQueue = [];
let activeMarbles = []; // objects wrapping Matter.js body + metadata
let finishedMarbles = []; // rank, name, time, color
let timeElapsed = 0;
let timerInterval = null;
let currentDifficulty = 'normal';
let currentFireMode = 'sequential';
let soundEnabled = true;

// Cannon state
const cannon = {
    x: CONFIG.width / 2,
    y: 60,
    angle: 0,
    targetAngle: 0,
    barrelLength: 45,
    barrelWidth: 26,
    recoil: 0,
    lastFiredTime: 0
};

// Particles for effects
let sparks = [];
let confetti = [];

// Audio Context (initialized on user interaction)
let audioCtx = null;

// Default Name Presets
const PRESETS = {
    5: ["제우스", "포세이돈", "하데스", "아폴론", "아테나"],
    12: ["스파이더맨", "아이언맨", "토르", "헐크", "캡틴", "블랙위도우", "닥터스트레인지", "블랙팬서", "호크아이", "비전", "스칼렛위치", "앤트맨"],
    20: ["가나", "다라", "마바", "사아", "자차", "카타", "파하", "아라리", "모카", "쿠키", "크림", "코코", "초코", "루이", "호두", "밤이", "구름", "솔이", "달이", "별이", "하늘"]
};

// --- Web Audio API Synth Sound Effects ---
function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
}

function playSound(type, pitchModifier = 1) {
    if (!soundEnabled) return;
    initAudio();
    if (!audioCtx) return;

    // Resume context if suspended (browser security policy)
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    try {
        const now = audioCtx.currentTime;

        if (type === 'launch') {
            // Cannon Blast
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(150 * pitchModifier, now);
            osc.frequency.exponentialRampToValueAtTime(30, now + 0.15);

            gain.gain.setValueAtTime(0.3, now);
            gain.gain.linearRampToValueAtTime(0.01, now + 0.2);

            osc.start(now);
            osc.stop(now + 0.2);

            // Add a noise burst for friction/blast sound
            const bufferSize = audioCtx.sampleRate * 0.1;
            const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            const noise = audioCtx.createBufferSource();
            noise.buffer = buffer;

            const noiseFilter = audioCtx.createBiquadFilter();
            noiseFilter.type = 'lowpass';
            noiseFilter.frequency.setValueAtTime(600, now);

            const noiseGain = audioCtx.createGain();
            noiseGain.gain.setValueAtTime(0.15, now);
            noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);

            noise.connect(noiseFilter);
            noiseFilter.connect(noiseGain);
            noiseGain.connect(audioCtx.destination);

            noise.start(now);
            noise.stop(now + 0.1);

        } else if (type === 'bounce') {
            // Peg Collision (frequency varies by height/speed)
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);

            osc.type = 'sine';
            const baseFreq = 300 + (pitchModifier * 600); // map speed/force to pitch
            osc.frequency.setValueAtTime(baseFreq, now);
            osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.5, now + 0.05);

            gain.gain.setValueAtTime(0.08, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

            osc.start(now);
            osc.stop(now + 0.06);

        } else if (type === 'bumper') {
            // Bouncy Bumper Hit (heavy springy sound)
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(100, now);
            osc.frequency.linearRampToValueAtTime(350, now + 0.08);

            gain.gain.setValueAtTime(0.12, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

            osc.start(now);
            osc.stop(now + 0.12);

        } else if (type === 'victory') {
            // Uplifting victory arpeggio
            const playTone = (freq, startOffset, duration) => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, now + startOffset);
                gain.gain.setValueAtTime(0.15, now + startOffset);
                gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
                osc.start(now + startOffset);
                osc.stop(now + startOffset + duration);
            };

            playTone(261.63, 0.0, 0.25); // C4
            playTone(329.63, 0.1, 0.25); // E4
            playTone(392.00, 0.2, 0.25); // G4
            playTone(523.25, 0.3, 0.5);  // C5
            playTone(659.25, 0.45, 0.8); // E5
        }
    } catch (e) {
        console.warn('Audio Context failed to play sound:', e);
    }
}

// --- Setup and Initialization ---
window.addEventListener('DOMContentLoaded', () => {
    // Fill text area with defaults
    document.getElementById('names-input').value = PRESETS[12].join(', ');

    // Init Canvas
    canvas = document.createElement('canvas');
    canvas.width = CONFIG.width;
    canvas.height = CONFIG.height;
    document.getElementById('canvas-container').appendChild(canvas);
    ctx = canvas.getContext('2d');

    // Init Physics Engine
    engine = Engine.create({
        gravity: { y: 0.85, x: 0 }
    });
    world = engine.world;

    // Build the walls and base layout
    buildStaticEnvironment();

    // Event Bindings
    document.getElementById('btn-preset-1').addEventListener('click', () => applyPreset(5));
    document.getElementById('btn-preset-2').addEventListener('click', () => applyPreset(12));
    document.getElementById('btn-preset-3').addEventListener('click', () => applyPreset(20));

    document.getElementById('btn-start').addEventListener('click', startGame);
    document.getElementById('btn-reset').addEventListener('click', resetGame);
    document.getElementById('btn-modal-close').addEventListener('click', closeModal);
    document.getElementById('sound-toggle').addEventListener('click', toggleSound);

    document.getElementById('obstacle-preset').addEventListener('change', (e) => {
        currentDifficulty = e.target.value;
        if (!gameStarted) {
            resetGame();
        }
    });

    document.getElementById('fire-mode').addEventListener('change', (e) => {
        currentFireMode = e.target.value;
    });

    // Custom collision event for sound trigger
    Events.on(engine, 'collisionStart', (event) => {
        event.pairs.forEach(pair => {
            const labelA = pair.bodyA.label;
            const labelB = pair.bodyB.label;

            // Check if one of them is a marble
            const hasMarble = (labelA === 'marble' || labelB === 'marble');
            if (hasMarble) {
                const otherBody = labelA === 'marble' ? pair.bodyB : pair.bodyA;
                const marbleBody = labelA === 'marble' ? pair.bodyA : pair.bodyB;

                // Speed factor
                const speed = marbleBody.speed;

                if (otherBody.label === 'peg') {
                    playSound('bounce', Math.min(speed / 10, 1));
                    spawnSparks(marbleBody.position.x, marbleBody.position.y, '#00f0ff');
                } else if (otherBody.label === 'bumper') {
                    playSound('bumper');
                    spawnSparks(marbleBody.position.x, marbleBody.position.y, '#ff2a85', 10);
                } else if (otherBody.label === 'spinner') {
                    playSound('bounce', 0.8);
                }
            }
        });
    });

    // Start rendering loop
    tick();
});

// Setup static bodies in the Matter.js world based on difficulty
function buildStaticEnvironment() {
    World.clear(world, false); // Keep constraints/static, clear bodies

    const thick = 60;
    const boundaryOptions = { isStatic: true, friction: 0.05, restitution: 0.4 };

    // Outer borders
    const leftWall = Bodies.rectangle(-thick/2 + 2, CONFIG.height/2, thick, CONFIG.height, boundaryOptions);
    const rightWall = Bodies.rectangle(CONFIG.width + thick/2 - 2, CONFIG.height/2, thick, CONFIG.height, boundaryOptions);
    const ceiling = Bodies.rectangle(CONFIG.width/2, -thick/2, CONFIG.width, thick, boundaryOptions);
    const floor = Bodies.rectangle(CONFIG.width/2, CONFIG.height + thick/2, CONFIG.width, thick, boundaryOptions);

    leftWall.label = 'wall';
    rightWall.label = 'wall';

    World.add(world, [leftWall, rightWall, ceiling, floor]);

    // Top Funnel guide walls
    const leftFunnel = Bodies.rectangle(100, 160, 260, 20, {
        isStatic: true,
        angle: 0.4,
        restitution: 0.6,
        label: 'wall'
    });
    const rightFunnel = Bodies.rectangle(CONFIG.width - 100, 160, 260, 20, {
        isStatic: true,
        angle: -0.4,
        restitution: 0.6,
        label: 'wall'
    });
    World.add(world, [leftFunnel, rightFunnel]);

    // Bottom Funnel guide walls to route to the center finish line sensor
    const botLeftFunnel = Bodies.rectangle(180, CONFIG.height - 110, 420, 25, {
        isStatic: true,
        angle: 0.28,
        restitution: 0.3,
        friction: 0.01,
        label: 'wall'
    });
    const botRightFunnel = Bodies.rectangle(CONFIG.width - 180, CONFIG.height - 110, 420, 25, {
        isStatic: true,
        angle: -0.28,
        restitution: 0.3,
        friction: 0.01,
        label: 'wall'
    });
    World.add(world, [botLeftFunnel, botRightFunnel]);

    // Finish Zone Sensor (just above the bottom floor funnel outlet)
    // The gate is a small gap of size ~120px in the bottom center
    const finishSensor = Bodies.rectangle(CONFIG.width / 2, CONFIG.height - 35, 130, 15, {
        isStatic: true,
        isSensor: true,
        label: 'finish'
    });
    World.add(world, finishSensor);

    // Build specific obstacles based on layout setting
    if (currentDifficulty === 'normal') {
        // Standard Pachinko setup
        // Rows of pegs
        const startY = 220;
        const endY = 700;
        const rowHeight = 65;
        const pegRadius = 7;

        for (let y = startY; y < endY; y += rowHeight) {
            const isEven = Math.round(y / rowHeight) % 2 === 0;
            const startX = isEven ? 60 : 100;
            const spacing = 75;

            for (let x = startX; x < CONFIG.width - 40; x += spacing) {
                // Skip center area in row 4 & 5 to fit spinners
                if (y >= 400 && y <= 550 && x > CONFIG.width/2 - 120 && x < CONFIG.width/2 + 120) {
                    continue;
                }
                const peg = Bodies.circle(x, y, pegRadius, {
                    isStatic: true,
                    restitution: 0.7,
                    label: 'peg'
                });
                World.add(world, peg);
            }
        }

        // Add 2 Spinners in the mid area
        createSpinner(CONFIG.width/2 - 90, 480, 95, 12);
        createSpinner(CONFIG.width/2 + 90, 480, 95, 12);

        // Neon side bumpers
        createBumper(30, 320, 20, 100, 0.1);
        createBumper(CONFIG.width - 30, 320, 20, 100, -0.1);
        createBumper(30, 600, 20, 100, 0.1);
        createBumper(CONFIG.width - 30, 600, 20, 100, -0.1);

    } else if (currentDifficulty === 'chaos') {
        // Lots of pegs, spinners everywhere, high speed chaos
        // Row pegs closer spacing
        const startY = 220;
        const endY = 720;
        const rowHeight = 55;
        const pegRadius = 6;

        for (let y = startY; y < endY; y += rowHeight) {
            const isEven = Math.round(y / rowHeight) % 2 === 0;
            const startX = isEven ? 50 : 85;
            const spacing = 70;

            for (let x = startX; x < CONFIG.width - 30; x += spacing) {
                // Skip spots to fit 4 spinners
                const inSpinner1 = (y >= 300 && y <= 400 && x > 150 && x < 350);
                const inSpinner2 = (y >= 300 && y <= 400 && x > 350 && x < 550);
                const inSpinner3 = (y >= 500 && y <= 600 && x > 100 && x < 300);
                const inSpinner4 = (y >= 500 && y <= 600 && x > 400 && x < 600);

                if (inSpinner1 || inSpinner2 || inSpinner3 || inSpinner4) continue;

                const peg = Bodies.circle(x, y + (Math.random()*6 - 3), pegRadius, {
                    isStatic: true,
                    restitution: 0.8,
                    label: 'peg'
                });
                World.add(world, peg);
            }
        }

        // 4 Spinners
        createSpinner(240, 350, 80, 10);
        createSpinner(CONFIG.width - 240, 350, 80, 10);
        createSpinner(180, 560, 80, 10);
        createSpinner(CONFIG.width - 180, 560, 80, 10);

        // Crazy diamond/angled bumpers
        createBumper(30, 270, 25, 80, 0.2);
        createBumper(CONFIG.width - 30, 270, 25, 80, -0.2);
        createBumper(30, 450, 25, 80, 0.2);
        createBumper(CONFIG.width - 30, 450, 25, 80, -0.2);
        createBumper(30, 630, 25, 80, 0.2);
        createBumper(CONFIG.width - 30, 630, 25, 80, -0.2);

    } else if (currentDifficulty === 'plinko') {
        // Pure Plinko peg lattice, no moving parts, absolute reliance on peg physics
        const startY = 210;
        const endY = 760;
        const rowHeight = 48;
        const pegRadius = 6;

        for (let y = startY; y < endY; y += rowHeight) {
            const isEven = Math.round(y / rowHeight) % 2 === 0;
            const startX = isEven ? 45 : 80;
            const spacing = 70;

            for (let x = startX; x < CONFIG.width - 30; x += spacing) {
                const peg = Bodies.circle(x, y, pegRadius, {
                    isStatic: true,
                    restitution: 0.6,
                    label: 'peg'
                });
                World.add(world, peg);
            }
        }
    }
}

// Helper to create rotating spinners
function createSpinner(x, y, length, width) {
    const spinner = Bodies.rectangle(x, y, length, width, {
        restitution: 0.5,
        friction: 0.01,
        label: 'spinner'
    });

    const pivot = Constraint.create({
        pointA: { x: x, y: y },
        bodyB: spinner,
        pointB: { x: 0, y: 0 },
        stiffness: 0.9,
        length: 0
    });

    World.add(world, [spinner, pivot]);
}

// Helper to create springy wall bumpers
function createBumper(x, y, w, h, angle) {
    const bumper = Bodies.rectangle(x, y, w, h, {
        isStatic: true,
        angle: angle,
        restitution: 1.15, // Extra bounciness!
        label: 'bumper',
        friction: 0.05
    });
    World.add(world, bumper);
}

// Apply presets
function applyPreset(count) {
    const names = PRESETS[count];
    if (names) {
        document.getElementById('names-input').value = names.join(', ');
        resetGame();
    }
}

// Sound toggle
function toggleSound() {
    soundEnabled = !soundEnabled;
    const btn = document.getElementById('sound-toggle');
    if (soundEnabled) {
        btn.classList.add('active');
        btn.innerHTML = `<span class="toggle-icon">🔊</span> On`;
    } else {
        btn.classList.remove('active');
        btn.innerHTML = `<span class="toggle-icon">🔇</span> Off`;
    }
    initAudio();
}

// --- Firing & Game Loops ---

function startGame() {
    if (isPlaying || gameStarted) return;

    // Initialize Audio Context on click
    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    const inputVal = document.getElementById('names-input').value;
    const names = inputVal.split(/[\n,]+/).map(n => n.trim()).filter(n => n.length > 0);

    if (names.length < 2) {
        alert("최소 2명 이상의 참가자가 필요합니다!");
        return;
    }

    // Shuffle colors to give random color to names
    const namesWithColors = names.map((name, index) => {
        const color = CONFIG.colors[index % CONFIG.colors.length];
        return { name, color };
    });

    namesQueue = namesWithColors;
    activeMarbles = [];
    finishedMarbles = [];
    timeElapsed = 0;
    gameStarted = true;
    isPlaying = true;

    // Reset UI Leaderboard
    const listEl = document.getElementById('leaderboard-list');
    listEl.innerHTML = '';
    document.getElementById('active-count').innerText = `${names.length}명 활동 중`;
    document.getElementById('hud-remaining').innerText = names.length;
    document.getElementById('hud-current-slowest').innerText = '대기 중';

    // Lock inputs
    setControlsEnabled(false);

    // Start Timer
    timerInterval = setInterval(() => {
        timeElapsed += 0.05;
    }, 50);

    // Fire sequence
    if (currentFireMode === 'sequential') {
        fireSequential();
    } else {
        fireAllAtOnce();
    }
}

function fireSequential() {
    if (namesQueue.length === 0) return;

    // Aim cannon
    cannon.targetAngle = (Math.random() * 1.2 - 0.6); // Random tilt angle (approx -35 to 35 deg)

    setTimeout(() => {
        // Fire
        const item = namesQueue.shift();
        spawnMarble(item.name, item.color);

        // If queue still has items, fire next
        if (namesQueue.length > 0) {
            fireSequential();
        }
    }, 500); // 500ms delay between shots
}

function fireAllAtOnce() {
    const fireInterval = setInterval(() => {
        if (namesQueue.length === 0) {
            clearInterval(fireInterval);
            return;
        }

        const item = namesQueue.shift();
        // Slight cannon aim variance for rapid fire
        cannon.angle = (Math.random() * 0.8 - 0.4);
        spawnMarble(item.name, item.color);
    }, 90); // Super fast firing burst
}

function spawnMarble(name, color) {
    // Fire vector based on current cannon angle
    const angle = cannon.angle + Math.PI / 2; // offset because turret faces downwards
    const speed = 12;
    const force = {
        x: Math.cos(angle) * speed,
        y: Math.sin(angle) * speed
    };

    // Calculate barrel tip coordinate
    const tipX = cannon.x + Math.cos(angle) * cannon.barrelLength;
    const tipY = cannon.y + Math.sin(angle) * cannon.barrelLength;

    const marbleBody = Bodies.circle(tipX, tipY, CONFIG.marbleRadius, {
        restitution: 0.65,
        friction: 0.015,
        density: 0.0015,
        label: 'marble'
    });

    // Apply immediate velocity representing blast
    Body.setVelocity(marbleBody, force);

    const marble = {
        body: marbleBody,
        name: name,
        color: color,
        trail: [],
        stuckFrames: 0,
        lastX: tipX,
        lastY: tipY,
        launchTime: timeElapsed
    };

    activeMarbles.push(marble);
    World.add(world, marbleBody);

    // Recoil effect
    cannon.recoil = 15;
    playSound('launch', 0.9 + Math.random() * 0.2);
    spawnSparks(tipX, tipY, color, 12);
}

// Spawn visual spark particles on collision/launch
function spawnSparks(x, y, color, count = 6) {
    for (let i = 0; i < count; i++) {
        sparks.push({
            x: x,
            y: y,
            vx: (Math.random() * 6 - 3),
            vy: (Math.random() * 6 - 3),
            alpha: 1,
            color: color,
            radius: Math.random() * 3 + 1,
            decay: Math.random() * 0.04 + 0.02
        });
    }
}

// Spawn celebratory confetti for the final winner
function spawnConfetti() {
    const colors = ['#00f0ff', '#ff2a85', '#39ff14', '#bd00ff', '#ffd700'];
    const container = document.getElementById('confetti');
    container.innerHTML = '';
    const rect = container.getBoundingClientRect();

    for (let i = 0; i < 80; i++) {
        const div = document.createElement('div');
        div.className = 'confetti-piece';
        div.style.left = Math.random() * 100 + '%';
        div.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        div.style.width = Math.random() * 8 + 6 + 'px';
        div.style.height = Math.random() * 12 + 6 + 'px';
        div.style.animationDelay = Math.random() * 2 + 's';
        div.style.animationDuration = Math.random() * 2 + 2 + 's';
        container.appendChild(div);
    }
}

// Reset the entire board
function resetGame() {
    // Clear physics active bodies
    activeMarbles.forEach(m => World.remove(world, m.body));
    activeMarbles = [];
    namesQueue = [];
    finishedMarbles = [];
    isPlaying = false;
    gameStarted = false;
    timeElapsed = 0;

    // Reset timers
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }

    // Reset Cannon
    cannon.angle = 0;
    cannon.targetAngle = 0;
    cannon.recoil = 0;

    // Clean overlays & elements
    document.getElementById('victory-modal').classList.remove('active');
    document.getElementById('active-count').innerText = '준비 완료';
    document.getElementById('leaderboard-list').innerHTML = '<li class="empty-state">발사 버튼을 눌러 게임을 시작하세요.</li>';
    document.getElementById('hud-remaining').innerText = '-';
    document.getElementById('hud-current-slowest').innerText = '없음';

    setControlsEnabled(true);

    // Rebuild static layout
    buildStaticEnvironment();
}

function setControlsEnabled(enabled) {
    document.getElementById('names-input').disabled = !enabled;
    document.getElementById('obstacle-preset').disabled = !enabled;
    document.getElementById('btn-preset-1').disabled = !enabled;
    document.getElementById('btn-preset-2').disabled = !enabled;
    document.getElementById('btn-preset-3').disabled = !enabled;
    document.getElementById('btn-start').disabled = !enabled;

    if (enabled) {
        document.getElementById('btn-start').style.opacity = '1';
        document.getElementById('btn-start').style.cursor = 'pointer';
    } else {
        document.getElementById('btn-start').style.opacity = '0.5';
        document.getElementById('btn-start').style.cursor = 'not-allowed';
    }
}

function closeModal() {
    document.getElementById('victory-modal').classList.remove('active');
    resetGame();
}

// Update game physics and logic every frame
function updatePhysics() {
    // 1. Advance Matter.js engine
    Engine.update(engine, 1000 / 60);

    // 2. Animate Cannon Aiming
    // Smooth transition of barrel angle to target
    cannon.angle += (cannon.targetAngle - cannon.angle) * 0.1;
    if (cannon.recoil > 0) {
        cannon.recoil -= 0.8;
    }

    // 3. Process Active Marbles
    const marblesToRemove = [];

    // Bottom sensor Y boundary
    const finishLineY = CONFIG.height - 40;

    activeMarbles.forEach((marble, idx) => {
        const body = marble.body;
        const pos = body.position;

        // Store trail history
        marble.trail.push({ x: pos.x, y: pos.y });
        if (marble.trail.length > 9) {
            marble.trail.shift();
        }

        // Stuck resolver: detect if marble is not moving
        const distMoved = Vector.magnitude(Vector.sub(pos, { x: marble.lastX, y: marble.lastY }));
        marble.lastX = pos.x;
        marble.lastY = pos.y;

        if (distMoved < 0.25) {
            marble.stuckFrames++;
        } else {
            marble.stuckFrames = 0;
        }

        // If stuck for ~2.5 seconds (150 frames)
        if (marble.stuckFrames > 150) {
            // Apply a randomized strong pop force to free it
            const nudgeForce = {
                x: (Math.random() * 0.08 - 0.04) * body.mass,
                y: -(Math.random() * 0.05 + 0.03) * body.mass
            };
            Body.applyForce(body, body.position, nudgeForce);
            marble.stuckFrames = 0;
            // Spawn nudge sparks
            spawnSparks(pos.x, pos.y, '#ffd700', 8);
        }

        // Check boundary out of bounds (failsafe)
        if (pos.x < 0 || pos.x > CONFIG.width || pos.y > CONFIG.height + 50) {
            // Respawn at cannon tip if fell out of world somehow
            Body.setPosition(body, { x: CONFIG.width / 2, y: 150 });
            Body.setVelocity(body, { x: 0, y: 1 });
            return;
        }

        // Check if marble crossed the finish sensor line
        // The slot is in the bottom center (X: 285 to 415)
        if (pos.y >= finishLineY && Math.abs(pos.x - CONFIG.width/2) <= 75) {
            marblesToRemove.push(idx);
            registerFinishedMarble(marble);
        }
    });

    // Remove finished marbles in reverse order to preserve indices
    for (let i = marblesToRemove.length - 1; i >= 0; i--) {
        const idx = marblesToRemove[i];
        const m = activeMarbles[idx];
        World.remove(world, m.body);
        activeMarbles.splice(idx, 1);
    }

    // 4. Update HUD and Check Game Over conditions
    if (gameStarted) {
        const totalTotal = activeMarbles.length + namesQueue.length;
        document.getElementById('hud-remaining').innerText = totalTotal;
        document.getElementById('active-count').innerText = `${totalTotal}명 활동 중`;

        // Determine current "candidate for winner"
        // In this game, the last to reach the bottom wins, which means the one HIGHEST up the board is currently winning!
        // Also check if any marbles are still in the launch queue. If namesQueue is not empty, the next one in queue is a good candidate.
        if (namesQueue.length > 0) {
            document.getElementById('hud-current-slowest').innerText = '발사 대기 중';
        } else if (activeMarbles.length > 0) {
            // Find active marble with lowest Y position (highest on screen)
            let slowest = activeMarbles[0];
            activeMarbles.forEach(m => {
                if (m.body.position.y < slowest.body.position.y) {
                    slowest = m;
                }
            });
            document.getElementById('hud-current-slowest').innerText = slowest.name;
        } else {
            document.getElementById('hud-current-slowest').innerText = '종료';
        }

        // Game Over Check: No active marbles and launch queue is empty
        if (activeMarbles.length === 0 && namesQueue.length === 0 && isPlaying) {
            isPlaying = false;
            if (timerInterval) {
                clearInterval(timerInterval);
                timerInterval = null;
            }
            declareWinner();
        }
    }

    // 5. Update Sparks particles
    sparks.forEach((s, idx) => {
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.05; // gravity on sparks
        s.alpha -= s.decay;
        if (s.alpha <= 0) {
            sparks.splice(idx, 1);
        }
    });
}

function registerFinishedMarble(marble) {
    const time = timeElapsed.toFixed(2);
    const rank = finishedMarbles.length + 1;
    finishedMarbles.push({
        rank: rank,
        name: marble.name,
        time: time,
        color: marble.color
    });

    // Update UI Leaderboard list immediately
    const listEl = document.getElementById('leaderboard-list');

    // Remove empty-state message if present
    const emptyState = listEl.querySelector('.empty-state');
    if (emptyState) emptyState.remove();

    const li = document.createElement('li');
    li.style.borderLeft = `4px solid ${marble.color}`;
    li.innerHTML = `
        <span class="rank-num">${rank}</span>
        <span class="name-text" style="color: ${marble.color}">${marble.name}</span>
        <span class="time-text">${time}초</span>
    `;
    listEl.appendChild(li);

    // Auto-scroll list to bottom
    const container = document.querySelector('.leaderboard-container');
    container.scrollTop = container.scrollHeight;
}

// Declares the winner: the LAST one to finish
function declareWinner() {
    if (finishedMarbles.length === 0) return;

    // The winner is the very last marble in the finished list
    const winner = finishedMarbles[finishedMarbles.length - 1];

    document.getElementById('winner-name').innerText = winner.name;
    document.getElementById('winner-name').style.color = winner.color;
    document.getElementById('winner-name').style.borderColor = winner.color;
    document.getElementById('winner-name').style.boxShadow = `0 0 25px ${winner.color}, inset 0 0 15px ${winner.color}`;

    document.getElementById('winner-stats').innerText = `골인 소요 시간: ${winner.time}초 (${finishedMarbles.length}명 중 마지막 통과)`;

    // Confetti effect
    spawnConfetti();

    // Play victory sound
    playSound('victory');

    // Display Modal
    setTimeout(() => {
        document.getElementById('victory-modal').classList.add('active');
    }, 600);
}

// --- Custom Renderer ---

function draw() {
    // Clear screen
    ctx.clearRect(0, 0, CONFIG.width, CONFIG.height);

    // Draw grid background lines (sci-fi feel)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.015)';
    ctx.lineWidth = 1;
    const gridSize = 40;
    for (let x = 0; x < CONFIG.width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CONFIG.height);
        ctx.stroke();
    }
    for (let y = 0; y < CONFIG.height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CONFIG.width, y);
        ctx.stroke();
    }

    // Get all Matter.js composite bodies to draw
    const bodies = Composite.allBodies(world);

    bodies.forEach(body => {
        if (body.label === 'wall') {
            // Draw static diagonal guide walls
            ctx.fillStyle = 'rgba(35, 41, 70, 0.6)';
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            const vertices = body.vertices;
            ctx.moveTo(vertices[0].x, vertices[0].y);
            for (let i = 1; i < vertices.length; i++) {
                ctx.lineTo(vertices[i].x, vertices[i].y);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

        } else if (body.label === 'peg') {
            // Draw pegs (glowing pins)
            ctx.fillStyle = '#1a1f38';
            ctx.strokeStyle = '#00f0ff';
            ctx.lineWidth = 1.5;

            ctx.beginPath();
            ctx.arc(body.position.x, body.position.y, body.circleRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Glow center
            ctx.fillStyle = 'rgba(0, 240, 255, 0.3)';
            ctx.beginPath();
            ctx.arc(body.position.x, body.position.y, body.circleRadius * 0.4, 0, Math.PI * 2);
            ctx.fill();

        } else if (body.label === 'bumper') {
            // Draw elastic neon side bumpers
            ctx.fillStyle = 'rgba(255, 42, 133, 0.15)';
            ctx.strokeStyle = '#ff2a85';
            ctx.lineWidth = 2.5;

            ctx.beginPath();
            const vertices = body.vertices;
            ctx.moveTo(vertices[0].x, vertices[0].y);
            for (let i = 1; i < vertices.length; i++) {
                ctx.lineTo(vertices[i].x, vertices[i].y);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Inner light line
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(vertices[0].x, vertices[0].y);
            ctx.lineTo(vertices[1].x, vertices[1].y);
            ctx.stroke();

        } else if (body.label === 'spinner') {
            // Draw rotating crosses
            ctx.fillStyle = 'rgba(157, 78, 221, 0.25)';
            ctx.strokeStyle = '#9d4edd';
            ctx.lineWidth = 2;

            ctx.beginPath();
            const vertices = body.vertices;
            ctx.moveTo(vertices[0].x, vertices[0].y);
            for (let i = 1; i < vertices.length; i++) {
                ctx.lineTo(vertices[i].x, vertices[i].y);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Center pivot point
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(body.position.x, body.position.y, 4, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    // Draw active marbles with glows, trails, and capsules
    activeMarbles.forEach(marble => {
        const body = marble.body;
        const pos = body.position;

        // A. Draw Trail
        if (marble.trail.length > 1) {
            ctx.strokeStyle = marble.color;
            ctx.lineCap = 'round';
            for (let i = 1; i < marble.trail.length; i++) {
                const alpha = (i / marble.trail.length) * 0.45;
                ctx.lineWidth = (i / marble.trail.length) * (CONFIG.marbleRadius * 1.5);
                ctx.strokeStyle = hexToRgba(marble.color, alpha);
                ctx.beginPath();
                ctx.moveTo(marble.trail[i - 1].x, marble.trail[i - 1].y);
                ctx.lineTo(marble.trail[i].x, marble.trail[i].y);
                ctx.stroke();
            }
        }

        // B. Draw Marble Body
        ctx.save();
        ctx.shadowBlur = 10;
        ctx.shadowColor = marble.color;

        // Gradient filled body
        const grad = ctx.createRadialGradient(pos.x - 3, pos.y - 3, 2, pos.x, pos.y, CONFIG.marbleRadius);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.3, marble.color);
        grad.addColorStop(1, darkenColor(marble.color, 0.4));

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, CONFIG.marbleRadius, 0, Math.PI * 2);
        ctx.fill();

        // High gloss/specular overlay
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.beginPath();
        ctx.arc(pos.x - 3, pos.y - 3, CONFIG.marbleRadius * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // C. Draw Name Capsule (floating above marble)
        ctx.fillStyle = 'rgba(13, 15, 26, 0.75)';
        ctx.strokeStyle = marble.color;
        ctx.lineWidth = 1;

        const padX = 8;
        const padY = 4;
        ctx.font = "bold 11px 'Noto Sans KR', sans-serif";
        const textWidth = ctx.measureText(marble.name).width;
        const capWidth = textWidth + padX * 2;
        const capHeight = 16 + padY * 2;
        const capX = pos.x - capWidth / 2;
        const capY = pos.y - CONFIG.marbleRadius - capHeight - 4;

        // Draw capsule background
        drawRoundedRect(ctx, capX, capY, capWidth, capHeight, 6, true, true);

        // Draw Name Text
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(marble.name, pos.x, capY + capHeight / 2);
    });

    // Draw Cannon (Turret) at top center
    ctx.save();
    ctx.translate(cannon.x, cannon.y);
    ctx.rotate(cannon.angle);

    // Barrel recoil slide
    const currentBarrelLen = cannon.barrelLength - cannon.recoil;

    // Cannon Base shadow/glow
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#00f0ff';

    // Barrel outer
    ctx.fillStyle = '#1e223b';
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, -cannon.barrelWidth/2, 0, cannon.barrelWidth, currentBarrelLen, 4, true, true);

    // Inner glowing tube
    ctx.fillStyle = 'rgba(0, 240, 255, 0.15)';
    ctx.fillRect(-cannon.barrelWidth/3, 5, (cannon.barrelWidth*2)/3, currentBarrelLen - 10);

    // Cannon Nozzle ring
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(-cannon.barrelWidth/2 - 2, currentBarrelLen - 5, cannon.barrelWidth + 4, 6);

    ctx.restore();

    // Cannon Base Mount
    ctx.fillStyle = '#151930';
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cannon.x, cannon.y, 35, 0, Math.PI, true); // half circle facing down
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 240, 255, 0.3)';
    ctx.beginPath();
    ctx.arc(cannon.x, cannon.y, 10, 0, Math.PI * 2);
    ctx.fill();

    // Draw Sparks
    sparks.forEach(s => {
        ctx.save();
        ctx.globalAlpha = s.alpha;
        ctx.fillStyle = s.color;
        ctx.shadowBlur = 6;
        ctx.shadowColor = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    });

    // Draw Finish Line glowing indicators at bottom
    ctx.fillStyle = 'rgba(57, 255, 20, 0.04)';
    ctx.strokeStyle = 'rgba(57, 255, 20, 0.4)';
    ctx.lineWidth = 1;
    // Highlight sensor zone
    ctx.fillRect(CONFIG.width / 2 - 75, CONFIG.height - 45, 150, 15);
    ctx.strokeRect(CONFIG.width / 2 - 75, CONFIG.height - 45, 150, 15);

    // Label: "FINISH / EXIT"
    ctx.fillStyle = '#39ff14';
    ctx.font = "bold 9px 'Outfit', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillText("FINISH ZONE (ELIMINATION)", CONFIG.width / 2, CONFIG.height - 18);
}

// Tick loop running at 60fps
function tick() {
    updatePhysics();
    draw();
    animationFrameId = requestAnimationFrame(tick);
}

// --- Utility Functions ---

function drawRoundedRect(ctx, x, y, width, height, radius, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height - radius);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
}

function hexToRgba(hex, alpha) {
    let c;
    if(/^#([A-Fa-f0-9]{3}){1,2}$/.test(hex)){
        c= hex.substring(1).split('');
        if(c.length== 3){
            c= [c[0], c[0], c[1], c[1], c[2], c[2]];
        }
        c= '0x' + c.join('');
        return 'rgba('+[(c>>16)&255, (c>>8)&255, c&255].join(',')+','+alpha+')';
    }
    return hex;
}

function darkenColor(hex, percent) {
    let num = parseInt(hex.replace("#",""), 16),
        amt = Math.round(2.55 * (percent * 100)),
        R = (num >> 16) - amt,
        G = (num >> 8 & 0x00FF) - amt,
        B = (num & 0x0000FF) - amt;
    return "#" + (0x1000000 + (R<0?0:R>255?255:R)*0x10000 + (G<0?0:G>255?255:G)*0x100 + (B<0?0:B>255?255:B)).toString(16).slice(1);
}
