class LoadingScene extends Phaser.Scene {
    constructor() {
        super('LoadingScene');
    }

    preload() {
        this.el = document.getElementById('loading-screen');
        if (!this.el) return;

        this.bar = document.getElementById('loading-bar-fill');
        this.percent = document.getElementById('loading-percent');
        this.status = document.getElementById('loading-status');
        this.chunkCanvas = document.getElementById('loading-chunk-map');
        this.chunkCtx = this.chunkCanvas ? this.chunkCanvas.getContext('2d') : null;

        this._initChunkMap();

        this.el.classList.add('visible');
        this.statusIndex = 0;
        this.statusTexts = ['世界生成中.', '世界生成中..', '世界生成中...'];
        if (this.status) this.status.textContent = this.statusTexts[0];
        if (this.bar) this.bar.style.width = '0%';
        if (this.percent) this.percent.textContent = '0%';

        this.startTime = Date.now();
        this.minDuration = 1200;
        this.loadDone = false;
        this.timerDone = false;
        this.completed = false;

        // 状态文字循环
        this.statusTimer = this.time.addEvent({
            delay: 500,
            callback: () => {
                this.statusIndex = (this.statusIndex + 1) % this.statusTexts.length;
                if (this.status) this.status.textContent = this.statusTexts[this.statusIndex];
            },
            loop: true
        });

        // 加载资源列表（与 GameScene tilesetConfigs 保持同步）
        const tilesetFiles = [
            { key: 'Floor',                        file: 'Floor.png',                        fw: 16, fh: 16 },
            { key: 'Room_Builder_free_16x16',      file: 'Room_Builder_free_16x16.png',      fw: 16, fh: 16 },
            { key: 'Interiors_free_16x16',         file: 'Interiors_free_16x16.png',         fw: 16, fh: 16 },
            { key: 'Furniture',                    file: 'Furniture.png',                    fw: 16, fh: 16 },
            { key: '0-Tileset',                    file: '0-Tileset.png',                    fw: 16, fh: 16 },
            { key: 'Objects',                      file: 'Objects.png',                      fw: 16, fh: 16 },
            { key: 'Flatscreen_TV',                file: 'Flatscreen_TV.png',                fw: 16, fh: 16 }
        ];

        // Phaser 的 progress 事件参数即 0~1 的总进度；失败文件同样计入，不会卡住
        // BGM(7MB) 不再阻塞加载，改为进入游戏后后台加载（见 GameScene）
        this.realProgress = 0;
        this.load.on('progress', (value) => { this.realProgress = value; });

        // 平滑动画
        this.displayProgress = 0;
        this._renderChunkMap(0);
        this.progressTimer = this.time.addEvent({
            delay: 16,
            callback: () => this.tick(),
            loop: true
        });

        // ---- 加载资源 ----
        this.load.tilemapTiledJSON('map', 'assets/map.json');

        for (const ts of tilesetFiles) {
            this.load.spritesheet(ts.key, `assets/${ts.file}`, {
                frameWidth: ts.fw,
                frameHeight: ts.fh
            });
        }

        this.load.json('interactables', 'conf/interactables.json');

        this.load.spritesheet('player', 'assets/player.png', {
            frameWidth: 16,
            frameHeight: 32
        });
    }

    // 初始化 Minecraft 风格区块生成网格数据（29×29 区块，每格 4px，四周 4px 黑边 = 124×124）
    _initChunkMap() {
        this.chunkGridSize = 29;
        this.chunkCellSize = 4;
        this.chunkPad = 4;
        const size = this.chunkGridSize;
        const center = (size - 1) / 2; // 14

        // Minecraft LevelLoadingScreen 阶段配色：未生成 → 结构灰 → 浅灰 → 生物群系绿 → 地形特征亮绿 → 完成白
        this.chunkPalette = [
            '#000000',
            '#545454',
            '#999999',
            '#80b252',
            '#21c600',
            '#ffffff'
        ];

        this.chunkCells = [];
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = x - center;
                const dy = y - center;
                const cheb = Math.max(Math.abs(dx), Math.abs(dy));
                const euclid = Math.hypot(dx, dy);
                const jitter = (Math.random() - 0.5) * 1.7;
                const dist = Math.max(0, cheb * 0.82 + euclid * 0.18 + jitter);

                // 最外两圈保留 MC 标志性的绿/灰边界裙边
                let maxStage = 5;
                if (cheb === center) {
                    maxStage = jitter > 0 ? 1 : 2;
                } else if (cheb === center - 1) {
                    maxStage = jitter > 0.15 ? 3 : 4;
                }

                this.chunkCells.push({ x, y, dist, maxStage, stage: -1 });
            }
        }

        if (this.chunkCtx && this.chunkCanvas) {
            this.chunkCtx.imageSmoothingEnabled = false;
            this.chunkCtx.fillStyle = '#000000';
            this.chunkCtx.fillRect(0, 0, this.chunkCanvas.width, this.chunkCanvas.height);
        }
    }

    _renderChunkMap(progressPct) {
        if (!this.chunkCtx || !this.chunkCells) return;

        const front = (progressPct / 100) * 17.3;
        const pad = this.chunkPad;
        const cell = this.chunkCellSize;

        for (let i = 0; i < this.chunkCells.length; i++) {
            const c = this.chunkCells[i];
            const delta = front - c.dist;
            let stage = 0;

            if (progressPct > 0 && delta > 0) {
                if (delta < 0.75) stage = 1;
                else if (delta < 1.55) stage = 2;
                else if (delta < 2.35) stage = 3;
                else if (delta < 3.30) stage = 4;
                else stage = 5;

                if (stage > c.maxStage) stage = c.maxStage;
            }

            if (stage !== c.stage) {
                c.stage = stage;
                this.chunkCtx.fillStyle = this.chunkPalette[stage];
                this.chunkCtx.fillRect(pad + c.x * cell, pad + c.y * cell, cell, cell);
            }
        }
    }

    create() {
        this.loadDone = true;
        const elapsed = Date.now() - this.startTime;
        const remaining = Math.max(0, this.minDuration - elapsed);
        this.time.delayedCall(remaining, () => {
            this.timerDone = true;
        });
    }

    tick() {
        if (this.completed) return;

        let target;
        if (!this.loadDone) {
            target = this.realProgress * 90;
        } else if (!this.timerDone) {
            target = 90;
        } else {
            target = 100;
        }

        this.displayProgress += (target - this.displayProgress) * 0.05;

        const pct = Math.min(Math.round(this.displayProgress), 100);
        if (this.bar) this.bar.style.width = pct + '%';
        if (this.percent) this.percent.textContent = pct + '%';
        this._renderChunkMap(pct >= 100 ? 100 : this.displayProgress);

        if (pct >= 100 && !this.completed) {
            this.completed = true;
            this.onComplete();
        }
    }

    onComplete() {
        if (this.progressTimer) this.progressTimer.remove();
        if (this.statusTimer) this.statusTimer.remove();
        this._renderChunkMap(100);
        if (this.status) this.status.textContent = '加载完成';

        this.time.delayedCall(600, () => {
            this.el.classList.remove('visible');
            this.scene.start('GameScene');
        });
    }
}
