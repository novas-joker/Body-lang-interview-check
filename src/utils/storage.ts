import { ChecklistItem, PracticeSession } from '../types';

const SESSIONS_KEY = 'posturelens_sessions_v1';
const CHECKLIST_KEY = 'posturelens_checklist_v1';

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  {
    id: 'eye-level-lens',
    category: 'Camera & Framing',
    title: 'Camera positioned at eye level',
    detail: 'Prop your laptop on books or a stand so you look straight ahead instead of downward.',
    checked: false,
  },
  {
    id: 'headroom-margin',
    category: 'Camera & Framing',
    title: 'Comfortable headroom & shoulder width',
    detail: 'Keep roughly 10–15% space above your head with upper chest and shoulders visible.',
    checked: false,
  },
  {
    id: 'center-alignment',
    category: 'Camera & Framing',
    title: 'Centered inside the frame',
    detail: 'Align your torso vertically with the center guide to keep the shot balanced.',
    checked: false,
  },
  {
    id: 'open-shoulders',
    category: 'Posture & Presence',
    title: 'Relaxed, open shoulders',
    detail: 'Avoid hunching forward or crossing your arms tightly during answers.',
    checked: false,
  },
  {
    id: 'planted-feet',
    category: 'Posture & Presence',
    title: 'Feet flat to minimize chair swiveling',
    detail: 'Grounding both feet keeps upper-body fidgeting low during longer questions.',
    checked: false,
  },
  {
    id: 'lens-glances',
    category: 'Posture & Presence',
    title: 'Look near the lens when concluding points',
    detail: 'Shift gaze from the screen to the camera lens while delivering key takeaways.',
    checked: false,
  },
  {
    id: 'front-lighting',
    category: 'Lighting & Background',
    title: 'Key light placed in front of you',
    detail: 'Avoid sitting directly in front of bright windows that put your face in silhouette.',
    checked: false,
  },
  {
    id: 'neutral-background',
    category: 'Lighting & Background',
    title: 'Tidy, low-distraction background',
    detail: 'Clear visual clutter behind your head and avoid heavy moving reflections.',
    checked: false,
  },
];

export function loadSessions(): PracticeSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: PracticeSession[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadChecklist(): ChecklistItem[] {
  try {
    const raw = localStorage.getItem(CHECKLIST_KEY);
    if (!raw) return DEFAULT_CHECKLIST;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_CHECKLIST;
    const checkedMap = new Map<string, boolean>();
    for (const item of parsed) {
      if (item && typeof item.id === 'string') {
        checkedMap.set(item.id, Boolean(item.checked));
      }
    }
    return DEFAULT_CHECKLIST.map((item) => ({
      ...item,
      checked: checkedMap.get(item.id) ?? false,
    }));
  } catch {
    return DEFAULT_CHECKLIST;
  }
}

export function saveChecklist(items: ChecklistItem[]): void {
  try {
    localStorage.setItem(CHECKLIST_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}
