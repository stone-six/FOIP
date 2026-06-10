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

  /** Notification count (unread) */
  unreadNotifications: number;
  /** Set unread notification count */
  setUnreadNotifications: (count: number) => void;
  /** Increment unread notification count */
  incrementNotifications: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  collapsed: false,
  toggleCollapsed: () => set((state) => ({ collapsed: !state.collapsed })),
  setCollapsed: (collapsed: boolean) => set({ collapsed }),

  theme: 'light',
  setTheme: (theme: 'light' | 'dark') => set({ theme }),

  unreadNotifications: 0,
  setUnreadNotifications: (count: number) => set({ unreadNotifications: count }),
  incrementNotifications: () =>
    set((state) => ({ unreadNotifications: state.unreadNotifications + 1 })),
}));
