import { useParams } from 'react-router-dom';
import DebriefDayView from '@/components/debrief/DebriefDayView';
import DebriefQuestionView from '@/components/debrief/DebriefQuestionView';
import DebriefTestView from '@/components/debrief/DebriefTestView';
import '@/components/debrief/debrief.css';

/**
 * Mistakes → Debrief: the day's re-attempts (`/reattempts/debrief/:day`), a finished test's
 * wrong and unsure answers (`/reattempts/debrief/tests/:testId`), and one question of either.
 */
export default function Debrief() {
  const { day, testId, questionUid } = useParams();
  if (testId) {
    return questionUid ? (
      <DebriefQuestionView testId={testId} questionUid={questionUid} />
    ) : (
      <DebriefTestView testId={testId} />
    );
  }
  return questionUid ? (
    <DebriefQuestionView day={day} questionUid={questionUid} />
  ) : (
    <DebriefDayView day={day} />
  );
}
