import { formatMonthLabel, toLocalMonthKey } from '../domain/dateUtils';
import { TabId } from '../domain/enums';
import { byId, setActiveAttr } from './dom';

export const TAB_ORDER: readonly TabId[] = [
  TabId.RESUMEN,
  TabId.INGRESOS,
  TabId.GASTOS,
  TabId.ANALISIS,
  TabId.METAS,
  TabId.CONFIGURACION,
];

const TAB_TITLES: Record<TabId, string> = {
  [TabId.RESUMEN]: 'FinanzaMeta',
  [TabId.INGRESOS]: 'Mis Ingresos',
  [TabId.GASTOS]: 'Mis Gastos',
  [TabId.ANALISIS]: 'Análisis Financiero',
  [TabId.METAS]: 'Metas de Ahorro',
  [TabId.CONFIGURACION]: 'Configuración',
};

export class NavigationManager {
  private activeTab: TabId = TabId.RESUMEN;
  private tabHistory: TabId[] = [TabId.RESUMEN];

  constructor(private readonly onTabActivated: (tab: TabId) => void) {}

  getActiveTab(): TabId {
    return this.activeTab;
  }

  isTabId(val: string | undefined): val is TabId {
    return val !== undefined && (TAB_ORDER as readonly string[]).includes(val);
  }

  updateHeaderTitle(tabName: TabId = this.activeTab): void {
    const title = byId('header-title');
    const subtitle = document.getElementById('header-subtitle');
    const isDesktop = window.innerWidth >= 1024;
    const currentMonthLabel = formatMonthLabel(toLocalMonthKey(new Date()), false);

    title.textContent = tabName === TabId.RESUMEN && isDesktop ? 'Panel Principal' : TAB_TITLES[tabName];

    if (subtitle) {
      subtitle.textContent = `Resumen de ${currentMonthLabel}`;
    }

    document.querySelectorAll<HTMLElement>('[data-current-month-label]').forEach((el) => {
      el.textContent = currentMonthLabel;
    });
  }

  syncNavigationUI(tabName: TabId = this.activeTab, animClass?: string): void {
    const backBtn = byId('btn-back');
    const logo = byId('app-logo');

    this.updateHeaderTitle(tabName);
    if (tabName === TabId.RESUMEN) {
      backBtn.classList.add('hidden');
      logo.classList.remove('hidden');
      this.tabHistory = [TabId.RESUMEN];
    } else {
      backBtn.classList.remove('hidden');
      logo.classList.add('hidden');
    }

    setActiveAttr(
      document.getElementById('btn-header-settings'),
      tabName === TabId.CONFIGURACION,
      'aria-current',
    );

    const fab = document.getElementById('btn-mobile-fab');
    if (fab) {
      if (tabName === TabId.CONFIGURACION) {
        fab.classList.add('hidden');
      } else {
        const isIncomeTab = tabName === TabId.INGRESOS;
        fab.classList.remove('hidden');
        fab.dataset.fabMode = isIncomeTab ? 'income' : 'expense';
        fab.setAttribute('aria-label', isIncomeTab ? 'Registrar ingreso rápido' : 'Registrar gasto rápido');
        const fabLabel = document.getElementById('mobile-fab-label');
        if (fabLabel) {
          fabLabel.textContent = isIncomeTab ? 'Ingreso' : 'Gasto';
        }
      }
    }

    TAB_ORDER.forEach((tab) => {
      const section = byId(`view-${tab}`);
      const isActive = tab === tabName;

      section.classList.remove('animate-slide-right', 'animate-slide-left');
      section.classList.toggle('hidden', !isActive);

      if (isActive && animClass) {
        void section.offsetWidth;
        section.classList.add(animClass);
      }

      setActiveAttr(document.getElementById(`nav-${tab}`), isActive, 'aria-current');
      setActiveAttr(document.getElementById(`desktop-nav-${tab}`), isActive, 'aria-current');
    });
  }

  switchTab(tabName: TabId, isGoingBack = false): boolean {
    if (this.activeTab === tabName) {
      return false;
    }

    const prevIndex = TAB_ORDER.indexOf(this.activeTab);
    const nextIndex = TAB_ORDER.indexOf(tabName);
    const animClass = nextIndex >= prevIndex ? 'animate-slide-right' : 'animate-slide-left';

    if (!isGoingBack) {
      this.tabHistory.push(tabName);
    }

    this.activeTab = tabName;
    this.onTabActivated(tabName);
    this.syncNavigationUI(tabName, animClass);

    const mainEl = document.querySelector('main');
    mainEl?.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  }

  goBack(): void {
    if (this.tabHistory.length > 1) {
      this.tabHistory.pop();
      const previousTab = this.tabHistory[this.tabHistory.length - 1] ?? TabId.RESUMEN;
      this.switchTab(previousTab, true);
    } else {
      this.switchTab(TabId.RESUMEN, true);
    }
  }

  handleHardwareBack(): boolean {
    if (this.activeTab !== TabId.RESUMEN) {
      this.goBack();
      return true;
    }
    return false;
  }
}
