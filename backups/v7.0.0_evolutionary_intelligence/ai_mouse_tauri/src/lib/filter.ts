export class OneEuroFilter {
    private minCutoff: number;
    private beta: number;
    private dCutoff: number;
    private xPrev: number | null = null;
    private dxPrev: number = 0.0;
    private tPrev: number | null = null;

    constructor(minCutoff = 1.0, beta = 0.0, dCutoff = 1.0) {
        this.minCutoff = minCutoff;
        this.beta = beta;
        this.dCutoff = dCutoff;
    }

    private alpha(te: number, cutoff: number): number {
        const r = 2 * Math.PI * cutoff * te;
        return r / (r + 1);
    }

    public filter(t: number, x: number): number {
        if (this.xPrev === null || this.tPrev === null) {
            this.xPrev = x;
            this.tPrev = t;
            return x;
        }

        const te = t - this.tPrev;
        if (te <= 0) return x;

        const ad = this.alpha(te, this.dCutoff);
        const dx = (x - this.xPrev) / te;
        const dxHat = ad * dx + (1.0 - ad) * this.dxPrev;

        const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
        const a = this.alpha(te, cutoff);
        const xHat = a * x + (1.0 - a) * this.xPrev;

        this.xPrev = xHat;
        this.dxPrev = dxHat;
        this.tPrev = t;

        return xHat;
    }

    public reset(): void {
        this.xPrev = null;
        this.dxPrev = 0.0;
        this.tPrev = null;
    }

    public setMinCutoff(value: number): void {
        this.minCutoff = value;
    }
}
