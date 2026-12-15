import { Suspense } from 'react';
import { Navigate, createBrowserRouter, createHashRouter } from 'react-router-dom';
import RequireAuth from '@/components/shared/RequireAuth';
import LoadingScreen from '@/components/shared/LoadingScreen';
import Shell from '@/components/layout/Shell';
import RootErrorBoundary from '@/components/shared/RootErrorBoundary';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { backendConfig } from '@/lib/backend-config';

const ClerkAuth = lazyWithRetry(() => import('@/pages/ClerkAuth'));
const ClerkSignup = lazyWithRetry(() => import('@/pages/ClerkSignup'));
const OAuthConsentPage = lazyWithRetry(() => import('@/pages/OAuthConsent'));

const RequestAccess = lazyWithRetry(() => import('@/pages/RequestAccess'));
const NotFound = lazyWithRetry(() => import('@/pages/NotFound'));
const Dashboard = lazyWithRetry(() =>
  backendConfig.isLocal
    ? import('@/components/dashboard/LocalStudyDesk')
    : import('@/pages/Dashboard')
);
const LegacyDashboard = lazyWithRetry(() => import('@/pages/Dashboard'));
const StudyHub = lazyWithRetry(() => import('@/pages/StudyHub'));
const PracticeLab = lazyWithRetry(() => import('@/pages/PracticeLab'));
const SkillStudio = lazyWithRetry(() => import('@/pages/SkillStudio'));
const DoNow = lazyWithRetry(() => import('@/pages/DoNow'));
const QuickCapture = lazyWithRetry(() => import('@/pages/QuickCapture'));
const Mocks = lazyWithRetry(() => import('@/pages/Mocks'));
const TestAnalysis = lazyWithRetry(() => import('@/pages/TestAnalysis'));
const RevisionPack = lazyWithRetry(() => import('@/pages/RevisionPack'));
const SessionNew = lazyWithRetry(() => import('@/pages/SessionNew'));
const SessionActive = lazyWithRetry(() => import('@/pages/SessionActive'));
const SessionReview = lazyWithRetry(() => import('@/pages/SessionReview'));
const Journal = lazyWithRetry(() => import('@/pages/Journal'));
const Patterns = lazyWithRetry(() => import('@/pages/Patterns'));
const Planner = lazyWithRetry(() => import('@/pages/Planner'));
const Reattempts = lazyWithRetry(() => import('@/pages/Reattempts'));
const Debrief = lazyWithRetry(() => import('@/pages/Debrief'));
const WeeklyReview = lazyWithRetry(() => import('@/pages/WeeklyReview'));
const Heatmap = lazyWithRetry(() => import('@/pages/Heatmap'));
const Calibration = lazyWithRetry(() => import('@/pages/Calibration'));
const Log = lazyWithRetry(() => import('@/pages/Log'));
const Formulas = lazyWithRetry(() => import('@/pages/Formulas'));
const SyllabusTracker = lazyWithRetry(() => import('@/pages/SyllabusTracker'));
const TriggerDrill = lazyWithRetry(() => import('@/pages/TriggerDrill'));
const Settings = lazyWithRetry(() => import('@/pages/Settings'));
const Readiness = lazyWithRetry(() => import('@/pages/Readiness'));
const Buddy = lazyWithRetry(() => import('@/pages/Buddy'));
const Pyq = lazyWithRetry(() => import('@/pages/Pyq'));
const TestSeries = lazyWithRetry(() => import('@/pages/TestSeries'));
const PreviousTests = lazyWithRetry(() => import('@/pages/PreviousTests'));
const TopperNotes = lazyWithRetry(() => import('@/pages/TopperNotes'));
const LinearAlgebraLab = lazyWithRetry(() => import('@/pages/LinearAlgebraLab'));
const LearningLibrary = lazyWithRetry(() => import('@/pages/LearningLibrary'));
const LearningMemory = lazyWithRetry(() => import('@/pages/LearningMemory'));
const Workflows = lazyWithRetry(() => import('@/pages/Workflows'));
const ConceptReview = lazyWithRetry(() => import('@/pages/ConceptReview'));
const DevPrimitives = lazyWithRetry(() => import('@/pages/DevPrimitives'));

const devRoutes = import.meta.env.DEV
  ? [
      {
        path: '/dev/primitives',
        element: (
          <Suspense fallback={<LoadingScreen />}>
            <DevPrimitives />
          </Suspense>
        ),
        errorElement: <RootErrorBoundary />
      }
    ]
  : [];

// Application routes.
const routerFactory =
  typeof window !== 'undefined' && window.location.protocol === 'file:'
    ? createHashRouter
    : createBrowserRouter;

export const router = routerFactory([
  ...devRoutes,
  { path: '/auth', element: <ClerkAuth />, errorElement: <RootErrorBoundary /> },
  { path: '/signup', element: <ClerkSignup />, errorElement: <RootErrorBoundary /> },
  { path: '/forgot-pin', element: <ClerkAuth />, errorElement: <RootErrorBoundary /> },
  { path: '/reset-pin', element: <ClerkAuth />, errorElement: <RootErrorBoundary /> },
  { path: '/request-access', element: <RequestAccess />, errorElement: <RootErrorBoundary /> },
  { path: '/oauth-consent', element: <OAuthConsentPage />, errorElement: <RootErrorBoundary /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <Shell />
      </RequireAuth>
    ),
    errorElement: <RootErrorBoundary />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'skills', element: <SkillStudio /> },
      { path: 'practice-lab', element: <PracticeLab /> },
      { path: 'skills/diagnoses/:diagnosisId', element: <SkillStudio /> },
      // Review became Mistakes; keep old links working.
      { path: 'review', element: <Navigate to="/reattempts" replace /> },
      { path: 'knowledge', element: <StudyHub kind="knowledge" /> },
      { path: 'progress', element: <StudyHub kind="progress" /> },
      { path: 'progress/overview', element: <LegacyDashboard /> },
      { path: 'today', element: <DoNow /> },
      { path: 'capture', element: <QuickCapture /> },
      { path: 'mocks', element: <Mocks /> },
      { path: 'mocks/analysis/:analysisId', element: <TestAnalysis /> },
      { path: 'revision-pack', element: <RevisionPack /> },
      { path: 'session/new', element: <SessionNew /> },
      { path: 'session/:id/solve', element: <SessionActive /> },
      { path: 'session/:id/review', element: <SessionReview /> },
      { path: 'journal', element: <Journal /> },
      { path: 'log', element: <Log /> },
      { path: 'patterns', element: <Patterns /> },
      { path: 'pyq', element: <Pyq /> },
      { path: 'tests', element: <TestSeries /> },
      { path: 'tests/previous', element: <PreviousTests /> },
      { path: 'planner', element: <Planner /> },
      { path: 'reattempts', element: <Reattempts /> },
      { path: 'reattempts/:reattemptId', element: <Reattempts /> },
      { path: 'reattempts/debrief', element: <Debrief /> },
      { path: 'reattempts/debrief/:day', element: <Debrief /> },
      { path: 'reattempts/debrief/:day/:questionUid', element: <Debrief /> },
      { path: 'reattempts/debrief/tests/:testId', element: <Debrief /> },
      { path: 'reattempts/debrief/tests/:testId/:questionUid', element: <Debrief /> },
      { path: 'weekly-review', element: <WeeklyReview /> },
      { path: 'heatmap', element: <Heatmap /> },
      { path: 'calibration', element: <Calibration /> },
      { path: 'readiness', element: <Readiness /> },
      { path: 'trigger-drill', element: <TriggerDrill /> },
      { path: 'formulas', element: <Formulas /> },
      { path: 'topper-notes', element: <TopperNotes /> },
      { path: 'linear-algebra-lab', element: <LinearAlgebraLab /> },
      { path: 'learning-library', element: <LearningLibrary /> },
      { path: 'learning-library/:conceptId', element: <LearningLibrary /> },
      { path: 'memory', element: <LearningMemory /> },
      { path: 'memory/:entryId', element: <LearningMemory /> },
      { path: 'workflows', element: <Workflows /> },
      { path: 'workflows/:workflowId', element: <Workflows /> },
      { path: 'concept-review', element: <ConceptReview /> },
      { path: 'concept-review/:reviewId', element: <ConceptReview /> },
      { path: 'syllabus', element: <SyllabusTracker /> },
      { path: 'buddy', element: <Buddy /> },
      { path: 'settings', element: <Settings /> }
    ]
  },
  { path: '*', element: <NotFound />, errorElement: <RootErrorBoundary /> }
]);
