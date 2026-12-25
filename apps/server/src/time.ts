import { performance } from 'node:perf_hooks';

/** Epoch time that never jumps backwards when the system clock is adjusted. */
export const serverNow = () => performance.timeOrigin + performance.now();
