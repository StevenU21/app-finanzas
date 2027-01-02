import { formatMonthLabel, toLocalMonthKey } from '../domain/dateUtils';
import { TabId } from '../domain/enums';
import { byId, setActiveAttr } from './dom';
import type { AppIconName } from './icons';

export interface TabBadgeSpec {
  readonly key: string;
  readonly cls: string;
}

export interface TabSpec {
  readonly id: TabId;
  readonly navLabel: string;
  readonly headerTitle: string;
  readonly desktopHeaderTitle?: string;
  readonly subtitle: (currentMonthLabel: string) => string;
  readonly icon: AppIconName;
  readonly isSecondary: boolean;
  readonly badge?: TabBadgeSpec;
}

/**
 * Single declarative source of truth for all application tabs/routes (OCP).
 */
export const TAB_REGISTRY: readonly TabSpec[] = [
  {
    id: TabId.RESUMEN,
    navLabel: 'Inicio',
    headerTitle: 'FinanzaMeta',
    desktopHeaderTitle: 'Panel Principal',
    subtitle: (month) => `Disponible total · ${month}`,
    icon: 'layout-dashboard',
    isSecondary: false,
  },
  {
    id: TabId.INGRESOS,
    navLabel: 'Ingresos',
    headerTitle: 'Ingresos',
    subtitle: () => 'Entradas registradas por mes',
    icon: 'banknote',
    isSecondary: false,
    badge: {
      key: 'incomes',
      cls: 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300',
    },
  },
  {
    id: TabId.GASTOS,
    navLabel: 'Gastos',
    headerTitle: 'Gastos',
    subtitle: () => 'Gastos registrados por mes',
    icon: 'receipt',
    isSecondary: false,
    badge: {
      key: 'expenses',
      cls: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
    },
  },
  {
    id: TabId.ANALISIS,
    navLabel: 'Análisis',
    headerTitle: 'Análisis',
    subtitle: () => 'Evolución y distribución mensual',
    icon: 'bar-chart-3',
    isSecondary: false,
  },
  {
    id: TabId.METAS,
    navLabel: 'Metas',
    headerTitle: 'Metas',
    subtitle: () => 'Planes de ahorro y abonos',
    icon: 'target',
    isSecondary: false,
    badge: {
      key: 'goals',
      cls: 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300',
    },
  },
  {
    id: TabId.CUENTAS,
    navLabel: 'Cuentas',
    headerTitle: 'Cuentas',
    subtitle: () => 'Saldos por moneda, tasas y traslados',
    icon: 'wallet',
    isSecondary: true,
  },
  {
    id: TabId.CONFIGURACION,
    navLabel: 'Configuración',
    headerTitle: 'Configuración',
    subtitle: () => 'Preferencias y respaldos locales',
    icon: 'settings',
    isSecondary: true,
  },
] as const;

export const TAB_ORDER: readonly TabId[] = TAB_REGISTRY.map((spec) => spec.id);
export const PRIMARY_TABS: readonly TabSpec[] = TAB_REGISTRY.filter((spec) => !spec.isSecondary);
export const SECONDARY_TABS: readonly TabSpec[] = TAB_REGISTRY.filter((spec) => spec.isSecondary);
export const TAB_SPEC_MAP = Object.fromEntries(
  TAB_REGISTRY.map((spec) => [spec.id, spec]),
) as Readonly<Record<TabId, TabSpec>>;

const TAB_ID_SET = new Set<string>(TAB_ORDER);

export class NavigationManager {
  private activeTab: TabId = TabId.RESUMEN;
  private previousRootTab: TabId = TabId.RESUMEN;

  constructor(private readonly onTabActivated: (tab: TabId) => void) {}

  getActiveTab(): TabId {
    return this.activeTab;
  }

  isTabId(val: string | undefined): val is TabId {
    return val !== undefined && TAB_ID_SET.has(val);
  }

  updateHeaderTitle(tabName: TabId = this.activeTab): void {
    const spec = TAB_SPEC_MAP[tabName];
    const title = byId('header-title');
    const subtitle = document.getElementById('header-subtitle');
    const isDesktop = window.innerWidth >= 1024;
    const currentMonthLabel = formatMonthLabel(toLocalMonthKey(new Date()), false);

    title.textContent = isDesktop && spec.desktopHeaderTitle ? spec.desktopHeaderTitle : spec.headerTitle;

    if (subtitle) {
      subtitle.textContent = spec.subtitle(currentMonthLabel);
    }

    document.querySelectorAll<HTMLElement>('[data-current-month-label]').forEach((el) => {
      el.textContent = currentMonthLabel;
    });
  }

  syncNavigationUI(tabName: TabId = this.activeTab, animate = false): void {
    const backBtn = byId('btn-back');
    const logo = byId('app-logo');
    const isSecondaryView = TAB_SPEC_MAP[tabName].isSecondary;

    this.updateHeaderTitle(tabName);
    backBtn.classList.toggle('hidden', !isSecondaryView);
    backBtn.classList.toggle('flex', isSecondaryView);
    logo.classList.toggle('hidden', isSecondaryView);

    setActiveAttr(
      document.getElementById('btn-header-settings'),
      tabName === TabId.CONFIGURACION,
      'aria-current',
    );

    TAB_ORDER.forEach((tab) => {
      const section = byId(`view-${tab}`);
      const isActive = tab === tabName;

      section.classList.remove('animate-view-fade');
      section.classList.toggle('hidden', !isActive);

      if (isActive && animate) {
        void section.offsetWidth;
        section.classList.add('animate-view-fade');
      }

      setActiveAttr(document.getElementById(`nav-${tab}`), isActive, 'aria-current');
      setActiveAttr(document.getElementById(`desktop-nav-${tab}`), isActive, 'aria-current');
    });
  }

  switchTab(tabName: TabId): boolean {
    if (this.activeTab === tabName) {
      return false;
    }

    const nextIsSecondary = TAB_SPEC_MAP[tabName].isSecondary;
    const currentIsSecondary = TAB_SPEC_MAP[this.activeTab].isSecondary;

    if (nextIsSecondary && !currentIsSecondary) {
      this.previousRootTab = this.activeTab;
    } else if (!nextIsSecondary) {
      this.previousRootTab = tabName;
    }

    this.activeTab = tabName;
    this.onTabActivated(tabName);
    this.syncNavigationUI(tabName, true);

    const mainEl = document.querySelector('main');
    mainEl?.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  }

  goBack(): void {
    if (TAB_SPEC_MAP[this.activeTab].isSecondary) {
      this.switchTab(this.previousRootTab);
    } else if (this.activeTab !== TabId.RESUMEN) {
      this.switchTab(TabId.RESUMEN);
    }
  }

  handleHardwareBack(): boolean {
    if (TAB_SPEC_MAP[this.activeTab].isSecondary) {
      this.goBack();
      return true;
    }
    if (this.activeTab !== TabId.RESUMEN) {
      this.switchTab(TabId.RESUMEN);
      return true;
    }
    return false;
  }
}
