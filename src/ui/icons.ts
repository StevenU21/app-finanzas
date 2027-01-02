import {
  AlertTriangle,
  Archive,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Briefcase,
  Bus,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Coins,
  Copy,
  CreditCard,
  Delete,
  Download,
  FileJson,
  Film,
  Fingerprint,
  Fuel,
  Gift,
  HardDrive,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  LayoutDashboard,
  Lock,
  Moon,
  PawPrint,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  RotateCcw,
  Settings,
  ShieldCheck,
  Store,
  Sun,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Utensils,
  Wallet,
  X,
  Zap,
  createElement,
} from 'lucide';

const APP_ICONS = {
  'alert-triangle': AlertTriangle,
  archive: Archive,
  'arrow-down-left': ArrowDownLeft,
  'arrow-left': ArrowLeft,
  'arrow-left-right': ArrowLeftRight,
  'arrow-up-right': ArrowUpRight,
  banknote: Banknote,
  'bar-chart-3': BarChart3,
  briefcase: Briefcase,
  bus: Bus,
  'calendar-days': CalendarDays,
  'check-circle-2': CheckCircle2,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'circle-dollar-sign': CircleDollarSign,
  coins: Coins,
  copy: Copy,
  'credit-card': CreditCard,
  delete: Delete,
  download: Download,
  'file-json': FileJson,
  film: Film,
  fingerprint: Fingerprint,
  fuel: Fuel,
  gift: Gift,
  'hard-drive': HardDrive,
  'heart-pulse': HeartPulse,
  home: Home,
  landmark: Landmark,
  laptop: Laptop,
  'layout-dashboard': LayoutDashboard,
  lock: Lock,
  moon: Moon,
  'paw-print': PawPrint,
  pencil: Pencil,
  'piggy-bank': PiggyBank,
  plus: Plus,
  receipt: Receipt,
  repeat: Repeat,
  'rotate-ccw': RotateCcw,
  settings: Settings,
  'shield-check': ShieldCheck,
  store: Store,
  sun: Sun,
  target: Target,
  'trash-2': Trash2,
  'trending-down': TrendingDown,
  'trending-up': TrendingUp,
  upload: Upload,
  utensils: Utensils,
  wallet: Wallet,
  x: X,
  zap: Zap,
} as const;

export type AppIconName = keyof typeof APP_ICONS;

export function isAppIconName(name: string): name is AppIconName {
  return name in APP_ICONS;
}

const DEFAULT_SVG_ATTRS: Readonly<Record<string, string | number>> = {
  xmlns: 'http://www.w3.org/2000/svg',
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};

/**
 * Hydrates only un-rendered `<i data-lucide="...">` placeholders within `root`,
 * avoiding full-document rescans and preventing already-mounted SVGs from being rebuilt.
 */
export function renderIcons(root: ParentNode = document): void {
  const placeholders = root.querySelectorAll('i[data-lucide]');
  for (const el of placeholders) {
    const iconName = el.getAttribute('data-lucide');
    if (!iconName || !(iconName in APP_ICONS)) {
      continue;
    }
    const iconNode = APP_ICONS[iconName as AppIconName];

    const mergedAttrs: Record<string, string | number> = {
      ...DEFAULT_SVG_ATTRS,
      'data-lucide': iconName,
    };
    const classSet = new Set<string>(['lucide', `lucide-${iconName}`]);

    for (const attr of Array.from(el.attributes)) {
      if (attr.name === 'class') {
        for (const cls of attr.value.split(/\s+/)) {
          if (cls) {
            classSet.add(cls);
          }
        }
      } else {
        mergedAttrs[attr.name] = attr.value;
      }
    }
    mergedAttrs.class = Array.from(classSet).join(' ');

    const svgEl = createElement(['svg', mergedAttrs, iconNode]);
    el.parentNode?.replaceChild(svgEl, el);
  }
}
