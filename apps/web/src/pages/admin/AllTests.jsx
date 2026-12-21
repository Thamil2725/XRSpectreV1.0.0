import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { useLocation, Link } from 'react-router-dom';
import { CheckCircle2, Pencil, Trash2, Download, Info, BarChart3, RotateCcw, Clock, Plus } from 'lucide-react';
import { useTestsApi } from '../../api/tests';
import ShareTestModal from '../../components/tests/ShareTestModal';
import { Share2 } from 'lucide-react';
import { downloadFile } from '../../api/client';
import AnalysisModal from '../../components/tests/AnalysisModal';
import ReopenModal from '../../components/tests/ReopenModal';
import ExtendTestModal from '../../components/tests/ExtendTestModal';
import './AllTests.css';

const STATUS_LABEL = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Pending review',
  REJECTED: 'Rejected',
  SCHEDULED: 'Scheduled',
  ACTIVE: 'Active',
  ENDED: 'Ended',
};

const STATUS_CLASS = {
  DRAFT: 'atests__status--draft ds-badge--neutral',
  PENDING_REVIEW: 'atests__status--pending-review ds-badge--warning',
  REJECTED: 'atests__status--rejected ds-badge--danger',
  SCHEDULED: 'atests__status--scheduled ds-badge--warning',
  ACTIVE: 'atests__status--active ds-badge--success',
  ENDED: 'atests__status--ended ds-badge--neutral',
};

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function AudienceInfoPopup({ audience }) {
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const hideTimer = useRef(null);

  const show = () => {
    clearTimeout(hideTimer.current);
    const r = triggerRef.current?.getBoundingClientRect();
    if (r) setPos({ left: r.left, top: r.bottom + 6 });
  };
  const hide = () => { hideTimer.current = setTimeout(() => setPos(null), 150); };

  return (
    <>
      <span ref={triggerRef} className="atests__popup-trigger" onMouseEnter={show} onMouseLeave={hide}>
        <Info size={12} />
      </span>
      {pos && createPortal(
        <div
          className="atests__popup"
          style={{ position: 'fixed', left: pos.left, top: pos.top }}
          onMouseEnter={() => clearTimeout(hideTimer.current)}
          onMouseLeave={() => setPos(null)}
        >
          {audience.map((inst) => (
            <div key={inst.institution} className="atests__popup-group">
              <strong>{inst.institution}</strong>
              {inst.departments.map((d) => (
                <div key={d.name} className="atests__popup-dept">
                  {d.name}
                  {d.batches.length > 0 && (
                    <span className="atests__popup-batches">&nbsp;({d.batches.join(', ')})</span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

export default function AllTests() {
  const location = useLocation();
  const justPublished = location.state?.justPublished;
  const justSubmittedForReview = location.state?.justSubmittedForReview;
  const testsApi = useTestsApi();
  const { user } = useAuth();

  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [deletingId, setDeletingId] = useState(null);
  const [analysisTest, setAnalysisTest] = useState(null);
  const [reopenTestId, setReopenTestId] = useState(null);
  const [extendTest, setExtendTest] = useState(null);
  const [downloadTestId, setDownloadTestId] = useState(null);
  const [downloadSort, setDownloadSort] = useState('desc');
  const [shareTest, setShareTest] = useState(null);
  const [submittingId, setSubmittingId] = useState(null);

  const load = () => testsApi.listTests().then(setTests).catch((err) => setError(err.message));

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, []);

  const handleDelete = async (testId, e) => {
    e.preventDefault();
    if (!window.confirm('Delete this draft test? This cannot be undone.')) return;
    setDeletingId(testId);
    setError('');
    try {
      await testsApi.deleteTest(testId);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadAnalysis = async (testId, sortOrder = 'desc') => {
    try {
      const testObj = tests.find((t) => t.id === testId);
      const testName = (testObj?.title || 'test').replace(/[^a-zA-Z0-9]/g, '_');
      const collegeName = (testObj?.institutions?.[0] || 'org').replace(/[^a-zA-Z0-9]/g, '_');
      const base = user?.role === 'MENTOR' ? '/mentor/tests' : '/admin/tests';
      await downloadFile(`${base}/${testId}/analysis?sort=${sortOrder}`, `${testName}_${collegeName}.xlsx`);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleReopenClose = (didReopen) => {
    setReopenTestId(null);
    if (didReopen) load();
  };

  const handleSubmitForReview = async (testId, e) => {
    e?.preventDefault?.();
    setSubmittingId(testId);
    setError('');
    try {
      await testsApi.submitTestForReview(testId);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDeleteAll = async () => {
    if (!window.confirm('Delete ALL tests? This will permanently remove every test regardless of status. This cannot be undone.')) return;
    setError('');
    setLoading(true);
    try {
      await testsApi.deleteAllTests();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="atests ds-page">
      <div className="atests__header ds-page-header">
        <div>
          <h1 className="ds-title">All tests</h1>
          <p className="ds-subtitle">
            {user?.role === 'MENTOR'
              ? 'All tests created by you across your assigned audience.'
              : 'Every test created across your institutions, departments, and batches.'}
          </p>
        </div>
        <div className="ds-actions">
          {user?.role === 'MENTOR' && (
            <Link to="/mentor/create" className="atests__create ds-btn ds-btn--primary">
              <Plus size={14} /> Create test
            </Link>
          )}
          {tests.length > 0 && (
            <button className="atests__delete-all ds-btn ds-btn--danger" onClick={handleDeleteAll}>
              Delete all tests
            </button>
          )}
        </div>
      </div>

      {justPublished && (
        <div className="atests__banner ds-alert ds-alert--success">
          <CheckCircle2 size={16} />
          Test published. Students in the selected audience can now access it during its scheduled window.
        </div>
      )}

      {justSubmittedForReview && (
        <div className="atests__banner ds-alert ds-alert--success">
          <CheckCircle2 size={16} />
          Test submitted for admin review. It will be published once an admin approves it.
        </div>
      )}

      {error && <p className="atests__message ds-alert ds-alert--danger">{error}</p>}
      {loading && <p className="atests__message ds-muted">Loading tests…</p>}

      {!loading && !error && tests.length === 0 && (
        <div className="atests__empty ds-empty">
          <span className="ds-empty-title">No tests created yet.</span>
        </div>
      )}

      {tests.length > 0 && (
        <div className="atests__table ds-table-wrap">
          <div className="atests__row atests__row--head">
            <span>Test</span>
            <span>Owner</span>
            <span>Audience</span>
            <span className="questions-col">Questions</span>
            <span>Window</span>
            <span>Status</span>
            <span>Actions</span>
          </div>
          {tests.map((t) => (
            <div className="atests__row atests__row--data" key={t.id}>
              <span className="atests__title">
                {t.title}
                {t.sharedWithMe && (
                  <span className="atests__shared-badge" title={`Shared by ${t.ownerName || 'another admin'}`}>
                    Shared ({t.access})
                  </span>
                )}
              </span>
              <span className="atests__owner" title={t.ownerEmail || ''}>
                {t.ownerName || '—'}
                {t.ownerRole === 'MENTOR' && <span className="atests__owner-tag">Mentor</span>}
              </span>
              <span className="atests__audience">
                {t.audience.map((a, i) => (
                  <span key={a.institution} className="atests__inst">
                    {i === 0 && <AudienceInfoPopup audience={t.audience} />}
                    {a.institution}
                  </span>
                ))}
              </span>
              <span className="questions-col">{t.questionCount}</span>
              <span className="atests__window">
                <span className="atests__window-date">{formatDate(t.startTime)}</span>
                <span className="atests__window-time">{formatTime(t.startTime)} – {formatTime(t.endTime)}</span>
              </span>
              <span className={`atests__status ds-badge ${STATUS_CLASS[t.displayStatus] || 'ds-badge--neutral'}`}>{STATUS_LABEL[t.displayStatus]}</span>
              <span className="atests__actions">
                {t.isOwner && user?.role === 'ADMIN' && (
                  <button
                    className="atests__share-btn"
                    onClick={() => setShareTest(t)}
                    aria-label="Share access"
                    title="Share access"
                  >
                    <Share2 size={14} />
                  </button>
                )}
                {t.displayStatus === 'ENDED' ? (
                  <>
                    {t.access !== 'VIEW' && (
                      <button className="atests__action-btn" onClick={() => setReopenTestId(t.id)} aria-label="Reopen test" title="Reopen test">
                        <RotateCcw size={14} />
                      </button>
                    )}
                    <button className="atests__action-btn" onClick={() => setAnalysisTest(t)} aria-label="View analysis" title="View analysis">
                      <BarChart3 size={14} />
                    </button>
                    <button className="atests__download-btn" disabled={t.activeAttemptCount > 0} onClick={() => { setDownloadTestId(t.id); setDownloadSort('desc'); }} aria-label="Download analysis" title={t.activeAttemptCount > 0 ? `${t.activeAttemptCount} student${t.activeAttemptCount === 1 ? '' : 's'} are writing this test` : 'Download analysis'}>
                      <Download size={14} />
                      {t.activeAttemptCount > 0 && <span className="atests__download-count">{t.activeAttemptCount}</span>}
                    </button>
                  </>
                ) : t.displayStatus === 'ACTIVE' ? (
                  t.access !== 'VIEW' ? (
                    <button className="atests__action-btn" onClick={() => setExtendTest(t)} aria-label="Extend test window" title="Extend test window">
                      <Clock size={14} />
                    </button>
                  ) : (
                    <span className="atests__view-only" title="View only">View only</span>
                  )
                ) : t.access !== 'VIEW' ? (
                  <>
                    <Link
                      to={`${user?.role === 'MENTOR' ? '/mentor' : '/admin'}/create/edit/${t.id}`}
                      className="atests__edit-link"
                      aria-label="Edit test"
                      title={user?.role === 'MENTOR' && ['PENDING_REVIEW', 'REJECTED'].includes(t.status) ? 'Edit test (changes must be approved again)' : 'Edit test'}
                    >
                      <Pencil size={14} />
                    </Link>
                    {user?.role === 'MENTOR' && t.status === 'REJECTED' && (
                      <button
                        className="atests__submit-btn ds-btn ds-btn--primary ds-btn--sm"
                        disabled={submittingId === t.id}
                        onClick={(e) => handleSubmitForReview(t.id, e)}
                        title="Submit for admin review"
                      >
                        {submittingId === t.id ? 'Submitting…' : 'Submit for review'}
                      </button>
                    )}
                  </>
                ) : (
                  <span className="atests__view-only" title="View only">View only</span>
                )}
                {t.displayStatus === 'DRAFT' && t.isOwner && (
                  <button
                    className="atests__delete-btn"
                    disabled={deletingId === t.id}
                    onClick={(e) => handleDelete(t.id, e)}
                    aria-label="Delete test"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {analysisTest && (
        <AnalysisModal
          testId={analysisTest.id}
          testTitle={analysisTest.title}
          onClose={() => setAnalysisTest(null)}
        />
      )}

      {reopenTestId && (
        <ReopenModal
          testId={reopenTestId}
          testTitle={tests.find((t) => t.id === reopenTestId)?.title ?? ''}
          onClose={handleReopenClose}
        />
      )}

      {extendTest && (
        <ExtendTestModal
          testId={extendTest.id}
          startTime={extendTest.startTime}
          endTime={extendTest.endTime}
          onClose={(didChange) => { setExtendTest(null); if (didChange) load(); }}
        />
      )}

      {shareTest && (
        <ShareTestModal
          testId={shareTest.id}
          testTitle={shareTest.title}
          onClose={() => setShareTest(null)}
        />
      )}

      {downloadTestId && (
        <div className="atests__overlay ds-backdrop" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setDownloadTestId(null); }}>
          <div className="atests__sort-modal ds-modal">
            <h3>Download scores</h3>
            <p className="atests__sort-desc">Sort by score percentage. Students with the same score are ranked by test completion time.</p>
            <div className="atests__sort-options">
              <label className={`atests__sort-option ${downloadSort === 'desc' ? 'atests__sort-option--active' : ''}`}>
                <input type="radio" name="sortOrder" value="desc" checked={downloadSort === 'desc'} onChange={() => setDownloadSort('desc')} />
                <span className="atests__sort-radio" />
                <span>
                  <strong>Descending</strong>
                  <span className="atests__sort-hint">Highest scores first</span>
                </span>
              </label>
              <label className={`atests__sort-option ${downloadSort === 'asc' ? 'atests__sort-option--active' : ''}`}>
                <input type="radio" name="sortOrder" value="asc" checked={downloadSort === 'asc'} onChange={() => setDownloadSort('asc')} />
                <span className="atests__sort-radio" />
                <span>
                  <strong>Ascending</strong>
                  <span className="atests__sort-hint">Lowest scores first</span>
                </span>
              </label>
            </div>
            <div className="atests__sort-actions">
              <button className="atests__sort-cancel ds-btn ds-btn--ghost" onClick={() => setDownloadTestId(null)}>Cancel</button>
              <button className="atests__sort-download ds-btn ds-btn--primary" onClick={() => { handleDownloadAnalysis(downloadTestId, downloadSort); setDownloadTestId(null); }}>
                <Download size={13} /> Download
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

