import * as THREE from 'three';
import { RENDER_CONFIG } from './config';
import { DAY_DEFAULT_EXPOSURE } from '../world/timeOfDay';

export interface RendererBundle {
  renderer: THREE.WebGLRenderer;
  isWebGL2: boolean;
  dpr: number;
  setDpr: (nextDpr: number, minDpr?: number, maxDpr?: number) => void;
  resize: (width: number, height: number) => void;
  syncColorManagement: (exposure?: number) => void;
  dispose: () => void;
}

export function createWebGL2Renderer(canvas: HTMLCanvasElement): RendererBundle {
  const gl2 = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });

  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl2 ?? undefined,
    antialias: true,
    powerPreference: 'high-performance',
  });

  const isWebGL2 = renderer.capabilities.isWebGL2;
  const initialDpr = Math.min(window.devicePixelRatio || 1, RENDER_CONFIG.defaultDpr);

  renderer.setPixelRatio(initialDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = DAY_DEFAULT_EXPOSURE;

  // リアルタイムシャドウは 1024px 基準 (GEMINI.md)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  let currentDpr = initialDpr;

  const setDpr = (
    nextDpr: number,
    minDpr: number = RENDER_CONFIG.minDpr,
    maxDpr: number = RENDER_CONFIG.maxDpr,
  ) => {
    const safeMin = Math.max(0.5, minDpr);
    const safeMax = Math.max(safeMin, Math.min(2.0, maxDpr));
    const clamped = Math.max(safeMin, Math.min(safeMax, nextDpr));
    currentDpr = clamped;
    renderer.setPixelRatio(clamped);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };

  const resize = (width: number, height: number) => {
    renderer.setSize(width, height, false);
  };

  const syncColorManagement = (exposure?: number) => {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if (exposure !== undefined && Number.isFinite(exposure)) {
      renderer.toneMappingExposure = exposure;
    }
  };

  const dispose = () => {
    renderer.dispose();
  };

  return {
    renderer,
    isWebGL2,
    dpr: currentDpr,
    setDpr,
    resize,
    syncColorManagement,
    dispose,
  };
}
