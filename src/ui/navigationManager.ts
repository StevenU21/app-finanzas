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

const TAB_SUBTITLES: Record<TabId, (currentMonthLabel: string) => string> = {
  [TabId.RESUMEN]: (month) => `Resumen de ${month}`,
  [TabId.INGRESOS]: () => 'Entradas fijas y variables',
  [TabId.GASTOS]: () => 'Gastos diarios y compromisos fijos',
  [TabId.ANALISIS]: () => 'Evolución y distribución mensual',
  [TabId.METAS]: () => 'Planes de ahorro y abonos',
  [TabId.CONFIGURACION]: () => 'Preferencias y respaldos locales',
};

export class NavigationManager {
  private activeTab: TabId = TabId.RESUMEN;
  private previousRootTab: TabId = TabId.RESUMEN;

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
      subtitle.textContent = TAB_SUBTITLES[tabName](currentMonthLabel);
    }

    document.querySelectorAll<HTMLElement>('[data-current-month-label]').forEach((el) => {
      el.textContent = currentMonthLabel;
    });
  }

  syncNavigationUI(tabName: TabId = this.activeTab, animate = false): void {
    const backBtn = byId('btn-back');
    const logo = byId('app-logo');
    const isSecondaryView = tabName === TabId.CONFIGURACION;

    this.updateHeaderTitle(tabName);
    // Root tabs in the bottom bar are parallel destinations (no back arrow);
    // only the secondary Settings screen displays the back arrow.
    backBtn.classList.toggle('hidden', !isSecondaryView);
    backBtn.classList.toggle('flex', isSecondaryView);
    logo.classList.toggle('hidden', isSecondaryView);

    setActiveAttr(
      document.getElementById('btn-header-settings'),
      isSecondaryView,
      'aria-current',
    );

    const fab = document.getElementById('btn-mobile-fab');
    if (fab) {
      if (isSecondaryView) {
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

    if (tabName === TabId.CONFIGURACION && this.activeTab !== TabId.CONFIGURACION) {
      this.previousRootTab = this.activeTab;
    } else if (tabName !== TabId.CONFIGURACION) {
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
    if (this.activeTab === TabId.CONFIGURACION) {
      this.switchTab(this.previousRootTab);
    } else if (this.activeTab !== TabId.RESUMEN) {
      this.switchTab(TabId.RESUMEN);
    }
  }

  handleHardwareBack(): boolean {
    if (this.activeTab === TabId.CONFIGURACION) {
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
