import { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ChevronDown, ChevronUp, CheckCircle2, XCircle, AlertCircle,
} from 'lucide-react';
import * as adminTestsApi from '../../api/adminTests';
import '../tests/CreateTestSummary.css';
import './MentorTestReview.css';

const STATUS_BADGE = {
  PENDING_REVIEW: 'ds-badge--warning',
  REJECTED: 'ds-badge--danger',
  SCHEDULED: 'ds-badge--success',
};

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function MentorTestReview() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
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

  return (
    <div className="mtr ds-page">
      <Link to="/admin/mentor-reviews" className="ds-backlink"><ArrowLeft size={14} /> Back to mentor reviews</Link>

      <div className="ds-page-header mtr__header">
        <h1 className="ds-title">{detail.title}</h1>
        <span className={`ds-badge ${STATUS_BADGE[detail.status] || 'ds-badge--neutral'}`}>
          {(detail.status || '').replace('_', ' ')}
        </span>
      </div>

      {error && <div className="ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>}

      <section className="mtr__section">
        <div className="mtr__section-head">
          <h2 className="ds-card-title">Review test</h2>
          <button
            type="button"
            className="ds-btn ds-btn--secondary ds-btn--sm"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            {collapsed ? 'Expand review' : 'Collapse review'}
          </button>
        </div>

        {!collapsed && (
          <div className="ctsum mtr__review ds-card">
            <div className="ctsum__card-body ds-card-body">
              <div className="ctsum__row"><span className="ctsum__label">Title</span><span className="ctsum__value">{detail.title}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Status</span><span className="ctsum__value">{(detail.status || '').replace('_', ' ')}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Submitted</span><span className="ctsum__value">{formatDate(detail.submittedAt)}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Institutions</span><span className="ctsum__value">{(detail.instituteNames || []).join(', ') || '—'}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Smart batch</span><span className="ctsum__value">{detail.smartBatchName || '—'}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Departments</span><span className="ctsum__value">{detail.smartBatchId ? '—' : (detail.departmentNames || []).join(', ') || '—'}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Batches</span><span className="ctsum__value">{detail.smartBatchId ? '—' : (detail.batchNames || []).join(', ') || '—'}</span></div>
              <div className="ctsum__row">
                <span className="ctsum__label">Source</span>
                <span className="ctsum__value">
                  {detail.questionSource === 'pool'
                    ? `Pools: ${(detail.poolNames || []).join(', ') || '...'}`
                    : 'Manually added'}
                </span>
              </div>
              {detail.questionSource === 'pool' ? (
                <div className="ctsum__row"><span className="ctsum__label">Allocation</span><span className="ctsum__value">{detail.questionsPerStudent} Questions</span></div>
              ) : (
                <div className="ctsum__row"><span className="ctsum__label">Questions</span><span className="ctsum__value">{(detail.questions || []).length} question{(detail.questions || []).length !== 1 ? 's' : ''}</span></div>
              )}
              <div className="ctsum__row"><span className="ctsum__label">Total points</span><span className="ctsum__value">{totalPoints}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Starts</span><span className="ctsum__value">{formatDate(detail.startTime)}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Ends</span><span className="ctsum__value">{formatDate(detail.endTime)}</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Duration</span><span className="ctsum__value">{detail.durationMinutes} min</span></div>
              <div className="ctsum__row"><span className="ctsum__label">Warnings / Security</span><span className="ctsum__value">{detail.maxWarnings} · {detail.securityEnabled ? 'Enabled' : 'Disabled'}</span></div>
            </div>
          </div>
        )}
      </section>

      <section className="mtr__section">
        <div className="mtr__section-head">
          <h2 className="ds-card-title">Decision</h2>
          {detail.status === 'PENDING_REVIEW' ? (
            <div className="ds-actions">
              <button className="ds-btn ds-btn--success" onClick={() => act('APPROVE')} disabled={acting}><CheckCircle2 size={14} /> Approve &amp; publish</button>
              <button className="ds-btn ds-btn--danger-solid" onClick={() => act('REJECT')} disabled={acting}><XCircle size={14} /> Reject</button>
            </div>
          ) : (
            <span className="ds-muted">This test has already been reviewed.</span>
          )}
        </div>
      </section>
    </div>
  );
}
