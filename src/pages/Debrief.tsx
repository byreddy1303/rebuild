import { useParams } from 'react-router-dom';
import DebriefDayView from '@/components/debrief/DebriefDayView';
import DebriefQuestionView from '@/components/debrief/DebriefQuestionView';
import '@/components/debrief/debrief.css';

/** Mistakes → Debrief: the day's re-attempts (`/reattempts/debrief/:day`) and one question. */
export default function Debrief() {
  const { day, questionUid } = useParams();
  return questionUid ? (
    <DebriefQuestionView day={day} questionUid={questionUid} />
  ) : (
    <DebriefDayView day={day} />
  );
}
