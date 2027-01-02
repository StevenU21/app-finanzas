import type { GoalTimeline } from '../../domain/goals/goalService';
import { MONTH_NAMES_SHORT } from '../../domain/shared/dateUtils';

export interface GoalTimelineLabels {
  readonly label: string;
  readonly dateLabel: string;
}

/**
 * Presentation formatter for domain GoalTimeline data (keeps localized UI strings out of Domain).
 */
export function formatGoalTimeline(timeline: GoalTimeline): GoalTimelineLabels {
  if (timeline.status === 'completed') {
    return {
      label: '¡Completada!',
      dateLabel: 'Lista para comprar',
    };
  }

  if (timeline.status === 'flexible' || timeline.monthsRemaining === null) {
    return {
      label: 'A tu ritmo',
      dateLabel: 'Abonos libres',
    };
  }

  const months = timeline.monthsRemaining;
  let label = '';
  if (months < 12) {
    label = months === 1 ? '1 mes' : `${months} meses`;
  } else {
    const years = Math.floor(months / 12);
    const remMonths = months % 12;
    const yearStr = years === 1 ? '1 año' : `${years} años`;
    const monthStr = remMonths > 0 ? ` y ${remMonths}m` : '';
    label = `${yearStr}${monthStr}`;
  }

  const monthName =
    timeline.estimatedMonthIndex !== null ? (MONTH_NAMES_SHORT[timeline.estimatedMonthIndex] ?? 'Ene') : 'Ene';
  const year = timeline.estimatedYear ?? new Date().getFullYear();

  return {
    label,
    dateLabel: `${monthName} ${year}`,
  };
}
