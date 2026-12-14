import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { debriefPath, useDebriefDays } from '@/lib/reattempt-debrief';
import './debrief.css';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The way into Debrief from Mistakes, with the latest day's numbers. */
export default function DebriefEntry() {
  const days = useDebriefDays();
  const latest = days.data?.[0];
  const today = new Date().toLocaleDateString('en-CA');
  let line =
    'Walkthroughs and similar questions for the re-attempts you got wrong, felt unsure about or skipped.';
  if (latest) {
    const when = latest.day === today ? 'Today' : 'Last time';
    const ready = latest.ready > 0 ? `${plural(latest.ready, 'walkthrough')} ready` : null;
    const waiting = latest.waiting > 0 ? `${latest.waiting} at the next check` : null;
    line = `${when}: ${plural(latest.counts.questions, 're-attempt')}, ${latest.counts.wrong} wrong.${
      ready || waiting ? ` ${[ready, waiting].filter(Boolean).join(', ')}.` : ''
    }`;
  }
  return (
    <Link to={debriefPath()} className="debrief-entry">
      <span className="debrief-entry__text">
        <span className="debrief-entry__title">Debrief</span>
        <span className="debrief-entry__line">{line}</span>
      </span>
      <ChevronRight size={16} strokeWidth={1.7} aria-hidden />
    </Link>
  );
}
