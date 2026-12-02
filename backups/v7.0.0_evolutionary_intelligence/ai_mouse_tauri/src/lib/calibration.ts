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

    public onThreshold: number = 0.18;
    public offThreshold: number = 0.28;
    
    public openStats: Stats = { mean: 0.4, std: 0.05 };
    public pinchStats: Stats = { mean: 0.1, std: 0.03 };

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

        this.onThreshold = this.pinchStats.mean + (this.pinchStats.std * 2.0);
        this.offThreshold = this.openStats.mean - (this.openStats.std * 1.5);

        // 안전 장치
        if (this.offThreshold - this.onThreshold < 0.08) {
            const gap = this.openStats.mean - this.pinchStats.mean;
            this.onThreshold = this.pinchStats.mean + (gap * 0.25);
            this.offThreshold = this.openStats.mean - (gap * 0.25);
        }

        this.saveConfig();
    }

    private saveConfig(): void {
        const config: Config = {
            on_threshold: this.onThreshold,
            off_threshold: this.offThreshold,
            open_stats: this.openStats,
            pinch_stats: this.pinchStats,
            updated_at: new Date().toISOString()
        };
        localStorage.setItem("ai_mouse_config", JSON.stringify(config));
    }

    private loadConfig(): void {
        const saved = localStorage.getItem("ai_mouse_config");
        if (saved) {
            try {
                const config: Config = JSON.parse(saved);
                this.onThreshold = config.on_threshold;
                this.offThreshold = config.off_threshold;
                this.openStats = config.open_stats;
                this.pinchStats = config.pinch_stats;
            } catch (e) {
                console.error("Failed to load config", e);
            }
        }
    }
}
