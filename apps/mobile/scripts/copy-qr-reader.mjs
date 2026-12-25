// The QR reader for the website (src/ui/qrReader.web.ts). Served from our own address, so
// scanning doesn't depend on, or tell, anyone else.
import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const camera = createRequire(import.meta.url).resolve('expo-camera/package.json');
const detector = createRequire(camera).resolve('barcode-detector');
copyFileSync(createRequire(detector).resolve('zxing-wasm/reader/zxing_reader.wasm'), new URL('../public/qr-reader.wasm', import.meta.url));
