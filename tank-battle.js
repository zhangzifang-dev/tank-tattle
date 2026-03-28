const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
canvas.width = 780;
canvas.height = 560;

let gameRunning = false;
let currentLevel = 1;
let player;
let enemies = [];
let bullets = [];
let obstacles = [];
let particles = [];
let mousePos = { x: 0, y: 0 };
let mouseDown = false;
let keys = {};

const TANK_SIZE = 40;
const BULLET_SIZE = 8;
const OBSTACLE_SIZE = 20;

const BASE_PLAYER_SPEED = 3;
const BASE_ENEMY_SPEED = 1.5;
const BASE_FIRE_RATE = 300;

class AudioSystem {
    constructor() {
        this.context = null;
        this.initialized = false;
    }

    init() {
        if (this.initialized) return;
        try {
            this.context = new (window.AudioContext || window.webkitAudioContext)();
            this.initialized = true;
        } catch (e) {
            console.warn('Audio initialization failed:', e);
        }
    }

    playShoot() {
        if (!this.context) return;
        const oscillator = this.context.createOscillator();
        const gainNode = this.context.createGain();
        const filter = this.context.createBiquadFilter();

        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(220, this.context.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(110, this.context.currentTime + 0.1);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, this.context.currentTime);
        filter.frequency.exponentialRampToValueAtTime(200, this.context.currentTime + 0.2);

        gainNode.gain.setValueAtTime(0.3, this.context.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, this.context.currentTime + 0.2);

        oscillator.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(this.context.destination);

        oscillator.start(this.context.currentTime);
        oscillator.stop(this.context.currentTime + 0.2);
    }

    playExplosion() {
        if (!this.context) return;
        const bufferSize = this.context.sampleRate * 0.5;
        const buffer = this.context.createBuffer(1, bufferSize, this.context.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.1));
        }

        const source = this.context.createBufferSource();
        const gainNode = this.context.createGain();
        const filter = this.context.createBiquadFilter();

        source.buffer = buffer;
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2000, this.context.currentTime);
        filter.frequency.exponentialRampToValueAtTime(100, this.context.currentTime + 0.5);

        gainNode.gain.setValueAtTime(0.5, this.context.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, this.context.currentTime + 0.5);

        source.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(this.context.destination);

        source.start();
    }
}

const audioSystem = new AudioSystem();

class Particle {
    constructor(x, y, color, type = 'explosion') {
        this.x = x;
        this.y = y;
        this.color = color;
        this.type = type;
        
        if (type === 'explosion') {
            this.size = Math.random() * 8 + 4;
            this.speedX = (Math.random() - 0.5) * 8;
            this.speedY = (Math.random() - 0.5) * 8;
            this.life = 60;
            this.maxLife = 60;
            this.decay = 0.92;
        } else if (type === 'muzzle') {
            this.size = Math.random() * 6 + 3;
            this.speedX = (Math.random() - 0.5) * 3;
            this.speedY = (Math.random() - 0.5) * 3;
            this.life = 20;
            this.maxLife = 20;
            this.decay = 0.85;
        }
    }

    update() {
        this.x += this.speedX;
        this.y += this.speedY;
        this.speedX *= this.decay;
        this.speedY *= this.decay;
        this.life--;
        this.size *= 0.97;
    }

    draw() {
        const alpha = this.life / this.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        
        if (this.type === 'explosion') {
            ctx.shadowBlur = 20;
            ctx.shadowColor = this.color;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size * 1.5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}

class Bullet {
    constructor(x, y, angle, isPlayerBullet) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        this.isPlayerBullet = isPlayerBullet;
        this.speed = 6;
        this.size = BULLET_SIZE;
        this.trail = [];
    }

    update() {
        this.trail.push({ x: this.x, y: this.y, alpha: 1 });
        if (this.trail.length > 10) {
            this.trail.shift();
        }

        this.x += Math.sin(this.angle) * this.speed;
        this.y -= Math.cos(this.angle) * this.speed;

        this.trail.forEach(t => t.alpha *= 0.8);
    }

    draw() {
        ctx.save();
        
        this.trail.forEach((t, i) => {
            ctx.globalAlpha = t.alpha * 0.3;
            ctx.fillStyle = this.isPlayerBullet ? '#00ff00' : '#ff4444';
            ctx.beginPath();
            ctx.arc(t.x, t.y, this.size * 0.5 * (i / this.trail.length), 0, Math.PI * 2);
            ctx.fill();
        });

        ctx.globalAlpha = 1;
        ctx.shadowBlur = 15;
        ctx.shadowColor = this.isPlayerBullet ? '#00ff00' : '#ff4444';
        ctx.fillStyle = this.isPlayerBullet ? '#00ff00' : '#ff4444';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size * 0.4, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.restore();
    }
}

class Tank {
    constructor(x, y, isPlayer, level) {
        this.x = x;
        this.y = y;
        this.isPlayer = isPlayer;
        this.angle = isPlayer ? -Math.PI / 2 : Math.PI / 2;
        this.size = TANK_SIZE;
        this.maxHealth = isPlayer ? 100 : 30;
        this.health = this.maxHealth;
        this.lastFireTime = 0;
        
        this.speedMultiplier = 1 + (level - 1) * 0.03;
        this.fireRateMultiplier = 1 - (level - 1) * 0.02;
        this.aiLevel = Math.min(level, 10);
    }

    get speed() {
        return (this.isPlayer ? BASE_PLAYER_SPEED : BASE_ENEMY_SPEED) * this.speedMultiplier;
    }

    get fireRate() {
        return BASE_FIRE_RATE * this.fireRateMultiplier;
    }

    move(direction) {
        const newX = this.x;
        const newY = this.y;

        switch (direction) {
            case 'up':
                this.y = Math.max(0, this.y - this.speed);
                break;
            case 'down':
                this.y = Math.min(canvas.height - this.size, this.y + this.speed);
                break;
            case 'left':
                this.x = Math.max(0, this.x - this.speed);
                break;
            case 'right':
                this.x = Math.min(canvas.width - this.size, this.x + this.speed);
                break;
        }

        if (this.checkObstacleCollision()) {
            this.x = newX;
            this.y = newY;
        }
    }

    moveTo(targetX, targetY) {
        const centerX = this.x + this.size / 2;
        const centerY = this.y + this.size / 2;
        
        const dx = targetX - centerX;
        const dy = targetY - centerY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance > this.speed) {
            const moveX = (dx / distance) * this.speed;
            const moveY = (dy / distance) * this.speed;
            
            const newX = this.x + moveX;
            const newY = this.y + moveY;
            
            const oldX = this.x;
            const oldY = this.y;
            
            this.x = Math.max(0, Math.min(canvas.width - this.size, newX));
            this.y = Math.max(0, Math.min(canvas.height - this.size, newY));
            
            if (this.checkObstacleCollision()) {
                this.x = oldX;
                this.y = oldY;
            }
        }

        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        
        if (absDx > absDy) {
            this.direction = dx > 0 ? 'right' : 'left';
        } else {
            this.direction = dy > 0 ? 'down' : 'up';
        }
    }

    checkObstacleCollision() {
        for (let obs of obstacles) {
            if (!obs.destroyed) {
                if (this.x < obs.x + obs.width &&
                    this.x + this.size > obs.x &&
                    this.y < obs.y + obs.height &&
                    this.y + this.size > obs.y) {
                    return true;
                }
            }
        }
        return false;
    }

    fire() {
        const now = Date.now();
        if (now - this.lastFireTime < this.fireRate) return null;

        this.lastFireTime = now;
        
        const centerX = this.x + this.size / 2;
        const centerY = this.y + this.size / 2;
        const turretLength = this.size / 2 + 10;
        
        const bulletX = centerX + Math.sin(this.angle) * turretLength;
        const bulletY = centerY - Math.cos(this.angle) * turretLength;

        const bullet = new Bullet(bulletX, bulletY, this.angle, this.isPlayer);
        
        for (let i = 0; i < 8; i++) {
            particles.push(new Particle(bulletX, bulletY, 
                this.isPlayer ? '#00ff00' : '#ff4444', 'muzzle'));
        }

        audioSystem.playShoot();
        return bullet;
    }

    takeDamage(amount) {
        this.health -= amount;
        
        for (let i = 0; i < 5; i++) {
            particles.push(new Particle(
                this.x + Math.random() * this.size,
                this.y + Math.random() * this.size,
                this.isPlayer ? '#00ffff' : '#ff6600'
            ));
        }

        if (this.health <= 0) {
            this.explode();
            return true;
        }
        return false;
    }

    explode() {
        audioSystem.playExplosion();
        
        for (let i = 0; i < 30; i++) {
            const colors = ['#ff6600', '#ffcc00', '#ff4444', '#ffaa00'];
            particles.push(new Particle(
                this.x + this.size / 2,
                this.y + this.size / 2,
                colors[Math.floor(Math.random() * colors.length)]
            ));
        }
    }

    draw() {
        ctx.save();
        
        const centerX = this.x + this.size / 2;
        const centerY = this.y + this.size / 2;

        ctx.translate(centerX, centerY);
        ctx.rotate(this.angle);

        const baseColor = this.isPlayer ? '#4a9eff' : '#ff4444';
        const darkColor = this.isPlayer ? '#2d7dd2' : '#cc0000';
        
        ctx.shadowBlur = this.isPlayer ? 15 : 10;
        ctx.shadowColor = baseColor;
        
        ctx.fillStyle = baseColor;
        ctx.fillRect(-this.size / 2, -this.size / 2, this.size, this.size);
        
        ctx.fillStyle = darkColor;
        ctx.fillRect(-this.size / 2 + 5, -this.size / 2 + 5, this.size - 10, this.size - 10);
        
        ctx.fillStyle = baseColor;
        ctx.fillRect(-3, -this.size / 2 - 10, 6, this.size / 2 + 5);
        
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -this.size / 2, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        if (!this.isPlayer) {
            const healthPercent = this.health / this.maxHealth;
            ctx.fillStyle = '#333';
            ctx.fillRect(this.x, this.y - 10, this.size, 5);
            
            const healthColor = healthPercent > 0.5 ? '#00ff00' : healthPercent > 0.25 ? '#ffff00' : '#ff0000';
            ctx.fillStyle = healthColor;
            ctx.fillRect(this.x, this.y - 10, this.size * healthPercent, 5);
        }
    }
}

class EnemyTank extends Tank {
    constructor(x, y, level) {
        super(x, y, false, level);
        this.moveTimer = 0;
        this.moveDirection = 'down';
        this.fireTimer = 0;
        this.changeDirectionTimer = 0;
        this.targetAngle = Math.PI / 2;
    }

    fire(player) {
        const now = Date.now();
        if (now - this.lastFireTime < this.fireRate) return null;

        this.lastFireTime = now;
        
        const centerX = this.x + this.size / 2;
        const centerY = this.y + this.size / 2;
        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const fireAngle = Math.atan2(dy, dx) + Math.PI / 2;
        
        const turretLength = this.size / 2 + 10;
        
        const bulletX = centerX + Math.sin(fireAngle) * turretLength;
        const bulletY = centerY - Math.cos(fireAngle) * turretLength;

        const bullet = new Bullet(bulletX, bulletY, fireAngle, this.isPlayer);
        
        for (let i = 0; i < 8; i++) {
            particles.push(new Particle(bulletX, bulletY, 
                this.isPlayer ? '#00ff00' : '#ff4444', 'muzzle'));
        }

        audioSystem.playShoot();
        return bullet;
    }

    update(player, enemies) {
        this.moveTimer++;
        this.fireTimer++;
        this.changeDirectionTimer++;

        const dx = player.x - this.x;
        const dy = player.y - this.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        const targetAngle = Math.atan2(dy, dx) + Math.PI / 2;
        let angleDiff = targetAngle - this.angle;
        
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        
        const rotationSpeed = 0.05 + this.aiLevel * 0.01;
        if (Math.abs(angleDiff) > rotationSpeed) {
            this.angle += angleDiff > 0 ? rotationSpeed : -rotationSpeed;
        } else {
            this.angle = targetAngle;
        }

        if (this.changeDirectionTimer > 60 - this.aiLevel * 3) {
            this.changeDirectionTimer = 0;
            
            if (this.aiLevel >= 3) {
                if (Math.abs(dx) > Math.abs(dy)) {
                    this.moveDirection = dx > 0 ? 'right' : 'left';
                } else {
                    this.moveDirection = dy > 0 ? 'down' : 'up';
                }
            } else {
                const directions = ['up', 'down', 'left', 'right'];
                this.moveDirection = directions[Math.floor(Math.random() * directions.length)];
            }
        }

        if (this.aiLevel >= 2) {
            const prevX = this.x;
            const prevY = this.y;
            this.move(this.moveDirection);
            
            if (Math.abs(this.x - prevX) < 1 && Math.abs(this.y - prevY) < 1) {
                const directions = ['up', 'down', 'left', 'right'];
                this.moveDirection = directions[Math.floor(Math.random() * directions.length)];
            }
        } else {
            this.move(this.moveDirection);
        }

        if (this.fireTimer > 90 - this.aiLevel * 5) {
            this.fireTimer = 0;
            
            if (distance < 300 || this.aiLevel >= 5) {
                const bullet = this.fire(player);
                if (bullet) {
                    bullets.push(bullet);
                }
            }
        }
    }
}

class Obstacle {
    constructor(x, y, width, height) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.maxHealth = Math.ceil((width * height) / (OBSTACLE_SIZE * OBSTACLE_SIZE));
        this.health = this.maxHealth;
        this.destroyed = false;
        this.segments = [];
        
        for (let row = 0; row < height / OBSTACLE_SIZE; row++) {
            for (let col = 0; col < width / OBSTACLE_SIZE; col++) {
                this.segments.push({
                    x: x + col * OBSTACLE_SIZE,
                    y: y + row * OBSTACLE_SIZE,
                    health: 1
                });
            }
        }
    }

    takeDamage() {
        const aliveSegments = this.segments.filter(s => s.health > 0);
        if (aliveSegments.length === 0) return true;

        const randomIndex = Math.floor(Math.random() * aliveSegments.length);
        aliveSegments[randomIndex].health = 0;
        
        const segment = aliveSegments[randomIndex];
        for (let i = 0; i < 8; i++) {
            particles.push(new Particle(
                segment.x + OBSTACLE_SIZE / 2,
                segment.y + OBSTACLE_SIZE / 2,
                '#8b7355'
            ));
        }

        this.health--;
        return this.health <= 0;
    }

    draw() {
        ctx.save();
        ctx.shadowBlur = 3;
        ctx.shadowColor = '#5a4a3a';

        this.segments.forEach(segment => {
            if (segment.health > 0) {
                const gradient = ctx.createLinearGradient(
                    segment.x, segment.y,
                    segment.x + OBSTACLE_SIZE, segment.y + OBSTACLE_SIZE
                );
                gradient.addColorStop(0, '#8b7355');
                gradient.addColorStop(0.5, '#a08060');
                gradient.addColorStop(1, '#6b5545');
                
                ctx.fillStyle = gradient;
                ctx.fillRect(segment.x, segment.y, OBSTACLE_SIZE - 1, OBSTACLE_SIZE - 1);
                
                ctx.strokeStyle = '#5a4a3a';
                ctx.strokeRect(segment.x, segment.y, OBSTACLE_SIZE - 1, OBSTACLE_SIZE - 1);
            }
        });

        ctx.restore();
    }
}

function generateMap(level) {
    obstacles = [];
    
    const numObstacles = 15 + level * 2;
    const minSize = OBSTACLE_SIZE;
    const maxSize = OBSTACLE_SIZE * 3;

    for (let i = 0; i < numObstacles; i++) {
        let attempts = 0;
        let placed = false;

        while (attempts < 50 && !placed) {
            attempts++;
            
            const width = (Math.floor(Math.random() * 3) + 1) * OBSTACLE_SIZE;
            const height = (Math.floor(Math.random() * 3) + 1) * OBSTACLE_SIZE;
            const x = Math.floor(Math.random() * (canvas.width - width) / OBSTACLE_SIZE) * OBSTACLE_SIZE;
            const y = Math.floor(Math.random() * (canvas.height - height) / OBSTACLE_SIZE) * OBSTACLE_SIZE;

            const safeZoneLeft = 0;
            const safeZoneRight = 150;
            const safeZoneTop = 0;
            const safeZoneBottom = 150;

            if (x < safeZoneRight && x + width > safeZoneLeft &&
                y < safeZoneBottom && y + height > safeZoneTop) {
                continue;
            }

            const overlaps = obstacles.some(obs => 
                x < obs.x + obs.width &&
                x + width > obs.x &&
                y < obs.y + obs.height &&
                y + height > obs.y
            );

            if (!overlaps) {
                obstacles.push(new Obstacle(x, y, width, height));
                placed = true;
            }
        }
    }
}

function findSafeSpawnPosition(size) {
    let attempts = 0;
    
    while (attempts < 100) {
        attempts++;
        
        const x = Math.floor(Math.random() * (canvas.width - size) / OBSTACLE_SIZE) * OBSTACLE_SIZE;
        const y = Math.floor(Math.random() * (canvas.height - size) / OBSTACLE_SIZE) * OBSTACLE_SIZE;

        const inObstacle = obstacles.some(obs => 
            !obs.destroyed &&
            x < obs.x + obs.width &&
            x + size > obs.x &&
            y < obs.y + obs.height &&
            y + size > obs.y
        );

        if (!inObstacle) {
            const nearPlayer = player &&
                Math.abs(x - player.x) < 200 &&
                Math.abs(y - player.y) < 200;

            if (!nearPlayer) {
                return { x, y };
            }
        }
    }

    return { x: 20, y: 20 };
}

function initializeLevel(level) {
    currentLevel = level;
    
    generateMap(level);
    
    player = new Tank(50, 50, true, level);
    
    enemies = [];
    bullets = [];
    particles = [];

    const numEnemies = 3 + level - 1;

    for (let i = 0; i < numEnemies; i++) {
        const pos = findSafeSpawnPosition(TANK_SIZE);
        enemies.push(new EnemyTank(pos.x, pos.y, level));
    }

    updateUI();
}

function updateUI() {
    document.getElementById('level-display').textContent = currentLevel;
    document.getElementById('enemies-display').textContent = enemies.length;
    
    const healthPercent = (player.health / player.maxHealth) * 100;
    document.getElementById('health-fill').style.width = healthPercent + '%';
}

function showMessage(title, text, buttons) {
    document.getElementById('message-title').textContent = title;
    document.getElementById('message-text').textContent = text;
    
    const startBtn = document.getElementById('start-btn');
    const nextLevelBtn = document.getElementById('next-level-btn');
    const restartBtn = document.getElementById('restart-btn');

    startBtn.style.display = 'none';
    nextLevelBtn.style.display = 'none';
    restartBtn.style.display = 'none';

    buttons.forEach(btn => {
        if (btn === 'start') startBtn.style.display = 'inline-block';
        if (btn === 'next') nextLevelBtn.style.display = 'inline-block';
        if (btn === 'restart') restartBtn.style.display = 'inline-block';
    });

    document.getElementById('message-overlay').style.display = 'flex';
}

function hideMessage() {
    document.getElementById('message-overlay').style.display = 'none';
}

function startGame() {
    audioSystem.init();
    hideMessage();
    currentLevel = 1;
    initializeLevel(currentLevel);
    gameRunning = true;
    gameLoop();
}

function nextLevel() {
    hideMessage();
    initializeLevel(currentLevel + 1);
    gameRunning = true;
    gameLoop();
}

function restartGame() {
    hideMessage();
    initializeLevel(1);
    gameRunning = true;
    gameLoop();
}

function checkLevelComplete() {
    if (enemies.length === 0) {
        gameRunning = false;
        showMessage(
            '恭喜通关！',
            `第 ${currentLevel} 关完成！是否继续挑战下一关？`,
            ['next', 'restart']
        );
    }
}

function gameOver() {
    gameRunning = false;
    showMessage(
        '游戏结束',
        `你在第 ${currentLevel} 关被击败了！`,
        ['restart']
    );
}

function checkCollisions() {
    bullets.forEach((bullet, bulletIndex) => {
        if (bullet.x < 0 || bullet.x > canvas.width || 
            bullet.y < 0 || bullet.y > canvas.height) {
            bullets.splice(bulletIndex, 1);
            return;
        }

        obstacles.forEach(obstacle => {
            if (!obstacle.destroyed &&
                bullet.x > obstacle.x && bullet.x < obstacle.x + obstacle.width &&
                bullet.y > obstacle.y && bullet.y < obstacle.y + obstacle.height) {
                
                bullets.splice(bulletIndex, 1);
                const destroyed = obstacle.takeDamage();
                if (destroyed) {
                    obstacle.destroyed = true;
                }
                return;
            }
        });

        if (bullet.isPlayerBullet) {
            enemies.forEach((enemy, enemyIndex) => {
                if (bullet.x > enemy.x && bullet.x < enemy.x + enemy.size &&
                    bullet.y > enemy.y && bullet.y < enemy.y + enemy.size) {
                    
                    bullets.splice(bulletIndex, 1);
                    const destroyed = enemy.takeDamage(25);
                    
                    if (destroyed) {
                        enemies.splice(enemyIndex, 1);
                        updateUI();
                        checkLevelComplete();
                    }
                    return;
                }
            });
        } else {
            if (bullet.x > player.x && bullet.x < player.x + player.size &&
                bullet.y > player.y && bullet.y < player.y + player.size) {
                
                bullets.splice(bulletIndex, 1);
                const destroyed = player.takeDamage(20);
                updateUI();
                
                if (destroyed) {
                    gameOver();
                }
            }
        }
    });
}

function update() {
    const rect = canvas.getBoundingClientRect();
    const canvasMouseX = mousePos.x - rect.left;
    const canvasMouseY = mousePos.y - rect.top;
    
    const centerX = player.x + player.size / 2;
    const centerY = player.y + player.size / 2;
    const dx = canvasMouseX - centerX;
    const dy = canvasMouseY - centerY;
    
    player.angle = Math.atan2(dy, dx) + Math.PI / 2;
    
    if (keys['w'] || keys['W']) {
        player.move('up');
    }
    if (keys['s'] || keys['S']) {
        player.move('down');
    }
    if (keys['a'] || keys['A']) {
        player.move('left');
    }
    if (keys['d'] || keys['D']) {
        player.move('right');
    }
    
    if (mouseDown) {
        const bullet = player.fire();
        if (bullet) {
            bullets.push(bullet);
        }
    }

    enemies.forEach(enemy => {
        enemy.update(player, enemies);
    });

    bullets.forEach(bullet => bullet.update());
    
    particles = particles.filter(p => {
        p.update();
        return p.life > 0;
    });

    checkCollisions();
}

function draw() {
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#2a2a2a';
    ctx.lineWidth = 1;
    for (let i = 0; i < canvas.width; i += OBSTACLE_SIZE) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, canvas.height);
        ctx.stroke();
    }
    for (let i = 0; i < canvas.height; i += OBSTACLE_SIZE) {
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(canvas.width, i);
        ctx.stroke();
    }

    obstacles.forEach(obstacle => {
        if (!obstacle.destroyed) {
            obstacle.draw();
        }
    });

    bullets.forEach(bullet => bullet.draw());
    
    particles.forEach(p => p.draw());
    
    enemies.forEach(enemy => enemy.draw());
    
    if (player && player.health > 0) {
        player.draw();
    }
}

function gameLoop() {
    if (!gameRunning) return;

    update();
    draw();
    requestAnimationFrame(gameLoop);
}

canvas.addEventListener('mousemove', (e) => {
    mousePos.x = e.clientX;
    mousePos.y = e.clientY;
});

canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
        mouseDown = true;
        e.preventDefault();
    }
});

canvas.addEventListener('mouseup', (e) => {
    if (e.button === 0) {
        mouseDown = false;
    }
});

canvas.addEventListener('mouseleave', () => {
    mouseDown = false;
});

canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
});

document.addEventListener('keydown', (e) => {
    keys[e.key] = true;
});

document.addEventListener('keyup', (e) => {
    keys[e.key] = false;
});

showMessage('坦克大战', '准备好开始游戏了吗？', ['start']);