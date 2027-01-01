import Decimal from 'decimal.js';
import { CATEGORY_META_MAP } from '../domain/categories';
import type {
  CategoryBreakdownItem,
  IncomeCategoryBreakdownItem,
  MonthlyComparisonPoint,
  MonthlyIncomeComparisonPoint,
} from '../domain/dtos';
import { CurrencyCode } from '../domain/enums';
import { INCOME_CATEGORY_META_MAP } from '../domain/incomeCategories';
import { MoneyService } from '../domain/money';

function escapeAttr(val: string): string {
  return val.replace(/[&<>'"]/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    };
    return map[ch] ?? ch;
  });
}

function formatCompactChartValue(baseNio: Decimal, currency: CurrencyCode, rate: Decimal): string {
  if (baseNio.lessThanOrEqualTo(0)) {
    return '0';
  }
  const converted = MoneyService.fromBaseNio(baseNio, currency, rate);
  if (converted.greaterThanOrEqualTo(1000)) {
    return `${converted.div(1000).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1)}k`;
  }
  return converted.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
}

interface StackedColumnSegment {
  readonly value: Decimal;
  readonly selectedFill: string;
  readonly defaultFill: string;
}

interface ColumnChartSlot {
  readonly monthKey: string;
  readonly shortLabel: string;
  readonly total: Decimal;
  readonly segments: readonly StackedColumnSegment[];
}

function renderColumnChartSvg(
  slots: readonly ColumnChartSlot[],
  selectedMonthKey: string,
  currency: CurrencyCode,
  rate: Decimal,
  ariaLabel: string,
): string {
  const width = 360;
  const height = 185;
  const padTop = 24;
  const padBottom = 34;
  const padX = 12;
  const chartHeight = height - padTop - padBottom;
  const baselineY = padTop + chartHeight;
  const count = Math.max(1, slots.length);
  const slotWidth = (width - padX * 2) / count;
  const barWidth = Math.min(28, slotWidth * 0.52);

  let maxVal = new Decimal(0);
  for (const slot of slots) {
    if (slot.total.greaterThan(maxVal)) {
      maxVal = slot.total;
    }
  }

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = baselineY - chartHeight * ratio;
      return `<line x1="${padX}" y1="${y.toFixed(1)}" x2="${width - padX}" y2="${y.toFixed(1)}" stroke="var(--chart-grid)" stroke-width="1" stroke-dasharray="3 3" />`;
    })
    .join('');

  const columns = slots
    .map((slot, index) => {
      const centerX = padX + slotWidth * index + slotWidth / 2;
      const barX = centerX - barWidth / 2;
      const isSelected = slot.monthKey === selectedMonthKey;

      let barsSvg = '';
      let totalBarHeight = 0;

      if (maxVal.greaterThan(0) && slot.total.greaterThan(0)) {
        let currentY = baselineY;
        const activeSegments = slot.segments.filter((s) => s.value.greaterThan(0));
        barsSvg = activeSegments
          .map((seg) => {
            const segH = Math.max(3, seg.value.div(maxVal).times(chartHeight).toNumber());
            currentY -= segH;
            totalBarHeight += segH;
            const fill = isSelected ? seg.selectedFill : seg.defaultFill;
            const radius = activeSegments.length === 1 ? 6 : 4;
            return `<rect x="${barX.toFixed(1)}" y="${currentY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${segH.toFixed(1)}" rx="${radius}" fill="${fill}" />`;
          })
          .join('');
      } else {
        totalBarHeight = 3;
        barsSvg = `<rect x="${barX.toFixed(1)}" y="${(baselineY - 3).toFixed(1)}" width="${barWidth.toFixed(1)}" height="3" rx="1.5" fill="${isSelected ? 'var(--chart-empty-selected)' : 'var(--chart-empty)'}" />`;
      }

      const valueLabel = formatCompactChartValue(slot.total, currency, rate);
      const valueY = Math.max(12, baselineY - totalBarHeight - 6);
      const monthLabelColor = isSelected ? 'var(--chart-text-strong)' : 'var(--chart-text-muted)';
      const monthLabelWeight = isSelected ? '700' : '500';
      const valueColor = isSelected ? 'var(--chart-text-strong)' : 'var(--chart-text-muted)';

      return `
        <g data-action="select-analytics-month" data-month="${escapeAttr(slot.monthKey)}" class="cursor-pointer">
          <rect x="${(padX + slotWidth * index).toFixed(1)}" y="0" width="${slotWidth.toFixed(1)}" height="${height}" fill="transparent" />
          ${isSelected ? `<rect x="${(barX - 4).toFixed(1)}" y="${padTop - 4}" width="${(barWidth + 8).toFixed(1)}" height="${chartHeight + 8}" rx="8" fill="var(--chart-highlight)" />` : ''}
          ${barsSvg}
          <text x="${centerX.toFixed(1)}" y="${valueY.toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="${isSelected ? '800' : '600'}" fill="${valueColor}">${escapeAttr(valueLabel)}</text>
          <text x="${centerX.toFixed(1)}" y="${(height - 12).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="${monthLabelWeight}" fill="${monthLabelColor}">${escapeAttr(slot.shortLabel)}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" class="w-full h-auto select-none" role="img" aria-label="${escapeAttr(ariaLabel)}">
      ${gridLines}
      <line x1="${padX}" y1="${baselineY}" x2="${width - padX}" y2="${baselineY}" stroke="var(--chart-axis)" stroke-width="1" />
      ${columns}
    </svg>
  `;
}

function renderDonutChartSvg(
  segments: readonly { readonly value: Decimal; readonly colorHex: string }[],
  totalNio: string,
  currency: CurrencyCode,
  rate: Decimal,
  ariaLabel: string,
): string {
  const size = 136;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 48;
  const strokeWidth = 16;
  const circumference = 2 * Math.PI * radius;
  const totalDec = MoneyService.parseDecimal(totalNio);

  let segmentsSvg = '';
  if (totalDec.greaterThan(0)) {
    let accumulatedOffset = 0;
    const active = segments.filter((s) => s.value.greaterThan(0));
    segmentsSvg = active
      .map((seg) => {
        const fraction = seg.value.div(totalDec).toNumber();
        const segLength = fraction * circumference;
        const dashOffset = -accumulatedOffset;
        accumulatedOffset += segLength;

        return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="${seg.colorHex}" stroke-width="${strokeWidth}" stroke-dasharray="${segLength.toFixed(2)} ${(circumference - segLength).toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`;
      })
      .join('');
  } else {
    segmentsSvg = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="var(--chart-empty)" stroke-width="${strokeWidth}" />`;
  }

  const centerAmount = MoneyService.formatDisplay(totalNio, currency, rate, true);

  return `
    <svg viewBox="0 0 ${size} ${size}" class="w-32 h-32 shrink-0 select-none" role="img" aria-label="${escapeAttr(ariaLabel)}">
      <circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="var(--chart-donut-track)" stroke-width="${strokeWidth}" />
      ${segmentsSvg}
      <text x="${cx}" y="${cy - 6}" text-anchor="middle" font-size="9" font-weight="600" fill="var(--chart-text-muted)">TOTAL MES</text>
      <text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="11.5" font-weight="800" fill="var(--chart-text-strong)">${escapeAttr(centerAmount)}</text>
    </svg>
  `;
}

export function buildMonthlyColumnChartSvg(
  series: readonly MonthlyComparisonPoint[],
  selectedMonthKey: string,
  mode: 'daily' | 'combined',
  currency: CurrencyCode,
  rate: Decimal,
): string {
  const slots: ColumnChartSlot[] = series.map((point) => {
    const daily = MoneyService.parseDecimal(point.dailyTotalNio);
    const fixed = MoneyService.parseDecimal(point.fixedTotalNio);
    const goals = MoneyService.parseDecimal(point.goalContributionsNio);

    if (mode === 'daily') {
      return {
        monthKey: point.monthKey,
        shortLabel: point.shortLabel,
        total: daily,
        segments: [
          {
            value: daily,
            selectedFill: 'var(--chart-exp-selected)',
            defaultFill: 'var(--chart-exp-default)',
          },
        ],
      };
    }

    return {
      monthKey: point.monthKey,
      shortLabel: point.shortLabel,
      total: fixed.plus(daily).plus(goals),
      segments: [
        {
          value: fixed,
          selectedFill: 'var(--chart-fixed-selected)',
          defaultFill: 'var(--chart-fixed-default)',
        },
        {
          value: daily,
          selectedFill: 'var(--chart-exp-selected)',
          defaultFill: 'var(--chart-exp-default)',
        },
        {
          value: goals,
          selectedFill: 'var(--chart-goal-selected)',
          defaultFill: 'var(--chart-goal-default)',
        },
      ],
    };
  });

  return renderColumnChartSvg(
    slots,
    selectedMonthKey,
    currency,
    rate,
    'Gráfico comparativo de gastos mensuales',
  );
}

export function buildIncomeColumnChartSvg(
  series: readonly MonthlyIncomeComparisonPoint[],
  selectedMonthKey: string,
  mode: 'variable' | 'combined',
  currency: CurrencyCode,
  rate: Decimal,
): string {
  const slots: ColumnChartSlot[] = series.map((point) => {
    const variable = MoneyService.parseDecimal(point.variableTotalNio);
    const fixed = MoneyService.parseDecimal(point.fixedTotalNio);

    if (mode === 'variable') {
      return {
        monthKey: point.monthKey,
        shortLabel: point.shortLabel,
        total: variable,
        segments: [
          {
            value: variable,
            selectedFill: 'var(--chart-inc-selected)',
            defaultFill: 'var(--chart-inc-default)',
          },
        ],
      };
    }

    return {
      monthKey: point.monthKey,
      shortLabel: point.shortLabel,
      total: fixed.plus(variable),
      segments: [
        {
          value: fixed,
          selectedFill: 'var(--chart-inc-fixed-selected)',
          defaultFill: 'var(--chart-inc-fixed-default)',
        },
        {
          value: variable,
          selectedFill: 'var(--chart-inc-selected)',
          defaultFill: 'var(--chart-inc-default)',
        },
      ],
    };
  });

  return renderColumnChartSvg(
    slots,
    selectedMonthKey,
    currency,
    rate,
    'Gráfico comparativo de ingresos mensuales',
  );
}

export function buildCategoryDonutSvg(
  categories: readonly CategoryBreakdownItem[],
  totalNio: string,
  currency: CurrencyCode,
  rate: Decimal,
): string {
  const segments = categories.map((item) => ({
    value: MoneyService.parseDecimal(item.totalNio),
    colorHex: CATEGORY_META_MAP[item.category].colorHex,
  }));
  return renderDonutChartSvg(segments, totalNio, currency, rate, 'Distribución de gastos por categoría');
}

export function buildIncomeDonutSvg(
  categories: readonly IncomeCategoryBreakdownItem[],
  totalNio: string,
  currency: CurrencyCode,
  rate: Decimal,
): string {
  const segments = categories.map((item) => ({
    value: MoneyService.parseDecimal(item.totalNio),
    colorHex: INCOME_CATEGORY_META_MAP[item.category].colorHex,
  }));
  return renderDonutChartSvg(segments, totalNio, currency, rate, 'Distribución de ingresos por categoría');
}
