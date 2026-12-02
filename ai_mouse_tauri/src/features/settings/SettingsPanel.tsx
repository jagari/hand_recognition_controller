import { useState } from "react";
import { Panel } from "../../components/Panel";
import { StatusPill } from "../../components/StatusPill";
import type { MouseRuntimeState } from "../../lib/controlCenterTypes";
import { MouseEngine } from "../../lib/engine";

type Props = {
  mouse: MouseRuntimeState;
  engine: MouseEngine;
};

const ACTION_OPTIONS = [
  { value: "none", label: "없음 (사용 안 함)" },
  { value: "copy", label: "복사하기 (Cmd/Ctrl+C)" },
  { value: "paste", label: "붙여넣기 (Cmd/Ctrl+V)" },
  { value: "undo", label: "실행 취소 (Cmd/Ctrl+Z)" },
  { value: "volume_up", label: "볼륨 크게 (Volume Up)" },
  { value: "volume_down", label: "볼륨 작게 (Volume Down)" },
  { value: "mute", label: "음소거 (Mute)" },
  { value: "space", label: "스페이스바 (Space - 재생/정지)" },
  { value: "mission_control", label: "창 전환 (Mission Control)" },
];

export function SettingsPanel({ mouse, engine }: Props) {
  const [shortcuts, setShortcuts] = useState(() => ({ ...engine.calibManager.gestureShortcuts }));

  const handleShortcutChange = (gesture: string, action: string) => {
    const updated = { ...shortcuts, [gesture]: action };
    setShortcuts(updated);
    engine.calibManager.gestureShortcuts[gesture] = action;
    engine.calibManager.saveConfig();
  };

  return (
    <Panel title="설정" eyebrow="앱">
      <div className="settings-list">
        <div className="settings-list__item">
          <span>실행 환경</span>
          <strong>Tauri 데스크톱 앱</strong>
        </div>
        <div className="settings-list__item">
          <span>손 인식</span>
          <strong>MediaPipe WASM</strong>
        </div>
        <div className="settings-list__item">
          <span>네이티브 브리지</span>
          <StatusPill label={mouse.bridge === "ready" ? "연결됨" : "연결 실패"} tone={mouse.bridge === "ready" ? "green" : "orange"} />
        </div>
      </div>

      <div style={{ marginTop: '16px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '16px' }}>
        <h5 style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '12px', fontWeight: 600 }}>제스처 단축키 설정</h5>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', color: '#cbd5e1' }}>✌️ Victory 제스처</span>
            <select
              value={shortcuts.Victory}
              onChange={(e) => handleShortcutChange("Victory", e.target.value)}
              style={{
                fontSize: '11px',
                background: 'rgba(15, 23, 42, 0.6)',
                color: '#fff',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '4px',
                padding: '4px 8px',
                outline: 'none',
                width: '180px'
              }}
            >
              {ACTION_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', color: '#cbd5e1' }}>👍 ThumbUp 제스처</span>
            <select
              value={shortcuts.ThumbUp}
              onChange={(e) => handleShortcutChange("ThumbUp", e.target.value)}
              style={{
                fontSize: '11px',
                background: 'rgba(15, 23, 42, 0.6)',
                color: '#fff',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '4px',
                padding: '4px 8px',
                outline: 'none',
                width: '180px'
              }}
            >
              {ACTION_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', color: '#cbd5e1' }}>🤘 RockOn 제스처</span>
            <select
              value={shortcuts.RockOn}
              onChange={(e) => handleShortcutChange("RockOn", e.target.value)}
              style={{
                fontSize: '11px',
                background: 'rgba(15, 23, 42, 0.6)',
                color: '#fff',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '4px',
                padding: '4px 8px',
                outline: 'none',
                width: '180px'
              }}
            >
              {ACTION_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
          </div>
        </div>
      </div>
    </Panel>
  );
}
