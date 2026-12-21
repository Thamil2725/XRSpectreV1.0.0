import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { wizardPath } from '../../utils/wizardNav';
import { ChevronLeft, Clock, Users, Database, FileQuestion, CheckCircle2, Send } from 'lucide-react';
import { useTestDraft } from '../../context/TestDraftContext';
import { useAuth } from '../../context/AuthContext';
import * as orgApi from '../../api/org';
import * as poolsApi from '../../api/pools';
import ProgressTracker from '../../components/tests/ProgressTracker';
import ShareTestModal from '../../components/tests/ShareTestModal';
import { Share2 } from 'lucide-react';
import './CreateTestSummary.css';

export default function CreateTestSummary() {
  const navigate = useNavigate();
  const location = useLocation();
  const { draft, publishTest, submitTestForReview, resetDraft } = useTestDraft();
  const { user } = useAuth();
  const isMentor = user?.role === 'MENTOR';
  const [institutions, setInstitutions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [poolNames, setPoolNames] = useState([]);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [showShare, setShowShare] = useState(false);

  useEffect(() => {
    orgApi.getInstitutions().then(setInstitutions).catch(() => {});
    orgApi.getDepartments().then(setDepartments).catch(() => {});
    orgApi.getBatches().then(setBatches).catch(() => {});
    const pids = draft.selectedPoolIds || [];
    if (pids.length > 0) {
      Promise.all(pids.map((pid) => poolsApi.getPoolDetails(pid))).then((details) => {
        setPoolNames(details.map((d) => d.name));
      }).catch(() => {});
    }
  }, []);

  const audienceParts = useMemo(() => {
    const instNames = institutions.filter((i) => draft.institutionIds.includes(i.id)).map((i) => i.name);
    const deptNames = departments.filter((d) => draft.departmentIds.includes(d.id)).map((d) => d.name);
    const batchNames = batches.filter((b) => draft.batchIds.includes(b.id)).map((b) => b.name);
    return { institutions: instNames, departments: deptNames, batches: batchNames };
  }, [institutions, departments, batches, draft]);

  const totalPoints = useMemo(() => {
    if (draft.questionSource === 'pool') return 'Varies per student';
    return draft.questions.reduce((sum, q) => sum + (q.points || 0), 0);
  }, [draft]);

  const handleFinish = async () => {
    setError('');
    setPublishing(true);
    try {
      const schedule = {
        startTime: draft.startTime,
        endTime: draft.endTime,
        maxWarnings: draft.maxWarnings,
        securityEnabled: draft.securityEnabled,
      };
      if (isMentor) {
        await submitTestForReview(schedule);
      } else {
        await publishTest(schedule);
      }
      resetDraft();
      navigate(wizardPath(location.pathname, '/tests'), {
        state: isMentor ? { justSubmittedForReview: true } : { justPublished: true },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setPublishing(false);
    }
  };

  const formatDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };

  if (!draft.testId) {
    return (
      <div className="ctsum ds-page">
        <div className="ctsum__empty ds-empty">
          <span className="ds-empty-title">No test draft found.</span>
          <span className="ds-empty-text">Start from the beginning.</span>
          <button className="ctsum__back ds-btn ds-btn--primary" onClick={() => navigate(wizardPath(location.pathname, '/create'))}>
            <ChevronLeft size={15} /> Go to step 1
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ctsum ds-page">
      <ProgressTracker currentStep={3} />

      <div className="ctsum__header ds-page-header">
        <div className="ctsum__heading">
          <h1 className="ctsum__title ds-title">Review your test</h1>
          <p className="ctsum__subtitle ds-subtitle">
            {isMentor
              ? 'Check all the details before submitting. Your test will be sent to an admin for review and published once approved.'
              : 'Check all the details before publishing. Once published, students in the selected audience will be able to access the test during the scheduled window.'}
          </p>
        </div>
      </div>

      {error && (
        <div className="ctsum__error ds-alert ds-alert--danger" role="alert">{error}</div>
      )}

      <div className="ctsum__card ds-card">
        <h3 className="ctsum__card-title ds-card-header"><FileQuestion size={16} /> Test details</h3>
        <div className="ctsum__card-body ds-card-body">
          <div className="ctsum__row">
            <span className="ctsum__label">Title</span>
            <span className="ctsum__value">{draft.title || 'Untitled test'}</span>
          </div>
        </div>
      </div>

      <div className="ctsum__card ds-card">
        <h3 className="ctsum__card-title ds-card-header"><Users size={16} /> Audience</h3>
        <div className="ctsum__card-body ds-card-body">
          {audienceParts.institutions.length > 0 && (
            <div className="ctsum__row">
              <span className="ctsum__label">Institutions</span>
              <span className="ctsum__value">{audienceParts.institutions.join(', ')}</span>
            </div>
          )}
          {audienceParts.departments.length > 0 && (
            <div className="ctsum__row">
              <span className="ctsum__label">Departments</span>
              <span className="ctsum__value">{audienceParts.departments.join(', ')}</span>
            </div>
          )}
          {audienceParts.batches.length > 0 && (
            <div className="ctsum__row">
              <span className="ctsum__label">Batches</span>
              <span className="ctsum__value">{audienceParts.batches.join(', ')}</span>
            </div>
          )}
        </div>
      </div>

      <div className="ctsum__card ds-card">
        <h3 className="ctsum__card-title ds-card-header"><Database size={16} /> Questions</h3>
        <div className="ctsum__card-body ds-card-body">
          <div className="ctsum__row">
            <span className="ctsum__label">Source</span>
            <span className="ctsum__value">{draft.questionSource === 'pool' ? `Pools: ${poolNames.length > 0 ? poolNames.join(', ') : '...'}` : 'Manually added'}</span>
          </div>
          {draft.questionSource === 'pool' ? (
            <>
              <div className="ctsum__row">
                <span className="ctsum__label">Allocation</span>
                <span className="ctsum__value">{draft.questionsPerStudent} Questions</span>
              </div>

            </>
          ) : (
            <div className="ctsum__row">
              <span className="ctsum__label">Questions</span>
              <span className="ctsum__value">{draft.questions.length} question{draft.questions.length !== 1 ? 's' : ''}</span>
            </div>
          )}
          <div className="ctsum__row">
            <span className="ctsum__label">Total points</span>
            <span className="ctsum__value">{totalPoints}</span>
          </div>
        </div>
      </div>

      <div className="ctsum__card ds-card">
        <h3 className="ctsum__card-title ds-card-header"><Clock size={16} /> Schedule</h3>
        <div className="ctsum__card-body ds-card-body">
          <div className="ctsum__row">
            <span className="ctsum__label">Starts</span>
            <span className="ctsum__value">{formatDate(draft.startTime)}</span>
          </div>
          <div className="ctsum__row">
            <span className="ctsum__label">Ends</span>
            <span className="ctsum__value">{formatDate(draft.endTime)}</span>
          </div>
        </div>
      </div>

      <div className="ctsum__footer ds-actions">
        <button className="ctsum__back ds-btn ds-btn--secondary" onClick={() => navigate(wizardPath(location.pathname, '/create/questions'))}>
          <ChevronLeft size={15} /> Back
        </button>
        {!isMentor && (
          <button className="ctsum__share ds-btn ds-btn--secondary" onClick={() => setShowShare(true)}>
            <Share2 size={15} /> Share access
          </button>
        )}
        <button className="ctsum__publish ds-btn ds-btn--primary" disabled={publishing} onClick={handleFinish}>
          {isMentor ? <Send size={16} /> : <CheckCircle2 size={16} />}
          {isMentor
            ? (publishing ? 'Submitting…' : 'Submit for review')
            : (publishing ? 'Publishing…' : 'Publish test')}
        </button>
      </div>

      {showShare && (
        <ShareTestModal testId={draft.testId} testTitle={draft.title} onClose={() => setShowShare(false)} />
      )}
    </div>
  );
}
