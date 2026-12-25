import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ChevronLeft, Clock, Users, Database, FileQuestion, CheckCircle2, XCircle, AlertCircle,
} from 'lucide-react';
import * as adminTestsApi from '../../api/adminTests';
import '../tests/CreateTestSummary.css';

const STATUS_BADGE = {
  PENDING_REVIEW: 'ds-badge--warning',
  REJECTED: 'ds-badge--danger',
  SCHEDULED: 'ds-badge--success',
};

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// Admin view of a mentor-submitted test. Deliberately mirrors the
// create-test review screen (same cards/rows via CreateTestSummary.css)
// minus the wizard progress tracker, plus the review-only fields
// (status, submitted, smart batch, duration, warnings/security) and the
// binary Approve/Reject decision in the footer.
export default function MentorTestReview() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [acting, setActing] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setDetail(await adminTestsApi.getReviewDetail(testId));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [testId]);

  const act = async (action) => {
    setActing(true);
    setError('');
    try {
      const fn = action === 'APPROVE' ? adminTestsApi.approveMentorTest : adminTestsApi.rejectMentorTest;
      await fn(testId);
      navigate('/admin/mentor-reviews');
    } catch (err) {
      setError(err.message);
    } finally {
      setActing(false);
    }
  };

  if (loading) return <p className="ds-muted">Loading review…</p>;
  if (error && !detail) return <div className="ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>;
  if (!detail) return null;

  const totalPoints = detail.questionSource === 'pool'
    ? 'Varies per student'
    : (detail.questions || []).reduce((s, q) => s + (q.points || 0), 0);
  const statusText = (detail.status || '').replace('_', ' ');

  return (
    <div className="ctsum ds-page">
      <div className="ctsum__header ds-page-header">
        <div className="ctsum__heading">
          <h1 className="ctsum__title ds-title">{detail.title}</h1>
          <p className="ctsum__subtitle ds-subtitle">Mentor submission awaiting your review</p>
        </div>
        <span className={`ds-badge ${STATUS_BADGE[detail.status] || 'ds-badge--neutral'}`}>
          {statusText}
        </span>
      </div>

      {error && (
        <div className="ctsum__error ds-alert ds-alert--danger" role="alert">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <div className="ctsum__card ds-card">
        <h3 className="ctsum__card-title ds-card-header"><FileQuestion size={16} /> Test details</h3>
        <div className="ctsum__card-body ds-card-body">
          <div className="ctsum__row">
            <span className="ctsum__label">Title</span>
            <span className="ctsum__value">{detail.title}</span>
          </div>
          <div className="ctsum__row">
            <span className="ctsum__label">Status</span>
            <span className="ctsum__value">{statusText}</span>
          </div>
          <div className="ctsum__row">
            <span className="ctsum__label">Submitted</span>
            <span className="ctsum__value">{formatDate(detail.submittedAt)}</span>
          </div>
        </div>
      </div>

      <div className="ctsum__card ds-card">
        <h3 className="ctsum__card-title ds-card-header"><Users size={16} /> Audience</h3>
        <div className="ctsum__card-body ds-card-body">
          <div className="ctsum__row">
            <span className="ctsum__label">Institutions</span>
            <span className="ctsum__value">{(detail.instituteNames || []).join(', ') || '—'}</span>
          </div>
          {detail.smartBatchName && (
            <div className="ctsum__row">
              <span className="ctsum__label">Smart batch</span>
              <span className="ctsum__value">{detail.smartBatchName}</span>
            </div>
          )}
          {!detail.smartBatchId && (
            <>
              <div className="ctsum__row">
                <span className="ctsum__label">Departments</span>
                <span className="ctsum__value">{(detail.departmentNames || []).join(', ') || '—'}</span>
              </div>
              <div className="ctsum__row">
                <span className="ctsum__label">Batches</span>
                <span className="ctsum__value">{(detail.batchNames || []).join(', ') || '—'}</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="ctsum__card ds-card">
        <h3 className="ctsum__card-title ds-card-header"><Database size={16} /> Questions</h3>
        <div className="ctsum__card-body ds-card-body">
          <div className="ctsum__row">
            <span className="ctsum__label">Source</span>
            <span className="ctsum__value">
              {detail.questionSource === 'pool'
                ? `Pools: ${(detail.poolNames || []).join(', ') || '...'}`
                : 'Manually added'}
            </span>
          </div>
          {detail.questionSource === 'pool' ? (
            <div className="ctsum__row">
              <span className="ctsum__label">Allocation</span>
              <span className="ctsum__value">{detail.questionsPerStudent} Questions</span>
            </div>
          ) : (
            <div className="ctsum__row">
              <span className="ctsum__label">Questions</span>
              <span className="ctsum__value">{(detail.questions || []).length} question{(detail.questions || []).length !== 1 ? 's' : ''}</span>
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
            <span className="ctsum__value">{formatDate(detail.startTime)}</span>
          </div>
          <div className="ctsum__row">
            <span className="ctsum__label">Ends</span>
            <span className="ctsum__value">{formatDate(detail.endTime)}</span>
          </div>
          <div className="ctsum__row">
            <span className="ctsum__label">Duration</span>
            <span className="ctsum__value">{detail.durationMinutes} min</span>
          </div>
          <div className="ctsum__row">
            <span className="ctsum__label">Warnings / Security</span>
            <span className="ctsum__value">{detail.maxWarnings} · {detail.securityEnabled ? 'Enabled' : 'Disabled'}</span>
          </div>
        </div>
      </div>

      <div className="ctsum__footer ds-actions">
        <button
          type="button"
          className="ds-btn ds-btn--secondary"
          onClick={() => navigate('/admin/mentor-reviews')}
        >
          <ChevronLeft size={15} /> Back to mentor reviews
        </button>
        {detail.status === 'PENDING_REVIEW' ? (
          <div className="ds-actions">
            <button type="button" className="ds-btn ds-btn--danger-solid" onClick={() => act('REJECT')} disabled={acting}>
              <XCircle size={14} /> Reject
            </button>
            <button type="button" className="ds-btn ds-btn--success" onClick={() => act('APPROVE')} disabled={acting}>
              <CheckCircle2 size={14} /> Approve &amp; publish
            </button>
          </div>
        ) : (
          <span className="ds-muted">This test has already been reviewed.</span>
        )}
      </div>
    </div>
  );
}
