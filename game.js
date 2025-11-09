// ========================================
// Game Constants & Configuration
// ========================================

const CONFIG = {
    table: {
        width: 2.54,
        length: 1.27,
        height: 0.8,
        pocketRadius: 0.06,
        feltColor: 0x004D40,
        woodColor: 0x2D1E12
    },
    ball: {
        radius: 0.028,
        mass: 0.17,
        friction: 0.985,
        restitution: 0.9
    },
    physics: {
        gravity: 9.81,
        timeStep: 1/60,
        maxSpeed: 5,
        minSpeed: 0.01
    },
    ai: {
        easy: { accuracy: 0.5, thinkTime: 1000 },
        medium: { accuracy: 0.75, thinkTime: 1500 },
        hard: { accuracy: 0.95, thinkTime: 2000 }
    }
};

// Ball colors for 8-ball pool
const BALL_COLORS = {
    0: 0xFCFCFC,  // Cue ball
    1: 0xFFD700, 2: 0x0000FF, 3: 0xFF0000, 4: 0x800080,
    5: 0xFFA500, 6: 0x006400, 7: 0x8B0000, 8: 0x000000,
    9: 0xFFFF00, 10: 0x0000CD, 11: 0xFF4500, 12: 0x9370DB,
    13: 0xFF8C00, 14: 0x228B22, 15: 0xA52A2A
};

// ========================================
// Game State Manager
// ========================================

class GameState {
    constructor() {
        this.reset();
    }

    reset() {
        this.mode = null; // 'ai' or 'two-player'
        this.difficulty = 'medium';
        this.currentPlayer = 1;
        this.players = {
            1: { name: 'اللاعب 1', score: 0, balls: [], type: null },
            2: { name: 'اللاعب 2', score: 0, balls: [], type: null }
        };
        this.gameOver = false;
        this.canShoot = true;
        this.ballsMoving = false;
        this.firstBallHit = false;
        this.foul = false;
    }

    switchPlayer() {
        this.currentPlayer = this.currentPlayer === 1 ? 2 : 1;
        this.updateUI();
    }

    updateUI() {
        // Update turn indicator
        const turnIndicator = document.getElementById('turn-indicator');
        turnIndicator.textContent = `دور ${this.players[this.currentPlayer].name}`;

        // Update player panels
        document.getElementById('player1-panel').classList.toggle('active', this.currentPlayer === 1);
        document.getElementById('player2-panel').classList.toggle('active', this.currentPlayer === 2);

        // Update scores
        document.getElementById('player1-score').textContent = this.players[1].score;
        document.getElementById('player2-score').textContent = this.players[2].score;

        // Update player names
        document.getElementById('player1-name').textContent = this.players[1].name;
        document.getElementById('player2-name').textContent = this.players[2].name;

        // Update pocketed balls display
        this.updateBallsDisplay(1);
        this.updateBallsDisplay(2);
    }

    updateBallsDisplay(player) {
        const container = document.getElementById(`player${player}-balls`);
        container.innerHTML = '';
        this.players[player].balls.forEach(ballNum => {
            const ball = document.createElement('div');
            ball.className = 'ball-icon';
            ball.style.background = `#${BALL_COLORS[ballNum].toString(16).padStart(6, '0')}`;
            container.appendChild(ball);
        });
    }

    addPocketedBall(ballNumber, player) {
        if (!this.players[player].balls.includes(ballNumber)) {
            this.players[player].balls.push(ballNumber);
            this.players[player].score += 10;
            this.updateUI();
        }
    }

    checkWin() {
        // Check if a player has pocketed all their balls and the 8-ball
        for (let player of [1, 2]) {
            const balls = this.players[player].balls;
            if (balls.includes(8)) {
                const type = this.players[player].type;
                if (type === 'solids') {
                    const hasSolids = [1, 2, 3, 4, 5, 6, 7].every(b => balls.includes(b));
                    if (hasSolids) return player;
                } else if (type === 'stripes') {
                    const hasStripes = [9, 10, 11, 12, 13, 14, 15].every(b => balls.includes(b));
                    if (hasStripes) return player;
                }
            }
        }
        return null;
    }
}

// ========================================
// Physics Engine
// ========================================

class PhysicsEngine {
    constructor() {
        this.balls = [];
        this.pockets = this.createPockets();
    }

    createPockets() {
        const w = CONFIG.table.width / 2;
        const l = CONFIG.table.length / 2;
        return [
            { x: -w + 0.05, z: -l + 0.05 },  // Top left
            { x: 0, z: -l },                  // Top middle
            { x: w - 0.05, z: -l + 0.05 },   // Top right
            { x: -w + 0.05, z: l - 0.05 },   // Bottom left
            { x: 0, z: l },                   // Bottom middle
            { x: w - 0.05, z: l - 0.05 }     // Bottom right
        ];
    }

    addBall(ball) {
        this.balls.push(ball);
    }

    update() {
        let anyMoving = false;

        // Update ball positions
        this.balls.forEach(ball => {
            if (ball.pocketed) return;

            // Apply friction
            ball.velocity.x *= CONFIG.ball.friction;
            ball.velocity.z *= CONFIG.ball.friction;

            // Stop very slow balls
            const speed = Math.sqrt(ball.velocity.x ** 2 + ball.velocity.z ** 2);
            if (speed < CONFIG.physics.minSpeed) {
                ball.velocity.x = 0;
                ball.velocity.z = 0;
            }

            // Update position
            ball.position.x += ball.velocity.x * CONFIG.physics.timeStep;
            ball.position.z += ball.velocity.z * CONFIG.physics.timeStep;

            // Wall collision
            this.checkWallCollision(ball);

            if (speed > CONFIG.physics.minSpeed) {
                anyMoving = true;
            }
        });

        // Ball-to-ball collisions
        for (let i = 0; i < this.balls.length; i++) {
            for (let j = i + 1; j < this.balls.length; j++) {
                if (!this.balls[i].pocketed && !this.balls[j].pocketed) {
                    this.checkBallCollision(this.balls[i], this.balls[j]);
                }
            }
        }

        // Check pocket collisions
        this.balls.forEach(ball => {
            if (!ball.pocketed) {
                this.checkPocketCollision(ball);
            }
        });

        return anyMoving;
    }

    checkWallCollision(ball) {
        const w = CONFIG.table.width / 2 - CONFIG.ball.radius;
        const l = CONFIG.table.length / 2 - CONFIG.ball.radius;

        if (ball.position.x > w) {
            ball.position.x = w;
            ball.velocity.x *= -CONFIG.ball.restitution;
        } else if (ball.position.x < -w) {
            ball.position.x = -w;
            ball.velocity.x *= -CONFIG.ball.restitution;
        }

        if (ball.position.z > l) {
            ball.position.z = l;
            ball.velocity.z *= -CONFIG.ball.restitution;
        } else if (ball.position.z < -l) {
            ball.position.z = -l;
            ball.velocity.z *= -CONFIG.ball.restitution;
        }
    }

    checkBallCollision(ball1, ball2) {
        const dx = ball2.position.x - ball1.position.x;
        const dz = ball2.position.z - ball1.position.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        const minDist = CONFIG.ball.radius * 2;

        if (distance < minDist) {
            // Collision detected
            const angle = Math.atan2(dz, dx);
            const sin = Math.sin(angle);
            const cos = Math.cos(angle);

            // Rotate velocities
            const v1 = {
                x: ball1.velocity.x * cos + ball1.velocity.z * sin,
                z: ball1.velocity.z * cos - ball1.velocity.x * sin
            };
            const v2 = {
                x: ball2.velocity.x * cos + ball2.velocity.z * sin,
                z: ball2.velocity.z * cos - ball2.velocity.x * sin
            };

            // Exchange velocities along collision axis
            [v1.x, v2.x] = [v2.x, v1.x];

            // Rotate back
            ball1.velocity.x = v1.x * cos - v1.z * sin;
            ball1.velocity.z = v1.z * cos + v1.x * sin;
            ball2.velocity.x = v2.x * cos - v2.z * sin;
            ball2.velocity.z = v2.z * cos + v2.x * sin;

            // Separate balls
            const overlap = minDist - distance;
            const separateX = (overlap / 2) * cos;
            const separateZ = (overlap / 2) * sin;
            ball1.position.x -= separateX;
            ball1.position.z -= separateZ;
            ball2.position.x += separateX;
            ball2.position.z += separateZ;

            // Apply restitution
            ball1.velocity.x *= CONFIG.ball.restitution;
            ball1.velocity.z *= CONFIG.ball.restitution;
            ball2.velocity.x *= CONFIG.ball.restitution;
            ball2.velocity.z *= CONFIG.ball.restitution;
        }
    }

    checkPocketCollision(ball) {
        this.pockets.forEach(pocket => {
            const dx = ball.position.x - pocket.x;
            const dz = ball.position.z - pocket.z;
            const distance = Math.sqrt(dx * dx + dz * dz);

            if (distance < CONFIG.table.pocketRadius) {
                ball.pocketed = true;
                ball.mesh.visible = false;
                if (ball.number === 0) {
                    // Cue ball pocketed - foul
                    game.onCueBallPocketed();
                } else {
                    game.onBallPocketed(ball.number);
                }
            }
        });
    }
}

// ========================================
// Game Controller
// ========================================

class PoolGame {
    constructor() {
        this.state = new GameState();
        this.physics = new PhysicsEngine();
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.balls = [];
        this.cue = null;
        this.aimAngle = 0;
        this.power = 50;
        this.isAiming = false;
        this.aiTimeout = null;

        this.init();
        this.setupEventListeners();
    }

    init() {
        // Create scene
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0A0A0A);

        // Create camera
        const canvas = document.getElementById('game-canvas');
        const aspect = window.innerWidth / window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 100);
        this.camera.position.set(0, 3, 3);
        this.camera.lookAt(0, 0, 0);

        // Create renderer
        this.renderer = new THREE.WebGLRenderer({
            canvas: canvas,
            antialias: true
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        // Add lights
        this.addLights();

        // Create table
        this.createTable();

        // Create balls
        this.createBalls();

        // Create cue
        this.createCue();

        // Start render loop
        this.animate();
    }

    addLights() {
        // Ambient light
        const ambient = new THREE.AmbientLight(0xffffff, 0.4);
        this.scene.add(ambient);

        // Overhead spotlight
        const spotlight = new THREE.SpotLight(0xffffff, 0.8);
        spotlight.position.set(0, 4, 0);
        spotlight.castShadow = true;
        spotlight.shadow.mapSize.width = 2048;
        spotlight.shadow.mapSize.height = 2048;
        spotlight.angle = Math.PI / 4;
        spotlight.penumbra = 0.3;
        this.scene.add(spotlight);

        // Fill lights
        const fill1 = new THREE.DirectionalLight(0xffffff, 0.3);
        fill1.position.set(2, 2, 2);
        this.scene.add(fill1);

        const fill2 = new THREE.DirectionalLight(0xffffff, 0.2);
        fill2.position.set(-2, 2, -2);
        this.scene.add(fill2);
    }

    createTable() {
        // Table felt (playing surface)
        const feltGeometry = new THREE.BoxGeometry(
            CONFIG.table.width,
            0.02,
            CONFIG.table.length
        );
        const feltMaterial = new THREE.MeshStandardMaterial({
            color: CONFIG.table.feltColor,
            roughness: 0.8,
            metalness: 0.1
        });
        const felt = new THREE.Mesh(feltGeometry, feltMaterial);
        felt.receiveShadow = true;
        this.scene.add(felt);

        // Table frame
        const frameThickness = 0.1;
        const frameHeight = 0.05;

        // Create frame pieces
        const frames = [
            // Long sides
            { w: CONFIG.table.width + frameThickness * 2, h: frameHeight, l: frameThickness, x: 0, z: -CONFIG.table.length / 2 - frameThickness / 2 },
            { w: CONFIG.table.width + frameThickness * 2, h: frameHeight, l: frameThickness, x: 0, z: CONFIG.table.length / 2 + frameThickness / 2 },
            // Short sides
            { w: frameThickness, h: frameHeight, l: CONFIG.table.length, x: -CONFIG.table.width / 2 - frameThickness / 2, z: 0 },
            { w: frameThickness, h: frameHeight, l: CONFIG.table.length, x: CONFIG.table.width / 2 + frameThickness / 2, z: 0 }
        ];

        const frameMaterial = new THREE.MeshStandardMaterial({
            color: CONFIG.table.woodColor,
            roughness: 0.3,
            metalness: 0.2
        });

        frames.forEach(f => {
            const geometry = new THREE.BoxGeometry(f.w, f.h, f.l);
            const mesh = new THREE.Mesh(geometry, frameMaterial);
            mesh.position.set(f.x, f.h / 2, f.z);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
        });

        // Create pockets
        const pocketGeometry = new THREE.CylinderGeometry(
            CONFIG.table.pocketRadius,
            CONFIG.table.pocketRadius,
            0.05,
            16
        );
        const pocketMaterial = new THREE.MeshStandardMaterial({
            color: 0x000000,
            roughness: 0.9
        });

        this.physics.pockets.forEach(pocket => {
            const mesh = new THREE.Mesh(pocketGeometry, pocketMaterial);
            mesh.position.set(pocket.x, -0.02, pocket.z);
            this.scene.add(mesh);
        });
    }

    createBalls() {
        const geometry = new THREE.SphereGeometry(CONFIG.ball.radius, 32, 32);

        // Ball positions for 8-ball rack
        const positions = this.getRackPositions();

        for (let i = 0; i < 16; i++) {
            const material = new THREE.MeshStandardMaterial({
                color: BALL_COLORS[i],
                roughness: 0.3,
                metalness: 0.6
            });

            const mesh = new THREE.Mesh(geometry, material);
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            const ball = {
                number: i,
                mesh: mesh,
                position: i === 0 ? { x: -0.5, z: 0 } : positions[i - 1],
                velocity: { x: 0, z: 0 },
                pocketed: false
            };

            mesh.position.set(ball.position.x, CONFIG.ball.radius, ball.position.z);
            this.scene.add(mesh);
            this.balls.push(ball);
            this.physics.addBall(ball);
        }
    }

    getRackPositions() {
        const positions = [];
        const startX = 0.5;
        const startZ = 0;
        const spacing = CONFIG.ball.radius * 2.05;

        let row = 0;
        let col = 0;
        const ballOrder = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];

        ballOrder.forEach(() => {
            const x = startX + row * spacing * Math.cos(Math.PI / 6);
            const z = startZ + col * spacing - (row * spacing * Math.sin(Math.PI / 6));
            positions.push({ x, z });

            col++;
            if (col > row) {
                row++;
                col = 0;
            }
        });

        return positions;
    }

    createCue() {
        const cueGroup = new THREE.Group();

        // Cue stick
        const stickGeometry = new THREE.CylinderGeometry(0.01, 0.008, 1.2, 16);
        const stickMaterial = new THREE.MeshStandardMaterial({
            color: 0x8B4513,
            roughness: 0.5,
            metalness: 0.1
        });
        const stick = new THREE.Mesh(stickGeometry, stickMaterial);
        stick.rotation.z = Math.PI / 2;
        stick.position.x = -0.7;
        cueGroup.add(stick);

        // Cue tip
        const tipGeometry = new THREE.CylinderGeometry(0.008, 0.01, 0.05, 16);
        const tipMaterial = new THREE.MeshStandardMaterial({
            color: 0x4169E1,
            roughness: 0.7
        });
        const tip = new THREE.Mesh(tipGeometry, tipMaterial);
        tip.rotation.z = Math.PI / 2;
        tip.position.x = -1.3;
        cueGroup.add(tip);

        this.cue = cueGroup;
        this.cue.visible = false;
        this.scene.add(this.cue);
    }

    updateCuePosition() {
        const cueBall = this.balls[0];
        if (cueBall.pocketed) {
            this.cue.visible = false;
            return;
        }

        this.cue.visible = this.state.canShoot && !this.state.ballsMoving;
        this.cue.position.set(cueBall.position.x, CONFIG.ball.radius, cueBall.position.z);
        this.cue.rotation.y = this.aimAngle;
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        // Update physics
        const ballsMoving = this.physics.update();
        this.state.ballsMoving = ballsMoving;

        // Update ball meshes
        this.balls.forEach(ball => {
            if (!ball.pocketed) {
                ball.mesh.position.set(ball.position.x, CONFIG.ball.radius, ball.position.z);
            }
        });

        // Update cue position
        this.updateCuePosition();

        // Check if turn is over
        if (this.state.ballsMoving === false && this.wasMoving) {
            this.onTurnEnd();
        }
        this.wasMoving = ballsMoving;

        // Update shoot button
        const shootBtn = document.getElementById('shoot-btn');
        shootBtn.disabled = !this.state.canShoot || this.state.ballsMoving;

        this.renderer.render(this.scene, this.camera);
    }

    shoot() {
        if (!this.state.canShoot || this.state.ballsMoving) return;

        const cueBall = this.balls[0];
        if (cueBall.pocketed) return;

        const powerFactor = this.power / 100;
        const speed = powerFactor * CONFIG.physics.maxSpeed;

        cueBall.velocity.x = -Math.cos(this.aimAngle) * speed;
        cueBall.velocity.z = -Math.sin(this.aimAngle) * speed;

        this.state.canShoot = false;
        this.state.ballsMoving = true;
    }

    onBallPocketed(ballNumber) {
        const currentPlayer = this.state.currentPlayer;
        
        // Assign ball types if not yet assigned
        if (!this.state.players[currentPlayer].type) {
            if (ballNumber >= 1 && ballNumber <= 7) {
                this.state.players[currentPlayer].type = 'solids';
                this.state.players[currentPlayer === 1 ? 2 : 1].type = 'stripes';
            } else if (ballNumber >= 9 && ballNumber <= 15) {
                this.state.players[currentPlayer].type = 'stripes';
                this.state.players[currentPlayer === 1 ? 2 : 1].type = 'solids';
            }
        }

        this.state.addPocketedBall(ballNumber, currentPlayer);
    }

    onCueBallPocketed() {
        this.state.foul = true;
        // Respawn cue ball
        setTimeout(() => {
            const cueBall = this.balls[0];
            cueBall.pocketed = false;
            cueBall.position = { x: -0.5, z: 0 };
            cueBall.velocity = { x: 0, z: 0 };
            cueBall.mesh.visible = true;
        }, 1000);
    }

    onTurnEnd() {
        // Check for win
        const winner = this.state.checkWin();
        if (winner) {
            this.endGame(winner);
            return;
        }

        // Switch player if foul or no balls pocketed
        if (this.state.foul) {
            this.state.foul = false;
            this.state.switchPlayer();
        } else {
            // Check if player pocketed their ball
            // If not, switch player
            this.state.switchPlayer();
        }

        this.state.canShoot = true;

        // AI turn
        if (this.state.mode === 'ai' && this.state.currentPlayer === 2) {
            this.aiTurn();
        }
    }

    aiTurn() {
        const difficulty = CONFIG.ai[this.state.difficulty];
        
        this.aiTimeout = setTimeout(() => {
            // Simple AI: aim at random ball with some accuracy
            const targetBalls = this.balls.filter(b => !b.pocketed && b.number !== 0);
            if (targetBalls.length === 0) return;

            const target = targetBalls[Math.floor(Math.random() * targetBalls.length)];
            const cueBall = this.balls[0];
            
            let targetAngle = Math.atan2(
                target.position.z - cueBall.position.z,
                target.position.x - cueBall.position.x
            );

            // Add inaccuracy based on difficulty
            const inaccuracy = (1 - difficulty.accuracy) * (Math.random() - 0.5) * Math.PI / 4;
            this.aimAngle = targetAngle + inaccuracy;

            // Set random power
            this.power = 50 + Math.random() * 30;
            document.getElementById('power-fill').style.width = this.power + '%';

            // Shoot after a delay
            setTimeout(() => {
                this.shoot();
            }, 500);
        }, difficulty.thinkTime);
    }

    endGame(winner) {
        this.state.gameOver = true;
        const modal = document.getElementById('game-over-modal');
        const winnerText = document.getElementById('winner-text');
        const statsText = document.getElementById('game-stats');

        winnerText.textContent = `🏆 ${this.state.players[winner].name} فاز!`;
        statsText.innerHTML = `
            <p>${this.state.players[1].name}: ${this.state.players[1].score} نقطة</p>
            <p>${this.state.players[2].name}: ${this.state.players[2].score} نقطة</p>
        `;

        modal.classList.remove('hidden');
    }

    setupEventListeners() {
        const canvas = document.getElementById('game-canvas');

        // Mouse/Touch aiming
        let isDragging = false;

        const getInputPosition = (e) => {
            const rect = canvas.getBoundingClientRect();
            const x = (e.clientX || e.touches[0].clientX) - rect.left;
            const y = (e.clientY || e.touches[0].clientY) - rect.top;
            return { x, y };
        };

        const updateAim = (e) => {
            if (!this.state.canShoot || this.state.ballsMoving) return;
            
            const pos = getInputPosition(e);
            const rect = canvas.getBoundingClientRect();
            
            // Convert screen to world coordinates (simplified)
            const centerX = rect.width / 2;
            const centerY = rect.height / 2;
            
            const dx = pos.x - centerX;
            const dy = pos.y - centerY;
            
            this.aimAngle = Math.atan2(dy / 100, dx / 100);
        };

        canvas.addEventListener('mousedown', (e) => {
            isDragging = true;
            updateAim(e);
        });

        canvas.addEventListener('mousemove', (e) => {
            if (isDragging) {
                updateAim(e);
            }
        });

        canvas.addEventListener('mouseup', () => {
            isDragging = false;
        });

        canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            isDragging = true;
            updateAim(e);
        });

        canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();
            if (isDragging) {
                updateAim(e);
            }
        });

        canvas.addEventListener('touchend', () => {
            isDragging = false;
        });

        // Power slider
        const powerSlider = document.getElementById('power-slider');
        const powerFill = document.getElementById('power-fill');
        
        powerSlider.addEventListener('input', (e) => {
            this.power = parseInt(e.target.value);
            powerFill.style.width = this.power + '%';
        });

        // Shoot button
        document.getElementById('shoot-btn').addEventListener('click', () => {
            this.shoot();
        });

        // Reset button
        document.getElementById('reset-btn').addEventListener('click', () => {
            this.resetBalls();
        });

        // Menu button
        document.getElementById('menu-btn').addEventListener('click', () => {
            document.getElementById('pause-modal').classList.remove('hidden');
        });

        // Window resize
        window.addEventListener('resize', () => {
            const aspect = window.innerWidth / window.innerHeight;
            this.camera.aspect = aspect;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });
    }

    resetBalls() {
        // Reset to initial positions
        const positions = this.getRackPositions();
        
        this.balls.forEach((ball, i) => {
            ball.pocketed = false;
            ball.velocity = { x: 0, z: 0 };
            ball.position = i === 0 ? { x: -0.5, z: 0 } : positions[i - 1];
            ball.mesh.visible = true;
        });
    }

    startGame(mode, difficulty = 'medium') {
        this.state.reset();
        this.state.mode = mode;
        this.state.difficulty = difficulty;

        if (mode === 'ai') {
            this.state.players[2].name = 'الكمبيوتر';
        }

        this.resetBalls();
        this.state.updateUI();

        // Show game container
        document.getElementById('splash-screen').classList.remove('active');
        document.getElementById('game-container').classList.add('active');
    }
}

// ========================================
// UI Event Handlers
// ========================================

let game;

document.addEventListener('DOMContentLoaded', () => {
    // Initialize game (but don't start)
    game = new PoolGame();

    // Menu buttons
    document.querySelectorAll('.menu-btn[data-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.mode;
            if (mode === 'ai') {
                // Show difficulty selector
                document.querySelector('.menu-buttons').style.display = 'none';
                document.getElementById('difficulty-selector').classList.remove('hidden');
            } else {
                game.startGame(mode);
            }
        });
    });

    // Difficulty buttons
    document.querySelectorAll('.difficulty-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const level = btn.dataset.level;
            game.startGame('ai', level);
        });
    });

    // Back button
    document.querySelector('.back-btn').addEventListener('click', () => {
        document.querySelector('.menu-buttons').style.display = 'flex';
        document.getElementById('difficulty-selector').classList.add('hidden');
    });

    // Modal buttons
    document.getElementById('play-again-btn').addEventListener('click', () => {
        document.getElementById('game-over-modal').classList.add('hidden');
        game.startGame(game.state.mode, game.state.difficulty);
    });

    document.getElementById('main-menu-btn').addEventListener('click', () => {
        document.getElementById('game-over-modal').classList.add('hidden');
        document.getElementById('game-container').classList.remove('active');
        document.getElementById('splash-screen').classList.add('active');
        document.querySelector('.menu-buttons').style.display = 'flex';
        document.getElementById('difficulty-selector').classList.add('hidden');
    });

    document.getElementById('resume-btn').addEventListener('click', () => {
        document.getElementById('pause-modal').classList.add('hidden');
    });

    document.getElementById('restart-btn').addEventListener('click', () => {
        document.getElementById('pause-modal').classList.add('hidden');
        game.startGame(game.state.mode, game.state.difficulty);
    });

    document.getElementById('exit-btn').addEventListener('click', () => {
        document.getElementById('pause-modal').classList.add('hidden');
        document.getElementById('game-container').classList.remove('active');
        document.getElementById('splash-screen').classList.add('active');
    });
});
