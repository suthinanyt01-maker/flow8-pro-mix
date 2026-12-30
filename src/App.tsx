import React, { useState } from 'react';
import {
  AudioWaveform,
  Bluetooth,
  BluetoothConnected,
  Bookmark,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Usb,
} from 'lucide-react';
import { BusEqView } from './components/BusEqView';
import { ChannelEditView } from './components/ChannelEditView';
import { ConnectionModal } from './components/ConnectionModal';
import { FxView } from './components/FxView';
import { MixView } from './components/MixView';
import { SnapshotsView } from './components/SnapshotsView';
import { useFlow8Mixer } from './hooks/useFlow8Mixer';
import type { AppView, BusId, MixLayer } from './protocol/types';

export default function App() {
  const mixer = useFlow8Mixer();
  const [view, setView] = useState<AppView>('mix');
  const [layer, setLayer] = useState<MixLayer>('main');
  const [selectedChannel, setSelectedChannel] = useState<number>(1);
  const [selectedBus, setSelectedBus] = useState<'main' | 'mon1' | 'mon2'>('main');
  const [connOpen, setConnOpen] = useState<boolean>(false);

  const handleOpenChannelEdit = (ch: number) => {
    setSelectedChannel(ch);
    setView('channel');
  };

  const handleOpenBusEq = (bus: BusId) => {
    if (bus === 'main' || bus === 'mon1' || bus === 'mon2') {
      setSelectedBus(bus);
      setView('busEq');
    }
  };

  const isHardwareLive = mixer.bleStatus === 'connected' || mixer.midiStatus === 'connected';

  return (
    <div className="app-shell">
      {/* Top Studio Header Bar */}
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-logo">F8</div>
          <div>
            <div className="brand-title">
              FLOW 8 <span className="brand-pro">PRO</span>
            </div>
            <div className="brand-sub">Custom Numeric EQ · BLE &amp; USB</div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="nav-tabs" aria-label="หน้าควบคุมหลัก">
          <button
            type="button"
            className={`nav-tab ${view === 'mix' ? 'is-active' : ''}`}
            onClick={() => setView('mix')}
          >
            <Sliders size={16} />
            <span>MIX</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'channel' ? 'is-active' : ''}`}
            onClick={() => setView('channel')}
          >
            <AudioWaveform size={16} />
            <span>CH EQ</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'busEq' ? 'is-active' : ''}`}
            onClick={() => setView('busEq')}
          >
            <SlidersHorizontal size={16} />
            <span>BUS 9-EQ</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'fx' ? 'is-active' : ''}`}
            onClick={() => setView('fx')}
          >
            <Sparkles size={16} />
            <span>FX</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'snapshots' ? 'is-active' : ''}`}
            onClick={() => setView('snapshots')}
          >
            <Bookmark size={16} />
            <span>SCENES</span>
          </button>
        </nav>

        {/* Connection Status Pills */}
        <div className="top-conn-group">
          <button
            type="button"
            className={`conn-pill ${
              mixer.bleStatus === 'connected'
                ? 'is-ble-on'
                : mixer.bleStatus === 'pairing' || mixer.bleStatus === 'connecting'
                ? 'is-ble-wait'
                : ''
            }`}
            onClick={() => {
              if (mixer.bleStatus === 'off') {
                void mixer.connectBle();
              } else {
                setConnOpen(true);
              }
            }}
            title="เชื่อมต่อ Bluetooth LE (iPad Bluefy / Windows)"
          >
            {mixer.bleStatus === 'connected' ? <BluetoothConnected size={15} /> : <Bluetooth size={15} />}
            <span>
              {mixer.bleStatus === 'connected'
                ? mixer.bleNotify
                  ? 'BLE SYNC'
                  : 'BLE TX-ONLY'
                : mixer.bleStatus === 'pairing'
                ? 'PAIR APP...'
                : mixer.bleStatus === 'connecting'
                ? 'BLE...'
                : 'Bluetooth'}
            </span>
          </button>

          <button
            type="button"
            className={`conn-pill ${mixer.midiStatus === 'connected' ? 'is-midi-on' : ''}`}
            onClick={() => setConnOpen(true)}
            title="ตั้งค่า USB MIDI / Bluetooth / Protocol Log"
          >
            <Usb size={15} />
            <span>{mixer.midiStatus === 'connected' ? 'USB ON' : isHardwareLive ? 'Setup' : 'Demo / Setup'}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="app-main">
        {view === 'mix' && (
          <MixView
            state={mixer.state}
            layer={layer}
            meters={mixer.meters}
            selectedChannel={selectedChannel}
            onChangeLayer={setLayer}
            onSelectChannel={setSelectedChannel}
            onOpenChannelEdit={handleOpenChannelEdit}
            onOpenBusEq={handleOpenBusEq}
            onInputLevel={mixer.setInputLevel}
            onInputSend={mixer.setInputSend}
            onInputPan={mixer.setInputPan}
            onInputMute={mixer.setInputMute}
            onInputSolo={mixer.setInputSolo}
            onBusLevel={mixer.setBusLevel}
            onMainBalance={mixer.setMainBalance}
            onFxMute={mixer.setFxMute}
          />
        )}

        {view === 'channel' && (
          <ChannelEditView
            state={mixer.state}
            selectedChannel={selectedChannel}
            customPresets={mixer.customPresets}
            rtaEngine={mixer.rtaEngine}
            rtaActive={mixer.rtaActive}
            rtaDeviceLabel={mixer.rtaDeviceLabel}
            rtaDevices={mixer.rtaDevices}
            onRefreshRta={mixer.refreshAudioDevices}
            onStartRta={mixer.startUsbRta}
            onStopRta={mixer.stopUsbRta}
            onSelectChannel={setSelectedChannel}
            onChangeName={mixer.setInputCustomName}
            onChangeEqBand={mixer.setInputEqBand}
            onApplyPreset={mixer.applyEqPreset}
            onSaveCustomPreset={mixer.saveCustomEqPreset}
            onDeleteCustomPreset={mixer.deleteCustomEqPreset}
            onLowCutHz={mixer.setInputLowCutHz}
            onGain={mixer.setInputGain}
            onComp={mixer.setInputComp}
            onPan={mixer.setInputPan}
            onPhantom={mixer.setInputPhantom}
            onUsbReturn={mixer.setInputUsbReturn}
            onMute={mixer.setInputMute}
            onSolo={mixer.setInputSolo}
            onSend={mixer.setInputSend}
          />
        )}

        {view === 'busEq' && (
          <BusEqView
            state={mixer.state}
            selectedBus={selectedBus}
            rtaEngine={mixer.rtaEngine}
            rtaActive={mixer.rtaActive}
            rtaDeviceLabel={mixer.rtaDeviceLabel}
            rtaDevices={mixer.rtaDevices}
            onRefreshRta={mixer.refreshAudioDevices}
            onStartRta={mixer.startUsbRta}
            onStopRta={mixer.stopUsbRta}
            onSelectBus={setSelectedBus}
            onChangeBand={mixer.setBusEqBand}
            onResetBusEq={mixer.resetBusEq}
            onLimiter={mixer.setBusLimiter}
            onBusLevel={mixer.setBusLevel}
          />
        )}

        {view === 'fx' && (
          <FxView
            state={mixer.state}
            onFxPreset={mixer.setFxPreset}
            onFxParams={mixer.setFxParams}
            onFxMute={mixer.setFxMute}
            onTempoBpm={mixer.setTempoBpm}
            onTapTempo={mixer.tapTempo}
          />
        )}

        {view === 'snapshots' && (
          <SnapshotsView
            state={mixer.state}
            scenes={mixer.scenes}
            onLoadHardwareSnapshot={mixer.loadHardwareSnapshot}
            onSaveHardwareSnapshot={mixer.saveHardwareSnapshot}
            onSaveLocalScene={mixer.saveLocalScene}
            onDeleteLocalScene={mixer.deleteLocalScene}
            onPushSceneToMixer={mixer.pushStateToMixer}
          />
        )}
      </main>

      {/* Connection & Protocol Modal */}
      <ConnectionModal
        open={connOpen}
        bleStatus={mixer.bleStatus}
        bleDeviceName={mixer.bleDeviceName}
        bleNotify={mixer.bleNotify}
        midiStatus={mixer.midiStatus}
        midiPortName={mixer.midiPortName}
        lastSyncedAt={mixer.lastSyncedAt}
        logs={mixer.logs}
        onClose={() => setConnOpen(false)}
        onConnectBle={() => void mixer.connectBle()}
        onDisconnectBle={mixer.disconnectBle}
        onResetBlePairing={mixer.resetBlePairing}
        onRequestSync={mixer.requestSync}
        onConnectMidi={() => void mixer.connectMidi()}
        onDisconnectMidi={mixer.disconnectMidi}
        onClearLogs={mixer.clearLogs}
      />
    </div>
  );
}
