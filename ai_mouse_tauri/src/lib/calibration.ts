import { invoke } from "@tauri-apps/api/core";

export interface Stats {
    mean: number;
    std: number;
}

export interface Config {
    on_threshold: number;
    off_threshold: number;
    open_stats: Stats;
    pinch_stats: Stats;
    updated_at: string;
}

export class CalibrationManager {
    public isActive: boolean = false;
    public step: number = 0;
    public startTime: number = 0;
    public prepTime: number = 2.0;
    public scanTime: number = 4.0;
    
    private openData: number[] = [];
    private pinchData: number[] = [];

    public onThreshold: number = 0.25;
    public offThreshold: number = 0.38;
    
    public openStats: Stats = { mean: 0.4, std: 0.05 };
    public pinchStats: Stats = { mean: 0.1, std: 0.03 };

    public gestureShortcuts: { [key: string]: string } = {
        Victory: "copy",
        ThumbUp: "space",
        RockOn: "paste",
    };

    constructor() {
        this.loadConfig();
    }

    public start(): void {
        this.isActive = true;
        this.step = 1;
        this.startTime = (Date.now() / 1000) + this.prepTime;
        this.openData = [];
        this.pinchData = [];
    }

    public reset(): void {
        this.isActive = false;
        this.step = 0;
        this.onThreshold = 0.25;
        this.offThreshold = 0.38;
        this.openStats = { mean: 0.4, std: 0.05 };
        this.pinchStats = { mean: 0.1, std: 0.03 };
        localStorage.removeItem("ai_mouse_config");
    }

    public update(indexRatio: number): string | null {
        const currentTime = Date.now() / 1000;
        
        if (currentTime < this.startTime) {
            return this.step === 1 ? "PREPARING: OPEN HAND" : "PREPARING: PINCH TIGHT";
        }

        const elapsed = currentTime - this.startTime;
        if (this.step === 1) {
            this.openData.push(indexRatio);
        } else {
            this.pinchData.push(indexRatio);
        }

        if (elapsed > this.scanTime) {
            if (this.step === 1) {
                this.step = 2;
                this.startTime = (Date.now() / 1000) + this.prepTime;
            } else {
                this.analyzeClusters();
                this.isActive = false;
            }
        }
        return null;
    }

    private analyzeClusters(): void {
        const getCleanStats = (data: number[]): Stats => {
            if (data.length === 0) return { mean: 0.5, std: 0.1 };
            
            // 간단한 이상치 제거 (IQR)
            const sorted = [...data].sort((a, b) => a - b);
            const q1 = sorted[Math.floor(sorted.length * 0.25)];
            const q3 = sorted[Math.floor(sorted.length * 0.75)];
            const iqr = q3 - q1;
            
            const filtered = data.filter(x => x >= q1 - 1.5 * iqr && x <= q3 + 1.5 * iqr);
            const finalData = filtered.length > 0 ? filtered : data;
            
            const mean = finalData.reduce((a, b) => a + b, 0) / finalData.length;
            const std = Math.sqrt(finalData.map(x => Math.pow(x - mean, 2)).reduce((a, b) => a + b, 0) / finalData.length);
            
            return { mean, std };
        };

        this.openStats = getCleanStats(this.openData);
        this.pinchStats = getCleanStats(this.pinchData);

        const gap = this.openStats.mean - this.pinchStats.mean;
        this.onThreshold = this.pinchStats.mean + (gap * 0.25);
        this.offThreshold = this.pinchStats.mean + (gap * 0.45);

        // 안전 장치
        if (this.offThreshold - this.onThreshold < 0.08) {
            this.onThreshold = this.pinchStats.mean + (gap * 0.25);
            this.offThreshold = this.openStats.mean - (gap * 0.25);
        }

        this.saveConfig();
    }

    public driftUpdate(ratio: number, isPinched: boolean): void {
        const learningRate = 0.0005;

        // 1. 중심점 이동
        if (isPinched) {
            if (ratio < this.pinchStats.mean) {
                this.pinchStats.mean = (this.pinchStats.mean * (1 - learningRate)) + (ratio * learningRate);
            }
        } else {
            if (ratio > this.openStats.mean) {
                this.openStats.mean = (this.openStats.mean * (1 - learningRate)) + (ratio * learningRate);
            }
        }

        // 2. 임계값 재계산 (부드러운 적응 - gap ratio 기반)
        const currentGap = this.openStats.mean - this.pinchStats.mean;
        const newOn = this.pinchStats.mean + (currentGap * 0.25);
        const newOff = this.pinchStats.mean + (currentGap * 0.45);

        // 급격한 변화 방지 (Smoothing)
        this.onThreshold = (this.onThreshold * 0.99) + (newOn * 0.01);
        this.offThreshold = (this.offThreshold * 0.99) + (newOff * 0.01);

        // 안전 장치 유지
        if (this.offThreshold - this.onThreshold < 0.08) {
            this.onThreshold = this.pinchStats.mean + (currentGap * 0.25);
            this.offThreshold = this.openStats.mean - (currentGap * 0.25);
        }
    }    public saveConfig(): void {
        const config = {
            on_threshold: this.onThreshold,
            off_threshold: this.offThreshold,
            open_stats: this.openStats,
            pinch_stats: this.pinchStats,
            updated_at: new Date().toISOString(),
            is_metric: true, // 🚀 3D Metric Core flag
            gesture_shortcuts: this.gestureShortcuts
        };
        const configJson = JSON.stringify(config);
        localStorage.setItem("ai_mouse_config", configJson);
        invoke("save_config", { configJson }).catch(e => {
            console.error("Failed to save config to file system via Tauri", e);
        });
    }

    public async loadConfigFromFile(): Promise<boolean> {
        try {
            const saved: string | null = await invoke("load_config");
            if (saved) {
                const config: any = JSON.parse(saved);
                if (config.is_metric) {
                    this.onThreshold = config.on_threshold;
                    this.offThreshold = config.off_threshold;
                    this.openStats = config.open_stats;
                    this.pinchStats = config.pinch_stats;
                    if (config.gesture_shortcuts) {
                        this.gestureShortcuts = config.gesture_shortcuts;
                    }
                    localStorage.setItem("ai_mouse_config", saved);
                    return true;
                }
            }
        } catch (e) {
            console.error("Failed to load config from file system via Tauri", e);
        }
        return false;
    }

    private loadConfig(): void {
        const saved = localStorage.getItem("ai_mouse_config");
        if (saved) {
            try {
                const config: any = JSON.parse(saved);
                if (!config.is_metric) {
                    localStorage.removeItem("ai_mouse_config");
                    console.log("Old non-metric config cleared for GMM 3D upgrade.");
                    return;
                }
                this.onThreshold = config.on_threshold;
                this.offThreshold = config.off_threshold;
                this.openStats = config.open_stats;
                this.pinchStats = config.pinch_stats;
                if (config.gesture_shortcuts) {
                    this.gestureShortcuts = config.gesture_shortcuts;
                }
            } catch (e) {
                console.error("Failed to load config", e);
            }
        }
    }
}
