import { create } from 'zustand';

export interface TabItem {
  key: string;
  label: string;
  path: string;
  closable: boolean;
}

interface TabState {
  homeTab: TabItem;
  tabs: TabItem[];
  activeKey: string;
  refreshKey: number;
  setHomeTab: (home: TabItem, prefixFilter?: string) => void;
  addTab: (tab: Omit<TabItem, 'closable'> & { closable?: boolean }) => void;
  removeTab: (targetKey: string) => string | undefined;
  closeOthers: (currentKey: string) => void;
  closeAll: () => string;
  setActiveKey: (key: string) => void;
  reloadCurrentTab: () => void;
}

const DEFAULT_HOME_TAB: TabItem = {
  key: '/dashboard',
  label: 'Dashboard',
  path: '/dashboard',
  closable: false,
};

const isProtectedHomeKey = (key: string, homeKey: string) =>
  key === homeKey || key === '/dashboard' || key === '/employee/dashboard';

export const useTabStore = create<TabState>((set, get) => ({
  homeTab: DEFAULT_HOME_TAB,
  tabs: [DEFAULT_HOME_TAB],
  activeKey: DEFAULT_HOME_TAB.key,
  refreshKey: 0,

  setHomeTab: (home, prefixFilter) => {
    const { tabs, homeTab } = get();
    if (homeTab.key === home.key && tabs.some((t) => t.key === home.key)) {
      return;
    }
    const nonHomeTabs = tabs.filter(
      (t) =>
        t.key !== '/dashboard' &&
        t.key !== '/employee/dashboard' &&
        (!prefixFilter || t.key.startsWith(prefixFilter)),
    );
    set({
      homeTab: { ...home, closable: false },
      tabs: [{ ...home, closable: false }, ...nonHomeTabs],
      activeKey: home.key,
    });
  },

  addTab: (newTab) => {
    const { tabs, homeTab } = get();
    const existing = tabs.find((t) => t.key === newTab.key);
    if (!existing) {
      set({
        tabs: [
          ...tabs,
          {
            ...newTab,
            closable:
              newTab.closable !== false &&
              !isProtectedHomeKey(newTab.key, homeTab.key),
          },
        ],
        activeKey: newTab.key,
      });
    } else {
      set({ activeKey: newTab.key });
    }
  },

  removeTab: (targetKey: string) => {
    const { tabs, activeKey, homeTab } = get();
    if (isProtectedHomeKey(targetKey, homeTab.key)) {
      return activeKey;
    }

    let nextActiveKey = activeKey;
    if (activeKey === targetKey) {
      const idx = tabs.findIndex((t) => t.key === targetKey);
      const nextTab = tabs[idx + 1] || tabs[idx - 1] || homeTab;
      nextActiveKey = nextTab.key;
    }

    set({
      tabs: tabs.filter((t) => t.key !== targetKey),
      activeKey: nextActiveKey,
    });

    return nextActiveKey;
  },

  closeOthers: (currentKey: string) => {
    const { tabs, homeTab } = get();
    const retained = tabs.filter(
      (t) => t.key === homeTab.key || t.key === currentKey,
    );
    set({
      tabs: retained,
      activeKey: currentKey,
    });
  },

  closeAll: () => {
    const { homeTab } = get();
    set({
      tabs: [homeTab],
      activeKey: homeTab.key,
    });
    return homeTab.key;
  },

  setActiveKey: (key: string) => set({ activeKey: key }),

  reloadCurrentTab: () =>
    set((state) => ({ refreshKey: state.refreshKey + 1 })),
}));
