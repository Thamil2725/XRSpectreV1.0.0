import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import AdminLayout from './components/layout/AdminLayout';
import MentorLayout from './components/layout/MentorLayout';
import ProtectedRoute from './components/layout/ProtectedRoute';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { TestDraftProvider } from './context/TestDraftContext';
import { AuthProvider } from './context/AuthContext';

const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const StudentSignupPage = lazy(() => import('./pages/auth/StudentSignupPage'));
const StudentTestList = lazy(() => import('./pages/student/StudentTestList'));
const ExamInstructions = lazy(() => import('./pages/student/ExamInstructions'));
const StudentTest = lazy(() => import('./pages/student/StudentTest'));
const SubmittedPage = lazy(() => import('./pages/student/SubmittedPage'));
const AttemptDetailPage = lazy(() => import('./pages/shared/AttemptDetailPage'));
const AllTests = lazy(() => import('./pages/admin/AllTests'));
const CreateTestAudience = lazy(() => import('./pages/tests/CreateTestAudience'));
const CreateTestQuestions = lazy(() => import('./pages/tests/CreateTestQuestions'));
const CreateTestSchedule = lazy(() => import('./pages/tests/CreateTestSchedule'));
const CreateTestSummary = lazy(() => import('./pages/tests/CreateTestSummary'));
const CreateTestEditLoader = lazy(() => import('./pages/tests/CreateTestEditLoader'));
const ManageOrg = lazy(() => import('./pages/admin/ManageOrg'));
const ManageStudents = lazy(() => import('./pages/admin/ManageStudents'));
const QuestionPools = lazy(() => import('./pages/admin/QuestionPools'));
const ManageAdmins = lazy(() => import('./pages/admin/ManageAdmins'));
const ManageMentors = lazy(() => import('./pages/admin/ManageMentors'));
const MentorDetail = lazy(() => import('./pages/admin/MentorDetail'));
const MentorReviews = lazy(() => import('./pages/admin/MentorReviews'));
const MentorTestReview = lazy(() => import('./pages/mentor/MentorTestReview'));
const Finance = lazy(() => import('./pages/admin/Finance'));
const MentorStudents = lazy(() => import('./pages/mentor/MentorStudents'));
const MentorStudentDetail = lazy(() => import('./pages/mentor/MentorStudentDetail'));

function Lazy({ children }) {
  return <Suspense fallback={<div className="page-loading">Loading…</div>}>{children}</Suspense>;
}

// The create/edit-test wizard, shared by admins and mentors.
const testRoutes = [
  { path: 'tests', element: <Lazy><AllTests /></Lazy> },
  { path: 'create', element: <Lazy><CreateTestAudience /></Lazy> },
  { path: 'create/edit/:testId', element: <Lazy><CreateTestEditLoader /></Lazy> },
  { path: 'create/questions', element: <Lazy><CreateTestQuestions /></Lazy> },
  { path: 'create/schedule', element: <Lazy><CreateTestSchedule /></Lazy> },
  { path: 'create/summary', element: <Lazy><CreateTestSummary /></Lazy> },
];

const attemptRoute = { path: 'students/:studentId/attempts/:attemptId', element: <Lazy><AttemptDetailPage /></Lazy> };

const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/login" replace /> },
  { path: '/login', element: <Lazy><LoginPage /></Lazy> },
  { path: '/signup/student', element: <Lazy><StudentSignupPage /></Lazy> },
  {
    path: '/student/tests',
    element: <ProtectedRoute role="STUDENT"><Lazy><StudentTestList /></Lazy></ProtectedRoute>,
  },
  {
    path: '/student/tests/:testId/instructions',
    element: <ProtectedRoute role="STUDENT"><Lazy><ExamInstructions /></Lazy></ProtectedRoute>,
  },
  {
    path: '/student/tests/:testId',
    element: <ProtectedRoute role="STUDENT"><Lazy><StudentTest /></Lazy></ProtectedRoute>,
  },
  {
    path: '/student/submitted',
    element: <ProtectedRoute role="STUDENT"><Lazy><SubmittedPage /></Lazy></ProtectedRoute>,
  },
  {
    path: '/student/attempts/:attemptId',
    element: <ProtectedRoute role="STUDENT"><Lazy><AttemptDetailPage /></Lazy></ProtectedRoute>,
  },
  {
    path: '/admin',
    element: <ProtectedRoute role="ADMIN"><Lazy><AdminLayout /></Lazy></ProtectedRoute>,
    children: [
      { index: true, element: <Navigate to="tests" replace /> },
      ...testRoutes,
      { path: 'organizations', element: <Lazy><ManageOrg /></Lazy> },
      { path: 'students', element: <Lazy><ManageStudents /></Lazy> },
      attemptRoute,
      { path: 'pools', element: <Lazy><QuestionPools /></Lazy> },
      { path: 'admins', element: <Lazy><ManageAdmins /></Lazy> },
      { path: 'mentor-reviews', element: <Lazy><MentorReviews /></Lazy> },
      { path: 'mentor-reviews/:testId', element: <Lazy><MentorTestReview /></Lazy> },
      { path: 'finance', element: <Lazy><Finance /></Lazy> },
      { path: 'mentors', element: <Lazy><ManageMentors /></Lazy> },
      { path: 'mentors/:mentorId', element: <Lazy><MentorDetail /></Lazy> },
    ],
  },
  {
    path: '/mentor',
    element: <ProtectedRoute role="MENTOR"><Lazy><MentorLayout /></Lazy></ProtectedRoute>,
    children: [
      { index: true, element: <Navigate to="students" replace /> },
      { path: 'students', element: <Lazy><MentorStudents /></Lazy> },
      { path: 'students/:studentId', element: <Lazy><MentorStudentDetail /></Lazy> },
      attemptRoute,
      ...testRoutes,
    ],
  },
  { path: '*', element: <Navigate to="/login" replace /> },
]);

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <TestDraftProvider>
          <RouterProvider router={router} />
        </TestDraftProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
