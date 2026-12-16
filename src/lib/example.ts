import type { Graph } from './types';
import { DEFAULT_SCRIPT } from './catalog';

/** Scénario d'exemple : ruelle SF de nuit sous la pluie. */
export function exampleGraph(): Graph {
  return {
    scenario: 'Ruelle SF sous la pluie',
    seed: 7,
    nodes: [
      { id: 'start', type: 'start', params: {} },
      { id: 'env', type: 'environment', name: 'Ruelle de nuit', params: { preset: 'sf-street', time: 'night', weather: 'rain' }, duration: 0 },
      { id: 'hero', type: 'object', name: 'Héros', params: { shape: 'character', pos: [0, 0, 1], rot: [0, 0, 0], scale: 1, color: '#d8c7a0', material: 'matte' } },
      { id: 'sign', type: 'object', name: 'Enseigne néon', params: { shape: 'sign', pos: [3.6, 0, -3], rot: [0, -20, 0], scale: 1.2, color: '#ff3fa4', material: 'neon' } },
      { id: 'lamps', type: 'loop', name: 'Lampadaires ×6', params: { count: 6 } },
      { id: 'pole', type: 'object', name: 'Poteau', params: { shape: 'lamppost', pos: ['= -6 + i*2.4', 0, -1.6], rot: [0, 0, 0], scale: 1, color: '#3b4250', material: 'metal' } },
      { id: 'lamp', type: 'light', name: 'Lampe', params: { kind: 'point', pos: ['= -6 + i*2.4', 3.3, -1.3], aim: [0, 0, 0], color: '#ffb866', intensity: 5 }, duration: 0.4, ease: 'out' },
      { id: 'flicker', type: 'script', name: 'Scintillement', params: { target: 'lamp' }, duration: 4, code: DEFAULT_SCRIPT },
      { id: 'cam1', type: 'camera', name: 'Plan large', params: { pos: [0, 1.7, 9], look: 'hero', lens: 32 }, duration: 0 },
      { id: 'camA', type: 'camera', name: 'Travelling droit', params: { pos: [3.5, 1.5, 5.5], look: 'hero', lens: 50 }, duration: 5, ease: 'inOut' },
      { id: 'camB', type: 'camera', name: 'Contre-plongée', params: { pos: [-3.5, 0.6, 4.5], look: '0,1.4,0', lens: 24 }, duration: 5, ease: 'inOut' },
      { id: 'walk', type: 'animate', name: 'Le héros avance', params: { target: 'hero', move: [0, 0, -3], rotate: null, scale: null, color: null, intensity: null, relative: false }, duration: 5, ease: 'inOut' },
      { id: 'turn', type: 'animate', name: 'Le héros se retourne', params: { target: 'hero', move: null, rotate: [0, 180, 0], scale: null, color: null, intensity: null, relative: false }, duration: 2, ease: 'inOut' },
      { id: 'end', type: 'end', params: {} }
    ],
    links: [
      { from: 'start', to: 'env' },
      { from: 'env', to: 'hero' },
      { from: 'hero', to: 'sign' },
      { from: 'sign', to: 'lamps' },
      { from: 'lamps', to: 'pole', name: 'corps', if: 'i < count' },
      { from: 'pole', to: 'lamp' },
      { from: 'lamp', to: 'lamps', name: 'suivant' },
      { from: 'lamps', to: 'flicker', name: 'sortie', if: 'done' },
      { from: 'flicker', to: 'cam1' },
      { from: 'cam1', to: 'camA', name: 'mélange A', weight: 0.6 },
      { from: 'cam1', to: 'camB', name: 'mélange B', weight: 0.4 },
      { from: 'cam1', to: 'walk', name: 'pair', if: 'seed % 2 === 0' },
      { from: 'cam1', to: 'turn', name: 'impair', if: 'seed % 2 !== 0' },
      { from: 'camA', to: 'end' },
      { from: 'camB', to: 'end' },
      { from: 'walk', to: 'end' },
      { from: 'turn', to: 'end' }
    ],
    layout: {
      start: [0, 160], env: [220, 160], hero: [440, 160], sign: [660, 160], lamps: [880, 160],
      pole: [1100, 40], lamp: [1320, 40], flicker: [1100, 300], cam1: [1320, 300],
      camA: [1560, 160], camB: [1560, 300], walk: [1560, 440], turn: [1560, 580], end: [1800, 330]
    }
  };
}
