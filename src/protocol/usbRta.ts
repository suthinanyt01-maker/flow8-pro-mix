/**
 * Optional Direct USB Audio RTA Engine (Web Audio API)
 * Strictly opt-in: intended ONLY for direct digital USB Audio from Behringer FLOW 8 on Windows/USB-C.
 * Never activates automatically and disables all browser speech/mic DSP (AEC/NS/AGC) for flat studio response.
 */

export interface AudioInputOption {
  deviceId: string;
  label: string;
  isFlow8: boolean;
}

export class UsbAudioRta {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private freqData: Float32Array<ArrayBuffer> | null = null;
  private peakHold: Float32Array | null = null;
  private activeDeviceId = '';

  get isActive(): boolean {
    return this.analyser !== null && this.stream !== null;
  }

  get deviceId(): string {
    return this.activeDeviceId;
  }

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  get fftSize(): number {
    return this.analyser?.fftSize ?? 4096;
  }

  async listUsbDevices(): Promise<AudioInputOption[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, i) => {
        const label = d.label || `Audio Input ${i + 1}`;
        const isFlow8 = /flow\s*8|behringer|usb\s*audio/i.test(label);
        return { deviceId: d.deviceId, label, isFlow8 };
      })
      .sort((a, b) => Number(b.isFlow8) - Number(a.isFlow8));
  }

  async start(deviceId?: string): Promise<string> {
    this.stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Audio Input');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });

    const ctx = new AudioContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.78;
    analyser.minDecibels = -95;
    analyser.maxDecibels = -5;

    source.connect(analyser);

    this.stream = stream;
    this.ctx = ctx;
    this.analyser = analyser;
    this.freqData = new Float32Array(new ArrayBuffer(analyser.frequencyBinCount * 4));
    this.peakHold = new Float32Array(analyser.frequencyBinCount).fill(-100);

    const track = stream.getAudioTracks()[0];
    this.activeDeviceId = track?.getSettings?.().deviceId || deviceId || '';
    return track?.label || 'USB Audio Input';
  }

  stop() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.freqData = null;
    this.peakHold = null;
    this.activeDeviceId = '';
  }

  resetPeaks() {
    if (this.peakHold) this.peakHold.fill(-100);
  }

  /** Sample current FFT spectrum in dB and update peak hold */
  readSpectrum(): { bins: Float32Array; peaks: Float32Array; sampleRate: number } | null {
    if (!this.analyser || !this.freqData || !this.peakHold || !this.ctx) return null;
    this.analyser.getFloatFrequencyData(this.freqData);
    for (let i = 0; i < this.freqData.length; i++) {
      const v = this.freqData[i];
      if (v > this.peakHold[i]) {
        this.peakHold[i] = v;
      } else {
        this.peakHold[i] = Math.max(-100, this.peakHold[i] - 0.18);
      }
    }
    return {
      bins: this.freqData,
      peaks: this.peakHold,
      sampleRate: this.ctx.sampleRate,
    };
  }
}
