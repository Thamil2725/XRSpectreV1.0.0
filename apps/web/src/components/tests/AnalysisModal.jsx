import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useTestsApi } from '../../api/tests';
import './AnalysisModal.css';

export default function AnalysisModal({ testId, testTitle, onClose }) {
  const testsApi = useTestsApi();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    testsApi.getTestStats(testId)
      .then(setStats)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [testId, testsApi]);

  const maxCount = stats?.distribution ? Math.max(...stats.distribution.map((d) => d.count), 1) : 1;

  return (
    <div className="amodal__overlay ds-backdrop" onClick={onClose}>
      <div className="amodal ds-modal ds-modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="amodal__header ds-modal-header">
          <div className="amodal__title-group">
            <h2 className="amodal__title ds-modal-title">{testTitle}</h2>
            {stats && (
              <span className={`amodal__status ds-badge ${stats.allFinished ? 'ds-badge--success' : 'ds-badge--warning'}`}>
                {stats.allFinished ? 'Completed' : 'In progress'}
              </span>
            )}
          </div>
          <button className="amodal__close ds-modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        {loading && <p className="amodal__loading ds-hint">Loading analysis...</p>}
        {error && <p className="amodal__error ds-alert ds-alert--danger">{error}</p>}

        {stats && (
          <div className="amodal__body ds-modal-body">
            <div className="amodal__metrics">
              <div className="amodal__metric ds-stat">
                <span className="amodal__metric-value ds-stat-value">{stats.targetAudience}</span>
                <span className="amodal__metric-label ds-stat-label">Target Audience</span>
              </div>
              <div className="amodal__metric ds-stat">
                <span className="amodal__metric-value ds-stat-value">{stats.totalAttempted}</span>
                <span className="amodal__metric-label ds-stat-label">Attempted</span>
              </div>
              <div className="amodal__metric ds-stat">
                <span className="amodal__metric-value ds-stat-value">{stats.overallAverageScore}</span>
                <span className="amodal__metric-label ds-stat-label">Avg Score / {stats.maxPossibleScore}</span>
              </div>
            </div>

            {stats.averageByDepartment.length > 0 && (
              <div className="amodal__section">
                <h3 className="amodal__subhead ds-label">Average Score by Department</h3>
                <div className="amodal__dept-table ds-table-wrap">
                  <div className="amodal__dept-row amodal__dept-row--head">
                    <span>Department</span>
                    <span>Avg Score</span>
                    <span>Count</span>
                  </div>
                  {stats.averageByDepartment.map((d) => (
                    <div className="amodal__dept-row" key={d.department}>
                      <span>{d.department}</span>
                      <span>{d.averageScore}</span>
                      <span>{d.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stats.allFinished && stats.distribution.length > 0 && (
              <div className="amodal__section">
                <h3 className="amodal__subhead ds-label">Mark Distribution</h3>
                <div className="amodal__chart">
                  {stats.distribution.map((d) => (
                    <div className="amodal__bar-wrapper" key={d.range}>
                      <span className="amodal__bar-count">{d.count}</span>
                      <div className="amodal__bar-track">
                        <div
                          className="amodal__bar-fill"
                          style={{ height: `${(d.count / maxCount) * 100}%` }}
                        />
                      </div>
                      <span className="amodal__bar-label">{d.range}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!stats.allFinished && (
              <p className="amodal__hint ds-alert ds-alert--info">Mark distribution will be available once all students have finished the test.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
