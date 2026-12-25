// Hands the sound from the microphone to the page, a fiftieth of a second at a time.
registerProcessor('listen', class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(Math.round(sampleRate / 50)); this.n = 0; }
  process([input]) {
    const from = input && input[0];
    if (from) {
      for (const v of from) {
        this.block[this.n++] = v;
        if (this.n === this.block.length) { this.port.postMessage(this.block.slice()); this.n = 0; }
      }
    }
    return true;
  }
});
