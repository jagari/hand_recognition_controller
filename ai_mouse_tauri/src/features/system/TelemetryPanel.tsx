import { useEffect, useRef } from "react";
import { Panel } from "../../components/Panel";

type Props = {
  pinchDistance: number;
  onThreshold: number;
  offThreshold: number;
  fps: number;
  stability: number;
};

export function TelemetryPanel({ pinchDistance, onThreshold, offThreshold, fps, stability }: Props) {
  const pinchCanvasRef = useRef<HTMLCanvasElement>(null);
  const perfCanvasRef = useRef<HTMLCanvasElement>(null);

  // Store history in refs to avoid React re-render overhead
  const pinchHistory = useRef<number[]>(Array(60).fill(0.3));
  const fpsHistory = useRef<number[]>(Array(60).fill(60));
  const stabilityHistory = useRef<number[]>(Array(60).fill(1.0));

  // Push new data points
  useEffect(() => {
    pinchHistory.current.push(pinchDistance);
    if (pinchHistory.current.length > 60) pinchHistory.current.shift();
  }, [pinchDistance]);

  useEffect(() => {
    fpsHistory.current.push(fps);
    if (fpsHistory.current.length > 60) fpsHistory.current.shift();
  }, [fps]);

  useEffect(() => {
    stabilityHistory.current.push(stability);
    if (stabilityHistory.current.length > 60) stabilityHistory.current.shift();
  }, [stability]);

  // Canvas drawing loop
  useEffect(() => {
    let animationFrameId: number;

    const drawCharts = () => {
      // 1. Draw Pinch Chart
      const pinchCanvas = pinchCanvasRef.current;
      if (pinchCanvas) {
        const ctx = pinchCanvas.getContext("2d");
        if (ctx) {
          const w = pinchCanvas.width;
          const h = pinchCanvas.height;
          ctx.clearRect(0, 0, w, h);

          // Grid lines
          ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
          ctx.lineWidth = 1;
          for (let i = 1; i < 4; i++) {
            ctx.beginPath();
            ctx.moveTo(0, (h / 4) * i);
            ctx.lineTo(w, (h / 4) * i);
            ctx.stroke();
          }

          // Thresholds
          // onThreshold line
          const onY = h - onThreshold * h;
          ctx.strokeStyle = "rgba(16, 185, 129, 0.5)"; // Green
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, onY);
          ctx.lineTo(w, onY);
          ctx.stroke();
          ctx.fillStyle = "rgba(16, 185, 129, 0.8)";
          ctx.font = "9px sans-serif";
          ctx.fillText("Click (ON)", 5, onY - 3);

          // offThreshold line
          const offY = h - offThreshold * h;
          ctx.strokeStyle = "rgba(239, 68, 68, 0.5)"; // Red
          ctx.beginPath();
          ctx.moveTo(0, offY);
          ctx.lineTo(w, offY);
          ctx.stroke();
          ctx.fillStyle = "rgba(239, 68, 68, 0.8)";
          ctx.fillText("Release (OFF)", 5, offY - 3);
          ctx.setLineDash([]);

          // Draw the Pinch path
          ctx.strokeStyle = "rgba(56, 189, 248, 0.85)"; // Sky blue
          ctx.lineWidth = 2.5;
          ctx.shadowBlur = 8;
          ctx.shadowColor = "rgba(56, 189, 248, 0.5)";
          ctx.beginPath();
          const step = w / 59;
          pinchHistory.current.forEach((val, index) => {
            const x = index * step;
            const y = h - val * h;
            if (index === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          });
          ctx.stroke();
          ctx.shadowBlur = 0; // Reset shadow

          // Fill underneath
          ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
          ctx.beginPath();
          ctx.moveTo(0, h);
          pinchHistory.current.forEach((val, index) => {
            const x = index * step;
            const y = h - val * h;
            ctx.lineTo(x, y);
          });
          ctx.lineTo(w, h);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 2. Draw Performance Chart
      const perfCanvas = perfCanvasRef.current;
      if (perfCanvas) {
        const ctx = perfCanvas.getContext("2d");
        if (ctx) {
          const w = perfCanvas.width;
          const h = perfCanvas.height;
          ctx.clearRect(0, 0, w, h);

          // Grid lines
          ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
          ctx.lineWidth = 1;
          for (let i = 1; i < 4; i++) {
            ctx.beginPath();
            ctx.moveTo(0, (h / 4) * i);
            ctx.lineTo(w, (h / 4) * i);
            ctx.stroke();
          }

          const step = w / 59;

          // Draw stability line (purple/violet)
          ctx.strokeStyle = "rgba(167, 139, 250, 0.7)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          stabilityHistory.current.forEach((val, index) => {
            const x = index * step;
            const y = h - val * h * 0.9 - 5; // map 0..1 to h..5
            if (index === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          });
          ctx.stroke();

          // Draw FPS line (emerald/green)
          ctx.strokeStyle = "rgba(52, 211, 153, 0.85)";
          ctx.lineWidth = 2;
          ctx.shadowBlur = 6;
          ctx.shadowColor = "rgba(52, 211, 153, 0.4)";
          ctx.beginPath();
          fpsHistory.current.forEach((val, index) => {
            const x = index * step;
            const normalizedFps = Math.min(60, Math.max(0, val)) / 60;
            const y = h - normalizedFps * h * 0.9 - 5;
            if (index === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          });
          ctx.stroke();
          ctx.shadowBlur = 0;
        }
      }

      animationFrameId = requestAnimationFrame(drawCharts);
    };

    animationFrameId = requestAnimationFrame(drawCharts);
    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [onThreshold, offThreshold]);

  return (
    <Panel title="실시간 텔레메트리" eyebrow="성능">
      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", fontSize: "11px", color: "#94a3b8" }}>
            <span>핀치 거리 변화율 (Pinch Distance)</span>
            <span style={{ color: "#38bdf8", fontWeight: 600 }}>{pinchDistance.toFixed(3)}</span>
          </div>
          <canvas
            ref={pinchCanvasRef}
            width={340}
            height={90}
            style={{
              width: "100%",
              height: "90px",
              background: "rgba(15, 23, 42, 0.4)",
              border: "1px solid rgba(255, 255, 255, 0.06)",
              borderRadius: "6px",
              display: "block",
            }}
          />
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", fontSize: "11px", color: "#94a3b8" }}>
            <span>
              <span style={{ display: "inline-block", width: "8px", height: "8px", background: "#34d399", borderRadius: "50%", marginRight: "4px" }}></span>
              프레임 레이트 (FPS): {fps}
            </span>
            <span>
              <span style={{ display: "inline-block", width: "8px", height: "8px", background: "#a78bfa", borderRadius: "50%", marginRight: "4px" }}></span>
              손 안정도: {Math.round(stability * 100)}%
            </span>
          </div>
          <canvas
            ref={perfCanvasRef}
            width={340}
            height={90}
            style={{
              width: "100%",
              height: "90px",
              background: "rgba(15, 23, 42, 0.4)",
              border: "1px solid rgba(255, 255, 255, 0.06)",
              borderRadius: "6px",
              display: "block",
            }}
          />
        </div>
      </div>
    </Panel>
  );
}
