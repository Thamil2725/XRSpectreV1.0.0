import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Eye } from 'lucide-react';
import * as adminTestsApi from '../../api/adminTests';
import './MentorReviews.css';

const STATUS_BADGE = {
  PENDING_REVIEW: 'ds-badge--warning',
  REJECTED: 'ds-badge--danger',
  SCHEDULED: 'ds-badge--success',
};

export default function MentorReviews() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    adminTestsApi.listMentorSubmissions()
      .then(setItems)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <div className="mreviews ds-page">
      <div className="mreviews__header ds-page-header">
        <div>
          <h1 className="mreviews__title ds-title">Mentor test reviews</h1>
          <p className="mreviews__subtitle ds-subtitle">Review tests submitted by mentors. Open a request to see its details and decide.</p>
        </div>
        <button className="mreviews__refresh ds-btn ds-btn--secondary" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>

      {error && <div className="mreviews__error ds-alert ds-alert--danger">{error}</div>}

      {loading ? (
        <p className="mreviews__loading ds-muted">Loading…</p>
      ) : items.length === 0 ? (
        <div className="mreviews__empty ds-empty"><span className="ds-empty-title">No mentor submissions yet.</span></div>
      ) : (
        <div className="ds-table-wrap">
          <table className="ds-table mreviews__table">
            <thead>
              <tr>
                <th>Test name</th>
                <th>Audience</th>
                <th>Created by</th>
                <th>Status</th>
                <th className="mreviews__actions-head">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.title}</strong>
                  </td>
                  <td>{(t.instituteNames || t.institutions || []).join(', ') || '—'}</td>
                  <td>
                    <span>{t.createdBy?.name || t.mentorName || '—'}</span>
                    <span className="ds-muted mreviews__email">{t.createdBy?.email || t.mentorEmail || ''}</span>
                  </td>
                  <td>
                    <span className={`ds-badge ${STATUS_BADGE[t.status] || 'ds-badge--neutral'}`}>
                      {(t.status || '').replace('_', ' ')}
                    </span>
                  </td>
                  <td className="mreviews__actions">
                    <button
                      type="button"
                      className="mreviews__view-btn ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"
                      onClick={() => navigate(`/admin/mentor-reviews/${t.id}`)}
                      aria-label={`View review for ${t.title}`}
                      title="View details"
                    >
                      <Eye size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
