export type BoardTheme = 'navy' | 'slate' | 'radar' | 'abyss';

export interface AppSettings {
  botDifficulty: number;
  temperature: number;
  botDelayMs: number;
  boardTheme: BoardTheme;
  showCoordinates: boolean;
  showLastShot: boolean;
  autoPassCurtain: boolean;
  soundMove: boolean;
  soundAlerts: boolean;
  showWinChanceInHeader: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  botDifficulty: 1500,
  temperature: 0.15,
  botDelayMs: 400,
  boardTheme: 'navy',
  showCoordinates: true,
  showLastShot: true,
  autoPassCurtain: true,
  soundMove: true,
  soundAlerts: true,
  showWinChanceInHeader: false,
};

const STORAGE_KEY = 'amiralbatti_settings_v1';

export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors in restricted contexts
  }
}
