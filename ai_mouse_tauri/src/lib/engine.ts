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

    // Public state variables for UI telemetry
    public prevX: number = 0;
    public prevY: number = 0;
    private prevRatio: number = 0.5;
    
    public isPinching: boolean = false;
    public dragMode: boolean = false;
    public pinchStartTime: number = 0;
    public lockedX: number = 0;
    public lockedY: number = 0;
    public lastClickTime: number = 0;
    public isRightPinching: boolean = false;
    public isScrollMode: boolean = false;
    public scrollStartY: number = 0;
    private pinchReleaseCounter: number = 0;
    public gestureCooldown: number = 0;
    public isSniperMode: boolean = false;
    public enabled: boolean = true;
    public isPresentationMode: boolean = false;
    public gestureShortcuts: { [key: string]: string } = {
        Victory: "copy",
        ThumbUp: "space",
        RockOn: "paste",
    };
    public onGestureTriggered?: (gesture: string, action: string) => void;
    private lastGestureActive: string | null = null;

    // Premium status and metrics variables
    public prevRawX: number = 0;
    public prevRawY: number = 0;
    public velX: number = 0;
    public velY: number = 0;
    public structuralIntegrity: number = 1.0;
    private baseBoneLength: number = 0;
    public currentSensitivity: number = 1.0;
    public isResting: boolean = false;
    public iVec: number = 0;
    public mVec: number = 0;
    public iScore: number = 0;
    public mScore: number = 0;
    public indexRatio: number = 0.5;
    public middleRatio: number = 0.5;

    private dragDelay: number = 0.25;
    private doubleClickThreshold: number = 0.3;
    private prevTime: number = 0;
    private prevThumbZ: number = 0.0;
    public thumbZVelocity: number = 0.0;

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

    public async process(landmarks: Landmark[], worldLandmarks: Landmark[], _width: number, _height: number): Promise<void> {
        const lm = landmarks;
        // Fallback to normalized landmarks if worldLandmarks is missing or empty
        const wlm = worldLandmarks && worldLandmarks.length > 0 ? worldLandmarks : landmarks;
        const currentTime = Date.now() / 1000;

        // [v8.0] 3D 회전 불변(3D Rotation-Invariant) 비율 계산 도입 (wlm 기반)
        const d3Base = this.calc3dDist(wlm[5], wlm[0]) || 0.001;

        // 🚀 [v8.1] 원거리 오인식 방지 필터 (Distance/Size Filter)
        if (d3Base < 0.065) {
            this.isPinching = false;
            this.dragMode = false;
            this.isRightPinching = false;
            this.isScrollMode = false;
            this.isResting = false;
            if (this.isPresentationMode) {
                invoke("set_laser_pointer_visible", { visible: false }).catch(console.error);
            }
            return;
        }

        const indexRatio = Math.min(this.calc3dDist(wlm[8], wlm[4]), this.calc3dDist(wlm[6], wlm[4])) / d3Base;
        const middleRatio = this.calc3dDist(wlm[12], wlm[4]) / d3Base;
        
        this.indexRatio = indexRatio;
        this.middleRatio = middleRatio;

        // ① Intention Gate (조작 의도 필터 - wlm 기반)
        const handDirX = wlm[9].x - wlm[0].x;
        const handDirY = wlm[9].y - wlm[0].y;
        // 손이 심하게 눕거나(가로 1.5배 이상), 손목보다 아래에 있으면 조작 의사 없음
        this.isResting = (Math.abs(handDirX) > Math.abs(handDirY) * 1.5) || (handDirY > 0);

        // ② Structural Integrity (랜드마크 신뢰도 분석 - wlm 기반)
        const currentBone = this.calc3dDist(wlm[0], wlm[5]);
        if (this.baseBoneLength === 0) this.baseBoneLength = currentBone;
        this.structuralIntegrity = 1.0 - Math.min(0.5, Math.abs(currentBone - this.baseBoneLength) / (this.baseBoneLength + 1e-6));
        // 기준 길이 서서히 업데이트 (환경 적응)
        this.baseBoneLength = this.baseBoneLength * 0.95 + currentBone * 0.05;

        // 2. 3D Hybrid Engine (v3.0 - wlm 기반)
        const i3d = indexRatio;
        const m3d = middleRatio;
        
        const iVec = this.calcAngleScore(wlm[6], wlm[8], wlm[4]);
        const mVec = this.calcAngleScore(wlm[10], wlm[12], wlm[4]);
        this.iVec = iVec;
        this.mVec = mVec;
        
        const isIdxExtended = (this.calc3dDist(wlm[8], wlm[0]) / d3Base) > 1.7;

        let iScore = i3d + Math.max(0, 0.8 - iVec) * 1.5;
        let mScore = m3d + Math.max(0, 0.8 - mVec) * 1.5;

        if (isIdxExtended) {
            iScore += 3.0;
            mScore -= 0.2;
        }
        this.iScore = iScore;
        this.mScore = mScore;

        const isIdxDom = iScore < (mScore - 0.1);
        const isMidDom = mScore < (iScore - 0.1);

        // 🚀 [v8.3] 주먹 쥐기(Fist) 스크롤 모드 판정 (wlm 기반)
        const indexFold = this.calc3dDist(wlm[8], wlm[5]) / d3Base;
        const middleFold = this.calc3dDist(wlm[12], wlm[9]) / d3Base;
        const ringFold = this.calc3dDist(wlm[16], wlm[13]) / d3Base;
        const pinkyFold = this.calc3dDist(wlm[20], wlm[17]) / d3Base;

        let foldedCount = 0;
        if (indexFold < 0.55) foldedCount++;
        if (middleFold < 0.55) foldedCount++;
        if (ringFold < 0.55) foldedCount++;
        if (pinkyFold < 0.55) foldedCount++;

        let isFist = foldedCount >= 3;
        if (this.isPinching) {
            isFist = false;
        }

        // 🚀 [v8.4] 커스텀 제스처 (세 손가망 펴고 새끼접기 -> Mission Control)
        const isThreeFingers = (indexFold > 0.6 && middleFold > 0.6 && ringFold > 0.6 && pinkyFold < 0.5);
        if (isThreeFingers && currentTime > this.gestureCooldown) {
            if (this.enabled) {
                invoke("trigger_mission_control").catch(console.error);
            }
            this.gestureCooldown = currentTime + 1.5; // 1.5초 쿨다운
        }

        // Custom Gestures Detection (✌️, 👍, 🤘)
        const isVictory = (indexFold > 0.6 && middleFold > 0.6 && ringFold < 0.45 && pinkyFold < 0.45);
        const isThumbUp = (indexFold < 0.45 && middleFold < 0.45 && ringFold < 0.45 && pinkyFold < 0.45) && (wlm[4].y < wlm[3].y);
        const isRockOn = (indexFold > 0.6 && middleFold < 0.45 && ringFold < 0.45 && pinkyFold > 0.6);

        let activeGesture: string | null = null;
        if (isVictory) {
            activeGesture = "Victory";
        } else if (isThumbUp) {
            activeGesture = "ThumbUp";
        } else if (isRockOn) {
            activeGesture = "RockOn";
        }

        if (activeGesture) {
            if (this.lastGestureActive !== activeGesture && currentTime > this.gestureCooldown) {
                this.triggerGestureShortcut(activeGesture);
                this.gestureCooldown = currentTime + 1.2; // 1.2s cooldown
            }
            this.lastGestureActive = activeGesture;
        } else {
            this.lastGestureActive = null;
        }

        // 3. Calibration Update
        if (this.calibManager.isActive) {
            this.calibManager.update(indexRatio);
            return;
        }

        // 4. Intent & Dynamics
        let dt = currentTime - this.prevTime;
        if (this.prevTime === 0 || dt <= 0 || dt > 0.5) {
            dt = 0.033;
        }
        this.prevTime = currentTime;

        // 🚀 Z-Depth 분석 (엄지 돌진 속도 계산 - wlm 기반)
        this.thumbZVelocity = (wlm[4].z - this.prevThumbZ) / dt;
        this.prevThumbZ = wlm[4].z;

        const ratioVelocity = (indexRatio - this.prevRatio) / dt;
        this.prevRatio = indexRatio;

        // ⑥ Adaptive Hysteresis Expansion (드래그 탈출 잠금) & [v8.2] Release Boost (속도 기반 해제 가속)
        let dynamicOn = this.calibManager.onThreshold;
        let dynamicOff = this.calibManager.offThreshold;
        if (this.isPinching) {
            // 드래그 중에는 1.4배의 넉넉한 마진을 주고, 일반 핀치 홀드 시에는 1.25배 마진을 할당하여 감도 안정성을 보정합니다.
            const dragMargin = this.dragMode ? 1.4 : 1.25;
            
            // 손가락이 펴지는 속도가 빠를수록(ratioVelocity > 0.3) 해제 임계값을 일시적으로 낮춤 (Release Boost)
            // 노이즈로 속도가 급격하게 튀어 휠/드래그가 조기 해제되는 오류를 방지하기 위해 최대 상한선 0.1을 설정합니다.
            let releaseBoost = 0;
            if (ratioVelocity > 0.3) {
                releaseBoost = Math.min(0.1, ratioVelocity * 0.08);
            }
            dynamicOff = (this.calibManager.offThreshold * dragMargin) - releaseBoost;
            // 해제 임계값 안전선 (onThreshold보다 크게)
            dynamicOff = Math.max(dynamicOff, this.calibManager.onThreshold + 0.05);
        } else {
            const intentBoost = (ratioVelocity < -0.5) ? Math.abs(ratioVelocity) * 0.05 : 0;
            dynamicOn = this.calibManager.onThreshold + intentBoost;
        }

        const brakeFactor = this.dragMode ? 0 : Math.pow(Math.max(0, Math.min(1.0, 1.0 - (indexRatio - dynamicOn) / (dynamicOff - dynamicOn + 1e-6))), 2);

        // 가변 감도(DPI) 결정
        if (!this.isPinching) {
            this.currentSensitivity = isIdxExtended ? 1.2 : 0.5;
        }

        // 5. Screen Mapping & Filtering
        const screenW = window.screen.width;
        const screenH = window.screen.height;
        const margin = 0.1; // 10% margin

        const rawScreenX = Math.max(0, Math.min(screenW, (1.0 - (lm[5].x - margin) / (1 - 2 * margin)) * screenW));
        const rawScreenY = Math.max(0, Math.min(screenH, ((lm[5].y - margin) / (1 - 2 * margin)) * screenH));

        if (isNaN(rawScreenX) || isNaN(rawScreenY)) return;

        // ② Predictive Kinematics (지연 보정 예측기)
        const instVelX = (rawScreenX - this.prevRawX) / dt;
        const instVelY = (rawScreenY - this.prevRawY) / dt;
        this.prevRawX = rawScreenX;
        this.prevRawY = rawScreenY;
        this.velX = instVelX;
        this.velY = instVelY;

        const lookAhead = 0.045; // 45ms 미래 예측
        const predX = rawScreenX + instVelX * lookAhead;
        const predY = rawScreenY + instVelY * lookAhead;

        // ③ Sticky Targeting (자석 조준 보조) & Pinch Stabilization Lock (횡이동 차단)
        const speed = Math.hypot(instVelX, instVelY);
        let viscosity = 1.0;
        if (speed < 150 && !this.dragMode) {
            viscosity = 0.3; // 70% 물리 저항 추가로 정조준 유도
        }

        // 🚀 [v8.4 Sniper Mode] 핀치 직전(클릭 직전) 단계인 경우 커서를 거의 고정(viscosity = 0.03)하여 
        // 엄지와 검지가 닿는 과정에서 발생하는 우측 횡이동 피벗 드래프트를 원천 차단 (극강의 정밀도 보장)
        this.isSniperMode = false;
        if (indexRatio < (dynamicOn * 1.4) && !this.dragMode) {
            viscosity = 0.03;
            this.isSniperMode = true;
        }

        let targetX = rawScreenX;
        let targetY = rawScreenY;
        if (this.prevX !== 0) {
            targetX = this.prevX + (predX - this.prevX) * this.currentSensitivity * viscosity;
            targetY = this.prevY + (predY - this.prevY) * this.currentSensitivity * viscosity;
        }

        // Adaptive Filtering (안정성에 따른 필터 강도 조절)
        const integrityDamping = (1.0 - this.structuralIntegrity) * 2.0; // 최대 1.0 댐핑 추가
        this.filterX.setMinCutoff(Math.max(0.1, 1.5 - (brakeFactor * 1.4) - integrityDamping));
        this.filterY.setMinCutoff(Math.max(0.1, 1.5 - (brakeFactor * 1.4) - integrityDamping));

        let txFiltered = Math.round(this.filterX.filter(currentTime, targetX));
        let tyFiltered = Math.round(this.filterY.filter(currentTime, targetY));

        // ⑤ Dynamic Deadzone (동적 데드존)
        const distMoved = Math.hypot(txFiltered - this.prevX, tyFiltered - this.prevY);
        const dynamicLimit = 1.5 + brakeFactor * 8.0; // 강하게 쥘수록 데드존 확장
        if (distMoved < dynamicLimit && this.prevX !== 0) {
            txFiltered = this.prevX;
            tyFiltered = this.prevY;
        }

        // 6. State Machine & Logic
        const effectiveRatio = this.isScrollMode ? 1.0 : indexRatio;
        try {
            await this.handleLogic(effectiveRatio, middleRatio, dynamicOn, dynamicOff, txFiltered, tyFiltered, isIdxDom, isMidDom, isFist, iScore, mScore);
        } catch (e) {
            console.error("Logic Error:", e);
        }

        // ④ Neural Drift Update (실시간 자동 학습)
        if (!this.calibManager.isActive) {
            this.calibManager.driftUpdate(indexRatio, this.isPinching);
        }

        // 7. Apply Motion
        let finalX = txFiltered;
        let finalY = tyFiltered;
        if (this.isResting) {
            finalX = this.prevX;
            finalY = this.prevY;
        } else if (this.isPinching && !this.dragMode) {
            finalX = this.lockedX;
            finalY = this.lockedY;
        }

        if (!this.isScrollMode) {
            if (this.prevX === 0 || Math.hypot(finalX - this.prevX, finalY - this.prevY) > 1.0) {
                if (this.enabled) {
                    invoke("move_mouse", { x: finalX, y: finalY }).catch(console.error);
                }
                this.prevX = finalX;
                this.prevY = finalY;
            }
        } else {
            const diffY = tyFiltered - this.scrollStartY;
            if (Math.abs(diffY) > 3) {
                const scrollAmount = Math.round(diffY / 5);
                if (scrollAmount !== 0) {
                    if (this.enabled) {
                        invoke("scroll_mouse", { dy: -scrollAmount }).catch(console.error);
                    }
                    this.scrollStartY = tyFiltered;
                }
            }
        }

        // 🚀 Presentation Mode: Laser pointer visibility and swipe control
        if (this.isPresentationMode) {
            if (this.enabled) {
                invoke("set_laser_pointer_visible", { visible: true }).catch(console.error);
                
                // Swipe Control (Slide Shift)
                if (currentTime > this.gestureCooldown) {
                    const swipeThreshold = 3500; // pixels per second
                    if (this.velX > swipeThreshold) {
                        console.log("[Swipe] Next slide triggered");
                        invoke("execute_preset_action", { action: "next_slide" }).catch(console.error);
                        this.gestureCooldown = currentTime + 0.8; // 0.8s cooldown
                        if (this.onGestureTriggered) {
                            this.onGestureTriggered("SwipeRight", "next_slide");
                        }
                    } else if (this.velX < -swipeThreshold) {
                        console.log("[Swipe] Previous slide triggered");
                        invoke("execute_preset_action", { action: "prev_slide" }).catch(console.error);
                        this.gestureCooldown = currentTime + 0.8; // 0.8s cooldown
                        if (this.onGestureTriggered) {
                            this.onGestureTriggered("SwipeLeft", "prev_slide");
                        }
                    }
                }
            }
        }
    }

    private async handleLogic(ratio: number, mRatio: number, onTh: number, offTh: number, tx: number, ty: number, isIdxDom: boolean, isMidDom: boolean, isBoth: boolean, iScore: number, mScore: number): Promise<void> {
        const currentTime = Date.now() / 1000;

        // A. 스크롤 모드 진입 및 해제
        if (isBoth && !this.isPinching) {
            if (!this.isScrollMode) {
                this.isScrollMode = true;
                this.scrollStartY = ty;
            }
            return;
        } else if (!isBoth) {
            this.isScrollMode = false;
        }

        // Left Click Logic: Middle finger must NOT be closing (mScore > 0.65) to prevent scroll race condition
        const zBoost = this.thumbZVelocity < -0.2 ? 0.05 : 0.0;
        const effectiveOn = onTh + zBoost;
        if (!this.isPinching && ratio < effectiveOn && isIdxDom && mScore > 0.65) {
            this.isPinching = true;
            this.pinchStartTime = currentTime;
            this.lockedX = tx;
            this.lockedY = ty;
            this.pinchReleaseCounter = 0;
        } else if (this.isPinching && ratio > offTh) {
            // 디바운스: 3프레임 연속으로 해제 임계값을 초과해야 실제로 해제 이벤트를 쏘도록 댐퍼 역할을 수행합니다.
            this.pinchReleaseCounter++;
            if (this.pinchReleaseCounter >= 3) {
                if (this.enabled) {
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
                }
                this.isPinching = false;
                this.dragMode = false;
                this.pinchReleaseCounter = 0;
            }
        } else {
            // 여전히 핀치를 안정적으로 쥐고 있는 상태라면 카운터 초기화
            if (this.isPinching) {
                this.pinchReleaseCounter = 0;
            }
            
            if (this.isPinching && !this.dragMode && (currentTime - this.pinchStartTime) >= this.dragDelay) {
                this.dragMode = true;
                if (this.enabled) {
                    await invoke("move_mouse", { x: this.lockedX, y: this.lockedY });
                    await invoke("set_drag", { button: "left", isDragging: true });
                }
            }
        }

        // Right Click Logic: Index finger must NOT be closing to prevent scroll race condition
        // 🚀 우클릭이 너무 빡빡해서 인식이 잘 안되는 문제를 해결하기 위해 조건을 완화합니다. (mRatio < onTh * 1.4, iScore > 0.5)
        // Python 레퍼런스(v7.0)에 매칭하여 오작동 경쟁 상태를 차단합니다.
        if (!this.isPinching && mRatio < (onTh * 1.2) && isMidDom && iScore > 0.65) {
            if (!this.isRightPinching) {
                this.isRightPinching = true;
                if (this.enabled) {
                    await invoke("click_mouse", { button: "right", count: 1 });
                }
            }
        } else {
            this.isRightPinching = false;
        }
    }

    private triggerGestureShortcut(gesture: string): void {
        const action = this.calibManager.gestureShortcuts[gesture];
        if (!action || action === "none") return;

        console.log(`[Gesture] Triggered: ${gesture} -> ${action}`);
        
        if (this.onGestureTriggered) {
            this.onGestureTriggered(gesture, action);
        }

        if (this.enabled) {
            invoke("execute_preset_action", { action }).catch(console.error);
        }
    }

    public resetState(): void {
        if (this.isPinching && this.dragMode) {
            invoke("set_drag", { button: "left", isDragging: false }).catch(console.error);
        }
        this.isPinching = false;
        this.dragMode = false;
        this.isRightPinching = false;
        this.isScrollMode = false;
        this.filterX.reset();
        this.filterY.reset();
        if (this.isPresentationMode) {
            invoke("set_laser_pointer_visible", { visible: false }).catch(console.error);
        }
    }
}
