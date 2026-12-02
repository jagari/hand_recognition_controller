import { invoke } from "@tauri-apps/api/core";
import { OneEuroFilter } from "./filter";
import { CalibrationManager } from "./calibration";

export interface Landmark {
    x: number;
    y: number;
    z: number;
}

export class MouseEngine {
    private filterX: OneEuroFilter;
    private filterY: OneEuroFilter;
    public calibManager: CalibrationManager;

    private prevX: number = 0;
    private prevY: number = 0;
    private prevRatio: number = 0.5;
    
    private isPinching: boolean = false;
    private dragMode: boolean = false;
    private pinchStartTime: number = 0;
    private lockedX: number = 0;
    private lockedY: number = 0;
    private lastClickTime: number = 0;
    private isRightPinching: boolean = false;

    private dragDelay: number = 0.25;
    private doubleClickThreshold: number = 0.3;

    constructor() {
        this.filterX = new OneEuroFilter(0.5, 0.01);
        this.filterY = new OneEuroFilter(0.5, 0.01);
        this.calibManager = new CalibrationManager();
    }

    private calc3dDist(p1: Landmark, p2: Landmark): number {
        return Math.sqrt(
            Math.pow(p1.x - p2.x, 2) + 
            Math.pow(p1.y - p2.y, 2) + 
            Math.pow(p1.z - p2.z, 2)
        );
    }

    private calcAngleScore(pip: Landmark, tip: Landmark, target: Landmark): number {
        const v = { x: tip.x - pip.x, y: tip.y - pip.y, z: tip.z - pip.z };
        const u = { x: target.x - pip.x, y: target.y - pip.y, z: target.z - pip.z };
        
        const dot = v.x * u.x + v.y * u.y + v.z * u.z;
        const magV = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
        const magU = Math.sqrt(u.x * u.x + u.y * u.y + u.z * u.z);
        
        if (magV * magU === 0) return 0;
        return dot / (magV * magU);
    }

    public async process(landmarks: Landmark[], _width: number, _height: number): Promise<void> {
        const lm = landmarks;
        const currentTime = Date.now() / 1000;

        // 1. 2D Metrics (Legacy compatibility & HUD)
        const baseDist2d = Math.hypot(lm[5].x - lm[0].x, lm[5].y - lm[0].y) || 0.001;
        const indexRatio = Math.min(
            Math.hypot(lm[8].x - lm[4].x, lm[8].y - lm[4].y),
            Math.hypot(lm[6].x - lm[4].x, lm[6].y - lm[4].y)
        ) / baseDist2d;
        const middleRatio = Math.hypot(lm[12].x - lm[4].x, lm[12].y - lm[4].y) / baseDist2d;

        // 2. 3D Hybrid Engine (v3.0)
        const d3Base = this.calc3dDist(lm[5], lm[0]) || 0.001;
        const i3d = Math.min(this.calc3dDist(lm[8], lm[4]), this.calc3dDist(lm[6], lm[4])) / d3Base;
        const m3d = this.calc3dDist(lm[12], lm[4]) / d3Base;
        
        const iVec = this.calcAngleScore(lm[6], lm[8], lm[4]);
        const mVec = this.calcAngleScore(lm[10], lm[12], lm[4]);
        
        const isIdxExtended = (this.calc3dDist(lm[8], lm[0]) / d3Base) > 1.7;

        let iScore = i3d + Math.max(0, 0.8 - iVec) * 1.5;
        let mScore = m3d + Math.max(0, 0.8 - mVec) * 1.5;

        if (isIdxExtended) {
            iScore += 3.0;
            mScore -= 0.2;
        }

        const isIdxDom = iScore < (mScore - 0.1);
        const isMidDom = mScore < (iScore - 0.1);

        // 3. Calibration Update
        if (this.calibManager.isActive) {
            this.calibManager.update(indexRatio);
            return;
        }

        // 4. Intent & Dynamics
        const dt = 0.033;
        const ratioVelocity = (indexRatio - this.prevRatio) / dt;
        this.prevRatio = indexRatio;

        const intentBoost = (ratioVelocity < -0.5) ? Math.abs(ratioVelocity) * 0.05 : 0;
        const dynamicOn = this.calibManager.onThreshold + intentBoost;
        const dynamicOff = this.calibManager.offThreshold;

        const brakeFactor = this.dragMode ? 0 : Math.pow(Math.max(0, Math.min(1.0, 1.0 - (indexRatio - dynamicOn) / (dynamicOff - dynamicOn + 1e-6))), 2);

        // 5. Screen Mapping & Filtering
        // Note: We use screen resolution from the OS. For now, assume a placeholder or get it via Tauri.
        const screenW = window.screen.width;
        const screenH = window.screen.height;
        const margin = 0.1; // 10% margin

        const rawScreenX = Math.max(0, Math.min(screenW, (1.0 - (lm[5].x - margin) / (1 - 2 * margin)) * screenW));
        const rawScreenY = Math.max(0, Math.min(screenH, ((lm[5].y - margin) / (1 - 2 * margin)) * screenH));

        if (isNaN(rawScreenX) || isNaN(rawScreenY)) return;

        this.filterX.setMinCutoff(1.5 - (brakeFactor * 1.49));
        this.filterY.setMinCutoff(1.5 - (brakeFactor * 1.49));

        const txFiltered = Math.round(this.filterX.filter(currentTime, rawScreenX));
        const tyFiltered = Math.round(this.filterY.filter(currentTime, rawScreenY));

        // 6. State Machine & Logic
        try {
            await this.handleLogic(indexRatio, middleRatio, dynamicOn, dynamicOff, txFiltered, tyFiltered, isIdxDom, isMidDom);
        } catch (e) {
            console.error("Logic Error:", e);
        }

        // 7. Apply Motion
        const finalX = (this.isPinching && !this.dragMode) ? this.lockedX : txFiltered;
        const finalY = (this.isPinching && !this.dragMode) ? this.lockedY : tyFiltered;
        
        if (Math.hypot(finalX - this.prevX, finalY - this.prevY) > 1.0) {
            invoke("move_mouse", { x: finalX, y: finalY }).catch(console.error);
            this.prevX = finalX;
            this.prevY = finalY;
        }
    }

    private async handleLogic(ratio: number, mRatio: number, onTh: number, offTh: number, tx: number, ty: number, isIdxDom: boolean, isMidDom: boolean): Promise<void> {
        const currentTime = Date.now() / 1000;

        // Left Click Logic
        if (!this.isPinching && ratio < onTh && isIdxDom) {
            this.isPinching = true;
            this.pinchStartTime = currentTime;
            this.lockedX = tx;
            this.lockedY = ty;
        } else if (this.isPinching && ratio > offTh) {
            if (this.dragMode) {
                await invoke("set_drag", { button: "left", isDragging: false });
            } else {
                // Return to locked position for click accuracy
                await invoke("move_mouse", { x: this.lockedX, y: this.lockedY });
                if ((currentTime - this.lastClickTime) < this.doubleClickThreshold) {
                    await invoke("click_mouse", { button: "left", count: 2 });
                    this.lastClickTime = 0;
                } else {
                    await invoke("click_mouse", { button: "left", count: 1 });
                    this.lastClickTime = currentTime;
                }
            }
            this.isPinching = false;
            this.dragMode = false;
        } else if (this.isPinching && !this.dragMode && (currentTime - this.pinchStartTime) >= this.dragDelay) {
            this.dragMode = true;
            await invoke("move_mouse", { x: this.lockedX, y: this.lockedY });
            await invoke("set_drag", { button: "left", isDragging: true });
        }

        // Right Click Logic
        if (!this.isPinching && mRatio < (onTh * 1.2) && isMidDom) {
            if (!this.isRightPinching) {
                this.isRightPinching = true;
                await invoke("click_mouse", { button: "right", count: 1 });
            }
        } else {
            this.isRightPinching = false;
        }
    }
}
