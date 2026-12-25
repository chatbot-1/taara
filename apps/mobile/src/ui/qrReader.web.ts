let ready: Promise<void> | null = null;

/**
 * Gets our own QR reader, from our own address. Safari and Firefox have none, and Chrome's never answered when tried on
 * a Mac, so every browser uses this one. The camera view takes whichever reader the page offers.
 */
async function load(): Promise<void> {
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector');
  await prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? '/qr-reader.wasm' : prefix + path) },
    fireImmediately: true,
  });
  Object.defineProperty(globalThis, 'BarcodeDetector', { value: BarcodeDetector, configurable: true, writable: true });
}

export async function readyToScan(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
  // A failed download can be tried again.
  ready ??= load().catch((e) => { ready = null; throw e; });
  return ready;
}
