import React, { useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MixerState, SavedScene } from '../protocol/types';

interface SnapshotsViewProps {
  state: MixerState;
  scenes: SavedScene[];
  onLoadHardwareSnapshot: (n: number) => void;
  onSaveHardwareSnapshot: (n: number, name: string) => void;
  onSaveLocalScene: (name: string) => void;
  onDeleteLocalScene: (id: string) => void;
  onPushSceneToMixer: (s: MixerState) => void;
}

export const SnapshotsView: React.FC<SnapshotsViewProps> = ({
  state,
  scenes,
  onLoadHardwareSnapshot,
  onSaveHardwareSnapshot,
  onSaveLocalScene,
  onDeleteLocalScene,
  onPushSceneToMixer,
}) => {
  const [sceneName, setSceneName] = useState('');
  const [saveMode, setSaveMode] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flow8-scene-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as MixerState;
        if (parsed && Array.isArray(parsed.inputs) && parsed.inputs.length === 7 && parsed.buses?.main) {
          if (window.confirm(`นำเข้าไฟล์ "${file.name}" และส่งค่าไปยังมิกเซอร์เลยหรือไม่?`)) {
            onPushSceneToMixer(parsed);
          }
        } else {
          window.alert('ไฟล์ JSON นี้ไม่ใช่รูปแบบ FLOW 8 Pro Scene');
        }
      } catch {
        window.alert('ไม่สามารถอ่านไฟล์ JSON ได้');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="snapshots-view">
      {/* Hardware Snapshots 1-15 + RESET */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Hardware Snapshots (ในตัวเครื่อง FLOW 8)</h2>
            <p className="panel-sub">
              {saveMode
                ? 'โหมดบันทึก (STORE): แตะช่อง 1–15 เพื่อบันทึกค่ามิกซ์ปัจจุบันลงในตัวเครื่อง FLOW 8 โดยตรง'
                : 'แตะเพื่อเรียกใช้งาน Snapshot ที่บันทึกไว้บนเครื่อง FLOW 8 (ช่อง 1–15)'}
            </p>
          </div>
          <div className="panel-actions">
            <button
              type="button"
              className={saveMode ? 'btn-amber-sm' : 'btn-ghost-sm'}
              onClick={() => setSaveMode((v) => !v)}
            >
              <Save size={14} />
              <span>{saveMode ? 'ยกเลิกโหมด Store' : 'บันทึกเข้าเครื่อง (Store)'}</span>
            </button>
            <button
              type="button"
              className="btn-danger-sm"
              onClick={() => {
                if (window.confirm('รีเซ็ตเครื่อง FLOW 8 กลับสู่ค่าเริ่มต้น (Snapshot 16 RESET)?')) {
                  onLoadHardwareSnapshot(16);
                }
              }}
            >
              <RotateCcw size={14} />
              <span>RESET MIXER</span>
            </button>
          </div>
        </div>

        <div className="hw-snapshots-grid">
          {Array.from({ length: 15 }, (_, i) => {
            const num = i + 1;
            const active = state.activeSnapshot === num;
            const label = state.snapshotNames[i] || `Snapshot ${num}`;
            return (
              <button
                key={num}
                type="button"
                className={`hw-snap-btn ${active ? 'is-active' : ''}`}
                style={saveMode ? { borderColor: 'var(--amber)' } : undefined}
                onClick={() => {
                  if (saveMode) {
                    const nextName = window.prompt(`ตั้งชื่อ Snapshot #${num} ที่จะบันทึกลงเครื่อง FLOW 8:`, label);
                    if (nextName !== null) {
                      onSaveHardwareSnapshot(num, nextName);
                      setSaveMode(false);
                    }
                  } else {
                    onLoadHardwareSnapshot(num);
                  }
                }}
              >
                <span className="hw-snap-num">{saveMode ? `STORE #${num}` : `#${num}`}</span>
                <span className="hw-snap-name">{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Local Browser Scenes (saves custom EQ frequencies too!) */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              <HardDrive size={16} style={{ display: 'inline', marginRight: 6 }} />
              Local Scenes (เก็บค่า Custom Freq EQ + ชื่อช่องในเครื่อง)
            </h2>
            <p className="panel-sub">บันทึก/เรียกคืนค่ามิกซ์ทั้งชุด รวมถึงความถี่ Custom EQ ที่ตั้งไว้เป็นตัวเลข และ Export/Import JSON ได้</p>
          </div>

          <div className="panel-actions">
            <button type="button" className="btn-ghost-sm" onClick={exportJson}>
              <Download size={14} />
              <span>Export JSON</span>
            </button>
            <button type="button" className="btn-ghost-sm" onClick={() => fileRef.current?.click()}>
              <Upload size={14} />
              <span>Import JSON</span>
            </button>
            <input ref={fileRef} type="file" accept="application/json" style={{ display: 'none' }} onChange={importJson} />
          </div>
        </div>

        <div className="scene-save-bar">
          <input
            type="text"
            placeholder="ตั้งชื่อ Scene เช่น งานแต่ง acoustic, ไลฟ์สดร้านกาแฟ..."
            value={sceneName}
            onChange={(e) => setSceneName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && sceneName.trim()) {
                onSaveLocalScene(sceneName);
                setSceneName('');
              }
            }}
          />
          <button
            type="button"
            className="btn-amber-sm"
            onClick={() => {
              onSaveLocalScene(sceneName);
              setSceneName('');
            }}
          >
            <Save size={14} />
            <span>บันทึก Scene ปัจจุบัน</span>
          </button>
        </div>

        {scenes.length === 0 ? (
          <div className="empty-state">ยังไม่มี Local Scene ที่บันทึกไว้ — พิมพ์ชื่อด้านบนแล้วกดบันทึกได้เลยครับ</div>
        ) : (
          <div className="local-scenes-list">
            {scenes.map((sc) => (
              <div key={sc.id} className="scene-row">
                <div>
                  <div className="scene-row-name">{sc.name}</div>
                  <div className="scene-row-date">บันทึกเมื่อ {sc.updatedAt}</div>
                </div>
                <div className="scene-row-actions">
                  <button
                    type="button"
                    className="btn-cyan-sm"
                    onClick={() => {
                      if (window.confirm(`โหลด "${sc.name}" และส่งค่าทั้งหมดไปยังเครื่อง FLOW 8 หรือไม่?`)) {
                        onPushSceneToMixer(sc.state);
                      }
                    }}
                  >
                    <Send size={13} />
                    <span>โหลด &amp; ส่งเข้าเครื่อง</span>
                  </button>
                  <button
                    type="button"
                    className="icon-mini-btn is-danger"
                    onClick={() => onDeleteLocalScene(sc.id)}
                    title="ลบ Scene"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
