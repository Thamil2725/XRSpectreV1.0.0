import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, AlertCircle, Eye, ChevronDown } from 'lucide-react';
import * as mentorApi from '../../api/mentor';
import './MentorStudents.css';

export default function MentorStudents() {
  const navigate = useNavigate();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Per-student expand/collapse of the tests-taken list (collapsed by default).
  const [expandedStudents, setExpandedStudents] = useState(() => new Set());

  const toggleTests = (studentId) => setExpandedStudents((prev) => {
    const next = new Set(prev);
    if (next.has(studentId)) next.delete(studentId);
    else next.add(studentId);
    return next;
  });

  useEffect(() => {
    mentorApi.listStudents()
      .then(setStudents)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mstudents ds-page">
      <div className="mstudents__header ds-page-header">
        <h1 className="mstudents__title ds-title"><Users size={18} /> My students</h1>
        <span className="mstudents__count ds-badge ds-badge--neutral">{students.length} students</span>
      </div>

      {error && <div className="mstudents__banner mstudents__banner--error ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>}

      {loading ? (
        <p className="mstudents__loading ds-muted">Loading students…</p>
      ) : students.length === 0 ? (
        <div className="mstudents__empty ds-empty">No students in your scope yet.</div>
      ) : (
        <div className="mstudents__list">
          <div className="mstudents__student-row mstudents__student-row--head">
            <span>Name</span>
            <span>College</span>
            <span>Department</span>
            <span>Batch</span>
            <span>Tests taken</span>
            <span className="mstudents__actions-head">Actions</span>
          </div>
          {students.map((s) => (
            <div key={s.id} className="mstudents__student">
              <div className="mstudents__student-row">
                <span className="mstudents__name-cell">
                  <span className="mstudents__student-name">{s.name}</span>
                  <span className="mstudents__student-email">{s.email}</span>
                </span>
                <span>{s.institution}</span>
                <span>{s.department}</span>
                <span>{s.batch}</span>
                <span className="mstudents__taken">
                  {(s.attempts.length + (s.pendingTests?.length || 0)) > 0
                    ? `${s.attempts.length} of ${s.attempts.length + (s.pendingTests?.length || 0)} taken`
                    : '—'}
                </span>
                <span className="mstudents__student-actions">
                  {(s.attempts.length + (s.pendingTests?.length || 0)) > 0 ? (
                    <button
                      type="button"
                      className={`mstudents__expand-btn${expandedStudents.has(s.id) ? ' mstudents__expand-btn--open' : ''}`}
                      aria-expanded={expandedStudents.has(s.id)}
                      aria-controls={`student-tests-${s.id}`}
                      aria-label={expandedStudents.has(s.id) ? `Hide ${s.name}'s tests` : `Show ${s.name}'s tests`}
                      title={expandedStudents.has(s.id) ? 'Hide tests' : 'Show tests taken'}
                      onClick={() => toggleTests(s.id)}
                    >
                      <ChevronDown size={14} />
                    </button>
                  ) : (
                    <span className="mstudents__no-tests" aria-hidden="true">—</span>
                  )}
                </span>
              </div>
              {expandedStudents.has(s.id) && (
              <div className="mstudents__student-attempts" id={`student-tests-${s.id}`}>
                {s.attempts.length > 0 && s.attempts.map((a) => {
                  const now = new Date();
                  let status, statusClass;

                  if (a.disqualifiedAt) {
                    status = 'Disqualified';
                    statusClass = 'ds-badge--danger mstudents__attempt-status--disqualified';
                  } else if (a.submittedAt) {
                    status = 'Submitted';
                    statusClass = 'ds-badge--success mstudents__attempt-status--submitted';
                  } else if (a.reopenedAt) {
                    const reopenEnd = new Date(a.reopenEndTime);
                    if (now <= reopenEnd) {
                      status = 'In progress';
                      statusClass = 'ds-badge--info mstudents__attempt-status--in-progress';
                    } else {
                      status = 'Not attempted';
                      statusClass = 'ds-badge--neutral mstudents__attempt-status--none';
                    }
                  } else {
                    const testEnd = new Date(a.testEndTime);
                    if (now <= testEnd) {
                      status = 'In progress';
                      statusClass = 'ds-badge--info mstudents__attempt-status--in-progress';
                    } else {
                      status = 'Not attempted';
                      statusClass = 'ds-badge--neutral mstudents__attempt-status--none';
                    }
                  }

                  const isDone = !!a.submittedAt || !!a.disqualifiedAt;
                  const reopenEnd = a.reopenedAt && a.reopenEndTime ? new Date(a.reopenEndTime) : null;
                  const isReopenPending = a.reopenedAt && !a.submittedAt && a.reopenStartTime && now < new Date(a.reopenStartTime);
                  const isReopenActive = reopenEnd && now <= reopenEnd;
                  const canView = isDone || isReopenPending || isReopenActive;

                  return (
                    <div key={a.id} className="mstudents__attempt">
                      <span className="mstudents__attempt-test">{a.testTitle}</span>
                      <span className="mstudents__attempt-score">{a.totalScore ?? '\u2014'} pts</span>
                      <span className={`mstudents__attempt-status ds-badge ${statusClass}`}>{status}</span>
                      <span className="mstudents__attempt-actions">
                        <button
                          className="mstudents__view-btn ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"
                          onClick={() => navigate(`/mentor/students/${s.id}/attempts/${a.id}`)}
                          title="View attempt details"
                          disabled={!canView}
                        >
                          <Eye size={12} />
                        </button>
                      </span>
                    </div>
                  );
                })}
                {s.attempts.length === 0 && (!s.pendingTests || s.pendingTests.length === 0) && (
                  <span className="mstudents__no-attempts">No tests yet</span>
                )}

                {(s.pendingTests || []).map((t) => {
                  const now = new Date();
                  const testStart = new Date(t.startTime);
                  const testEnd = new Date(t.endTime);
                  let pStatus, pStatusClass;
                  if (now > testEnd) {
                    pStatus = 'Not attempted';
                    pStatusClass = 'ds-badge--neutral mstudents__attempt-status--none';
                  } else if (now < testStart) {
                    pStatus = 'Scheduled';
                    pStatusClass = 'ds-badge--warning mstudents__attempt-status--scheduled';
                  } else {
                    pStatus = 'Active';
                    pStatusClass = 'ds-badge--success mstudents__attempt-status--active';
                  }
                  return (
                    <div key={t.id} className="mstudents__attempt">
                      <span className="mstudents__attempt-test">{t.title}</span>
                      <span className={`mstudents__attempt-status ds-badge ${pStatusClass}`}>{pStatus}</span>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
