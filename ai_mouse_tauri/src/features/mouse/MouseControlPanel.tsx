import { Metric } from "../../components/Metric";
import { Panel } from "../../components/Panel";
import { StatusPill } from "../../components/StatusPill";
import type { MouseRuntimeState } from "../../lib/controlCenterTypes";

type Props = {
  mouse: MouseRuntimeState;
  onToggle: () => void;
  isPresentationMode: boolean;
  onTogglePresentation: () => void;
};

export function MouseControlPanel({ mouse, onToggle, isPresentationMode, onTogglePresentation }: Props) {
  const bridgeReady = mouse.bridge === "ready";

  return (
    <Panel
      title="마우스 제어"
      eyebrow="출력"
      action={<StatusPill label={isPresentationMode ? "발표 모드" : mouse.enabled ? "활성" : "비활성"} tone={isPresentationMode ? "red" : mouse.enabled ? "green" : "neutral"} />}
    >
      <div className="metric-grid metric-grid--two">
        <Metric label="IPC 브리지" value={bridgeReady ? "연결됨" : mouse.bridge === "checking" ? "확인 중" : "연결 실패"} tone={bridgeReady ? "green" : "orange"} />
        <Metric label="화면" value={mouse.screen ? `${mouse.screen.width} x ${mouse.screen.height}` : "-"} />
        <Metric label="커서 목표" value={mouse.position ? `${mouse.position.x}, ${mouse.position.y}` : "-"} tone="blue" />
        <Metric label="마지막 동작" value={mouse.lastAction} />
      </div>
      
      <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
        <button className="panel-button" onClick={onToggle} disabled={!bridgeReady} style={{ flex: 1, margin: 0 }}>
          {mouse.enabled ? "제어 끄기" : "제어 켜기"}
        </button>
        <button 
          className="panel-button" 
          onClick={onTogglePresentation} 
          disabled={!bridgeReady}
          style={{ 
            flex: 1, 
            margin: 0,
            background: isPresentationMode ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255, 255, 255, 0.04)',
            border: isPresentationMode ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.08)',
            color: isPresentationMode ? '#ef4444' : '#cbd5e1'
          }}
        >
          {isPresentationMode ? "발표 끄기" : "발표 (레이저)"}
        </button>
      </div>
      
      {mouse.error ? <p className="panel-error">{mouse.error}</p> : null}
    </Panel>
  );
}
