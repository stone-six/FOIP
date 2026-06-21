import { create } from 'zustand';

/** Application global UI state */
interface AppState {
  /** Whether the sidebar is collapsed */
  collapsed: boolean;
  /** Toggle sidebar collapsed state */
  toggleCollapsed: () => void;
  /** Set sidebar collapsed state */
  setCollapsed: (collapsed: boolean) => void;

  /** Current theme mode */
  theme: 'light' | 'dark';
  /** Set theme mode */
  setTheme: (theme: 'light' | 'dark') => void;
}

export const useAppStore = create<AppState>((set) => ({
  collapsed: false,
  toggleCollapsed: () => set((state) => ({ collapsed: !state.collapsed })),
  setCollapsed: (collapsed: boolean) => set({ collapsed }),

  theme: 'light',
  setTheme: (theme: 'light' | 'dark') => set({ theme }),
}));
