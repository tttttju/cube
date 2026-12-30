import type { CubeOrder } from '../core/MultiCubeModel.ts';
import type { QualityTier } from '../render/SceneManager.ts';

export interface PersistedAppState {
  completedLessonIds: string[];
  lastOrder: CubeOrder;
  lessonIdxByOrder: Record<CubeOrder, number>;
  bestTpsByDrill: Record<string, number>;
  bestComboByDrill: Record<string, number>;
  audioEnabled: boolean;
  mirrorsVisible: boolean;
  qualityTier: QualityTier;
}

const STORAGE_KEY = 'prism_cube_progress_v1';

export function detectRecommendedQualityTier(isNativeApp: boolean): QualityTier {
  if (typeof window === 'undefined') return 'high';
  const dpr = window.devicePixelRatio || 1;
  const maxPhysicalEdge = Math.max(window.screen?.width || 0, window.screen?.height || 0) * dpr;
  // On 2.5K/3K+ native Android tablets, start on 'balanced' for rock-solid 60fps & lower thermals (user can switch to 'high' anytime!)
  if (isNativeApp && maxPhysicalEdge >= 2200) {
    return 'balanced';
  }
  return 'high';
}

export function loadPersistedState(isNativeApp: boolean): PersistedAppState {
  const defaults: PersistedAppState = {
    completedLessonIds: [],
    lastOrder: 3,
    lessonIdxByOrder: { 2: 0, 3: 0, 4: 0 },
    bestTpsByDrill: {},
    bestComboByDrill: {},
    audioEnabled: true,
    mirrorsVisible: true,
    qualityTier: detectRecommendedQualityTier(isNativeApp),
  };

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;

    const lastOrder: CubeOrder =
      parsed.lastOrder === 2 || parsed.lastOrder === 3 || parsed.lastOrder === 4
        ? parsed.lastOrder
        : 3;

    const lessonIdxByOrder: Record<CubeOrder, number> = {
      2: Math.max(0, Number(parsed.lessonIdxByOrder?.[2] ?? 0) || 0),
      3: Math.max(0, Number(parsed.lessonIdxByOrder?.[3] ?? 0) || 0),
      4: Math.max(0, Number(parsed.lessonIdxByOrder?.[4] ?? 0) || 0),
    };

    const qualityTier: QualityTier =
      parsed.qualityTier === 'balanced' || parsed.qualityTier === 'high'
        ? parsed.qualityTier
        : defaults.qualityTier;

    return {
      completedLessonIds: Array.isArray(parsed.completedLessonIds)
        ? parsed.completedLessonIds.filter((x): x is string => typeof x === 'string')
        : [],
      lastOrder,
      lessonIdxByOrder,
      bestTpsByDrill:
        parsed.bestTpsByDrill && typeof parsed.bestTpsByDrill === 'object'
          ? parsed.bestTpsByDrill
          : {},
      bestComboByDrill:
        parsed.bestComboByDrill && typeof parsed.bestComboByDrill === 'object'
          ? parsed.bestComboByDrill
          : {},
      audioEnabled: typeof parsed.audioEnabled === 'boolean' ? parsed.audioEnabled : true,
      mirrorsVisible: typeof parsed.mirrorsVisible === 'boolean' ? parsed.mirrorsVisible : true,
      qualityTier,
    };
  } catch {
    return defaults;
  }
}

export function savePersistedState(state: PersistedAppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or private browsing storage restrictions
  }
}
