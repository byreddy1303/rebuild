import type { DebriefCategory } from '@/lib/reattempt-debrief';

export type MarkShape = 'right' | 'wrong' | 'skipped' | 'unknown' | 'open';

const SHAPE: Record<DebriefCategory, MarkShape> = {
  'wrong-sure': 'wrong',
  'wrong-unsure': 'wrong',
  'right-unsure': 'right',
  skipped: 'skipped',
  'right-sure': 'right',
  ungraded: 'unknown'
};

/**
 * The practice view's marks: right is a green square with a tick, wrong a red circle with a
 * cross, skipped a dashed square with a dash. Always shown next to a word.
 */
export function Mark({ shape, size = 24 }: { shape: MarkShape; size?: number }) {
  return (
    <svg className="debrief-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {shape === 'right' && (
        <>
          <rect x="2" y="2" width="20" height="20" rx="5" fill="rgb(var(--color-success))" />
          <path
            d="M7 12.5l3.2 3.2L17 9"
            fill="none"
            stroke="rgb(var(--color-success-contrast))"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {shape === 'wrong' && (
        <>
          <circle cx="12" cy="12" r="10" fill="rgb(var(--color-danger))" />
          <path
            d="M8.5 8.5l7 7M15.5 8.5l-7 7"
            stroke="rgb(var(--color-danger-contrast))"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      )}
      {shape === 'skipped' && (
        <>
          <rect
            x="2.75"
            y="2.75"
            width="18.5"
            height="18.5"
            rx="5"
            fill="none"
            stroke="rgb(var(--color-control))"
            strokeWidth="1.5"
            strokeDasharray="3 2.5"
          />
          <path
            d="M8 12h8"
            stroke="rgb(var(--color-text-muted))"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
      {shape === 'unknown' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="9.25"
            fill="none"
            stroke="rgb(var(--color-control))"
            strokeWidth="1.5"
            strokeDasharray="3 2.5"
          />
          <path
            d="M12 16.5v.01M9.8 9.6a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.5"
            fill="none"
            stroke="rgb(var(--color-text-muted))"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}
      {shape === 'open' && (
        <circle
          cx="12"
          cy="12"
          r="9.25"
          fill="none"
          stroke="rgb(var(--color-control))"
          strokeWidth="1.5"
        />
      )}
    </svg>
  );
}

export function CategoryMark({ category, size }: { category: DebriefCategory; size?: number }) {
  return <Mark shape={SHAPE[category]} size={size} />;
}
