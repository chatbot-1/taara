import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { SkyRenderer } from './renderer';
import { sky } from './store';

/** The living sky behind every screen (iOS and Android). */
export function Sky() {
  const size = useRef({ w: 0, h: 0 });
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onContext = (gl: ExpoWebGLRenderingContext) => {
    const renderer = new SkyRenderer(gl as unknown as WebGLRenderingContext);
    const loop = () => {
      const { w, h } = size.current;
      if (w > 0) {
        renderer.resize(w, h, gl.drawingBufferWidth / w);
        renderer.frame(performance.now());
        gl.endFrameEXP();
      }
      raf.current = requestAnimationFrame(loop);
    };
    loop();
  };

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        size.current = { w, h };
        sky.size = { w, h };
      }}
    >
      <GLView style={StyleSheet.absoluteFill} onContextCreate={onContext} />
    </View>
  );
}
