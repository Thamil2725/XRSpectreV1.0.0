import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, Search, RotateCcw, CheckCircle2, XCircle, Users, Clock, Eye, Trash2, FileSpreadsheet, AlertCircle, ChevronDown } from 'lucide-react';
import * as studentsApi from '../../api/students';
import * as orgApi from '../../api/org';
import CustomSelect from '../../components/ui/CustomSelect';
import DatePicker from '../../components/ui/DatePicker';
import TimePicker from '../../components/ui/TimePicker';
import './ManageStudents.css';

export default function ManageStudents() {
  const navigate = useNavigate();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [institutionId, setInstitutionId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [batchId, setBatchId] = useState('');

  // Pagination (server-side): pageSize is one of 25/50/100.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);

  const [institutions, setInstitutions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [batches, setBatches] = useState([]);

  // bulk upload state
  const [showUpload, setShowUpload] = useState(false);
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [uploadResult, setUploadResult] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // reopen state
  const [reopening, setReopening] = useState(null);
  const [reopenModal, setReopenModal] = useState(null); // { studentId, testId }
  const [reopenStartDate, setReopenStartDate] = useState('');
  const [reopenStartTime, setReopenStartTime] = useState('');
  const [reopenEndDate, setReopenEndDate] = useState('');
  const [reopenEndTime, setReopenEndTime] = useState('');
  const [deleting, setDeleting] = useState(null);
  // Per-student expand/collapse of the tests-taken list (collapsed by default).
  const [expandedStudents, setExpandedStudents] = useState(() => new Set());

  const toggleTests = (studentId) => setExpandedStudents((prev) => {
    const next = new Set(prev);
    if (next.has(studentId)) next.delete(studentId);
    else next.add(studentId);
    return next;
  });

  useEffect(() => {
    orgApi.getInstitutions().then(setInstitutions).catch(() => {});
  }, []);

  useEffect(() => {
    if (institutionId) {
      orgApi.getDepartments(institutionId).then(setDepartments).catch(() => {});
      setDepartmentId('');
      setBatchId('');
    } else {
      setDepartments([]);
      setDepartmentId('');
      setBatchId('');
    }
  }, [institutionId]);

  useEffect(() => {
    if (departmentId) {
      orgApi.getBatches(institutionId, departmentId).then(setBatches).catch(() => {});
      setBatchId('');
    } else {
      setBatches([]);
      setBatchId('');
    }
  }, [departmentId]);

  const loadStudents = (pageToLoad = page, sizeToLoad = pageSize) => {
    setLoading(true);
    setError('');
    studentsApi.listStudents({ institutionId, departmentId, batchId, search: search || undefined, page: pageToLoad, limit: sizeToLoad })
      .then((res) => {
        if (Array.isArray(res)) {
          setStudents(res);
          setTotal(res.length);
        } else {
          setStudents(res.students || []);
          setTotal(res.total || 0);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadStudents(); }, [institutionId, departmentId, batchId, page, pageSize]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    loadStudents(1);
  };

  const handleReopenClick = (studentId, testId) => {
    setReopenStartDate('');
    setReopenStartTime('');
    setReopenEndDate('');
    setReopenEndTime('');
    setReopenModal({ studentId, testId });
  };

  const handleConfirmReopen = async () => {
    if (!reopenModal) return;
    if (!reopenStartDate || !reopenStartTime || !reopenEndDate || !reopenEndTime) return;
    const start = new Date(`${reopenStartDate}T${reopenStartTime}`);
    const end = new Date(`${reopenEndDate}T${reopenEndTime}`);
    if (end <= start) { alert('End time must be after start time.'); return; }
    setReopening(reopenModal.studentId);
    try {
      await studentsApi.reopenAttempt(reopenModal.testId, reopenModal.studentId, start.toISOString(), end.toISOString());
      setReopenModal(null);
      loadStudents();
    } catch (err) {
      alert(err.message);
    } finally {
      setReopening(null);
    }
  };

  const handleCancelReopen = () => {
    setReopenModal(null);
  };

  const handleDeleteStudent = async (studentId, name) => {
    if (!window.confirm(`Delete "${name}"? This will permanently remove the student and all their test data.`)) return;
    setDeleting(studentId);
    try {
      await studentsApi.deleteStudent(studentId);
      // Deleting the last row of a page beyond the first steps back a page.
      if (students.length === 1 && page > 1) setPage((p) => p - 1);
      else loadStudents();
    } catch (err) {
      alert(err.message);
    } finally {
      setDeleting(null);
    }
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setUploadResult(null);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(evt.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(ws, { defval: '' });
        if (data.length === 0) {
          setParsedRows([]);
          setUploadResult({ success: 0, errors: [{ row: 0, email: '', message: 'File is empty or has no data rows.' }] });
          return;
        }

        const FIELD_MAP = {
          name: ['name', 'student name', 'full name', 'student_name'],
          email: ['email', 'email address', 'student email', 'e-mail', 'email_address'],
          password: ['password', 'pass', 'passwd', 'pwd'],
          institution: ['institution', 'college', 'university', 'school', 'inst'],
          department: ['department', 'dept', 'branch', 'dept_name'],
          batch: ['batch', 'batch name', 'year', 'section'],
        };

        const headers = Object.keys(data[0]);
        const colMapping = {};
        headers.forEach((col) => {
          const norm = col.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
          Object.keys(FIELD_MAP).forEach((field) => {
            if (!colMapping[field] && FIELD_MAP[field].some((alias) => norm === alias || norm.startsWith(alias + ' '))) {
              colMapping[field] = col;
            }
          });
        });

        const missing = ['name', 'email', 'password'].filter((f) => !colMapping[f]);
        if (missing.length > 0) {
          setParsedRows([]);
          setUploadResult({ success: 0, errors: [{ row: 0, email: '', message: `Missing required columns: ${missing.join(', ')}. Found columns: ${headers.join(', ')}` }] });
          return;
        }

        const rows = data.map((row) => {
          const mapped = {};
          Object.keys(colMapping).forEach((field) => {
            const val = String(row[colMapping[field]] ?? '').trim();
            if (val) mapped[field] = val;
          });
          return mapped;
        }).filter((r) => r.name || r.email);
        setParsedRows(rows);
      } catch {
        setParsedRows([]);
        setUploadResult({ success: 0, errors: [{ row: 0, email: '', message: 'Failed to parse file. Make sure it is a valid .xlsx or .csv file.' }] });
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleUpload = async () => {
    if (parsedRows.length === 0) return;
    setUploading(true);
    setUploadResult(null);
    try {
      const result = await studentsApi.bulkUploadStudents(parsedRows);
      setUploadResult(result);
      if (result.success > 0) {
        loadStudents();
        setFileName('');
        setParsedRows([]);
      }
    } catch (err) {
      setUploadResult({ success: 0, errors: [{ row: 0, email: '', message: err.message }] });
    } finally {
      setUploading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageNumbers = [...new Set([1, totalPages, page - 1, page, page + 1]
    .filter((n) => n >= 1 && n <= totalPages))].sort((a, b) => a - b);

  // If the current page no longer exists (filters shrank the result set),
  // fall back to the last page.
  useEffect(() => {
    if (total > 0 && page > totalPages) setPage(totalPages);
  }, [total, page, totalPages]);

  return (
    <div className="mstudents ds-page">
      <div className="mstudents__header ds-page-header">
        <h1 className="ds-title"><Users size={18} /> Students</h1>
        <button className="mstudents__btn mstudents__btn--primary ds-btn ds-btn--primary" onClick={() => setShowUpload((v) => !v)}>
          <Upload size={14} /> {showUpload ? 'Close upload' : 'Bulk upload Excel'}
        </button>
      </div>

      {error && <div className="mstudents__banner mstudents__banner--error ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>}

      {/* Bulk upload section */}
      {showUpload && (
        <div className="mstudents__upload-section ds-card">
          <h3>Bulk upload students</h3>
          <p className="mstudents__hint">
            Required columns: <code>name</code>, <code>email</code>, <code>password</code>. Optional: <code>institution</code>, <code>department</code>, <code>batch</code>. Extra columns (e.g. Timestamp) are ignored.
          </p>
          <div className="mstudents__file-input-wrapper" onClick={() => fileInputRef.current?.click()}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="mstudents__file-input"
              onChange={handleFile}
            />
            <FileSpreadsheet size={18} />
            <span>{fileName || 'Choose file...'}</span>
          </div>
          {parsedRows.length > 0 && (
            <div className="mstudents__csv-preview">
              <p className="mstudents__csv-count">{parsedRows.length} student{parsedRows.length !== 1 ? 's' : ''} parsed</p>
              <table className="mstudents__csv-table ds-table">
                <thead>
                  <tr>
                    <th>#</th><th>Name</th><th>Email</th><th>Institution</th><th>Department</th><th>Batch</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.slice(0, 10).map((r, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td>{r.name}</td>
                      <td>{r.email}</td>
                      <td>{r.institution}</td>
                      <td>{r.department}</td>
                      <td>{r.batch}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {parsedRows.length > 10 && <p className="mstudents__hint">...and {parsedRows.length - 10} more</p>}
              <button className="mstudents__btn mstudents__btn--primary ds-btn ds-btn--primary" onClick={handleUpload} disabled={uploading}>
                {uploading ? 'Uploading...' : `Upload ${parsedRows.length} student${parsedRows.length !== 1 ? 's' : ''}`}
              </button>
            </div>
          )}
          {uploadResult && (
            <div className="mstudents__upload-result">
              <p className="mstudents__result-line">
                <CheckCircle2 size={14} /> {uploadResult.success} created successfully
              </p>
              {uploadResult.errors.length > 0 && (
                <div className="mstudents__result-errors">
                  <p className="mstudents__result-line"><XCircle size={14} /> {uploadResult.errors.length} error{uploadResult.errors.length !== 1 ? 's' : ''}</p>
                  <table className="mstudents__csv-table ds-table">
                    <thead><tr><th>Row</th><th>Email</th><th>Error</th></tr></thead>
                    <tbody>
                      {uploadResult.errors.map((e, i) => (
                        <tr key={i}><td>{e.row}</td><td>{e.email}</td><td>{e.message}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="mstudents__filters ds-toolbar">
        <CustomSelect
          options={institutions.map((i) => ({ value: i.id, label: i.name }))}
          value={institutionId}
          onChange={(v) => { setInstitutionId(v); setPage(1); }}
          placeholder="All institutions"
        />
        <CustomSelect
          options={departments.map((d) => ({ value: d.id, label: d.name }))}
          value={departmentId}
          onChange={(v) => { setDepartmentId(v); setPage(1); }}
          placeholder="All departments"
          disabled={!institutionId}
        />
        <CustomSelect
          options={batches.map((b) => ({ value: b.id, label: b.name }))}
          value={batchId}
          onChange={(v) => { setBatchId(v); setPage(1); }}
          placeholder="All batches"
          disabled={!institutionId}
        />
        <form onSubmit={handleSearch} className="mstudents__search-form ds-input-group">
          <input className="mstudents__input mstudents__input--sm ds-input" placeholder="Search name or email..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="submit" className="mstudents__icon-btn ds-btn ds-btn--icon"><Search size={14} /></button>
        </form>
        {/* Pagination */}
        <div className="mstudents__pagination">
          <label className="mstudents__page-size-wrap">
            <span>Show</span>
            <CustomSelect
              className="mstudents__page-size"
              options={[
                { value: '25', label: '25' },
                { value: '50', label: '50' },
                { value: '100', label: '100' },
              ]}
              value={String(pageSize)}
              onChange={(v) => { setPageSize(Number(v)); setPage(1); }}
            />
          </label>
          <div className="mstudents__page-nav">
            <button
              type="button"
              className="mstudents__page-btn"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              Prev
            </button>
            {pageNumbers.map((n, i) => (
              <span key={n} className="mstudents__page-item">
                {i > 0 && n - pageNumbers[i - 1] > 1 && <span className="mstudents__page-ellipsis">…</span>}
                <button
                  type="button"
                  className={`mstudents__page-btn${n === page ? ' mstudents__page-btn--active' : ''}`}
                  disabled={loading}
                  onClick={() => setPage(n)}
                  aria-current={n === page ? 'page' : undefined}
                >
                  {n}
                </button>
              </span>
            ))}
            <button
              type="button"
              className="mstudents__page-btn"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Student list */}
      {loading ? (
        <p className="mstudents__loading ds-muted">Loading students...</p>
      ) : students.length === 0 ? (
        <div className="mstudents__empty ds-empty">
          <span className="ds-empty-title">No students found.</span>
        </div>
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
                  <button
                    className="mstudents__delete-btn"
                    onClick={() => handleDeleteStudent(s.id, s.name)}
                    disabled={deleting === s.id}
                    title="Delete student"
                    aria-label={`Delete ${s.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
              {expandedStudents.has(s.id) && (
              <div className="mstudents__student-attempts" id={`student-tests-${s.id}`}>
                {s.attempts.length > 0 && s.attempts.map((a) => {
                  const now = new Date();
                  let status, statusClass;

                  if (a.disqualifiedAt) {
                    status = 'Disqualified';
                    statusClass = 'mstudents__attempt-status--disqualified ds-badge--danger';
                  } else if (a.submittedAt) {
                    status = 'Submitted';
                    statusClass = 'mstudents__attempt-status--submitted ds-badge--success';
                  } else if (a.reopenedAt) {
                    // Reopened but not submitted — check timing
                    const reopenEnd = new Date(a.reopenEndTime);
                    if (now <= reopenEnd) {
                      status = 'In progress';
                      statusClass = 'mstudents__attempt-status--in-progress ds-badge--info';
                    } else {
                      status = 'Not attempted';
                      statusClass = 'mstudents__attempt-status--none ds-badge--neutral';
                    }
                  } else {
                    // No reopen, not submitted
                    const testEnd = new Date(a.testEndTime);
                    if (now <= testEnd) {
                      status = 'In progress';
                      statusClass = 'mstudents__attempt-status--in-progress ds-badge--info';
                    } else {
                      status = 'Not attempted';
                      statusClass = 'mstudents__attempt-status--none ds-badge--neutral';
                    }
                  }

                  const isReopenPending = a.reopenedAt && !a.submittedAt && a.reopenStartTime && now < new Date(a.reopenStartTime);
                  const isReopenActive = a.reopenedAt && !a.submittedAt && a.reopenStartTime && a.reopenEndTime && now >= new Date(a.reopenStartTime) && now <= new Date(a.reopenEndTime);
                  const isDone = !!a.submittedAt || !!a.disqualifiedAt;
                  const canView = isDone || isReopenPending || isReopenActive;
                  const canReopen = a.submittedAt && !a.disqualifiedAt;

                  return (
                    <div key={a.id} className="mstudents__attempt">
                      <span className="mstudents__attempt-test">{a.testTitle}</span>
                      <span className="mstudents__attempt-score">{a.totalScore ?? '\u2014'} pts</span>
                      <span className={`mstudents__attempt-status ds-badge ${statusClass}`}>
                        {status}
                      </span>
                      {a.hasNeedsReview && (
                          <span className="mstudents__attempt-status mstudents__attempt-status--review ds-badge ds-badge--info">
                          Review Manually
                        </span>
                      )}
                      <span className="mstudents__attempt-actions">
                         <button
                           className="mstudents__reopen-btn"
                           onClick={() => navigate(`/admin/students/${s.id}/attempts/${a.id}`)}
                           title="View details"
                           disabled={!canView}
                         >
                           <Eye size={12} />
                         </button>
                        {canReopen && (
                          <button
                            className="mstudents__reopen-btn"
                            onClick={() => handleReopenClick(s.id, a.testId)}
                            disabled={reopening === s.id}
                            title="Reopen attempt"
                          >
                            <RotateCcw size={12} />
                          </button>
                        )}
                      </span>
                    </div>
                  );
                })}
                {(s.pendingTests || []).map((t) => {
                  const now = new Date();
                  const testStart = new Date(t.startTime);
                  const testEnd = new Date(t.endTime);
                  let pStatus, pStatusClass;
                  if (now > testEnd) {
                    pStatus = 'Not attempted';
                    pStatusClass = 'mstudents__attempt-status--none ds-badge--neutral';
                  } else if (now < testStart) {
                    pStatus = t.isGloballyReopened ? 'Reopen scheduled' : 'Scheduled';
                    pStatusClass = t.isGloballyReopened ? 'mstudents__attempt-status--reopen-scheduled ds-badge--info' : 'mstudents__attempt-status--scheduled ds-badge--warning';
                  } else {
                    pStatus = 'Active';
                    pStatusClass = 'mstudents__attempt-status--active ds-badge--success';
                  }
                  return (
                    <div key={t.id} className="mstudents__attempt">
                      <span className="mstudents__attempt-test">{t.title}</span>
                      <span className={`mstudents__attempt-status ds-badge ${pStatusClass}`}>{pStatus}</span>
                    </div>
                  );
                })}
                {s.attempts.length === 0 && (!s.pendingTests || s.pendingTests.length === 0) && (
                  <span className="mstudents__no-attempts">No attempts</span>
                )}
              </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Reopen modal */}
      {reopenModal && (
        <div className="mstudents__overlay ds-backdrop" onClick={handleCancelReopen}>
          <div className="mstudents__modal ds-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mstudents__modal-header ds-modal-header">
              <h3 className="ds-modal-title"><Clock size={16} /> Reopen Attempt</h3>
              <button className="mstudents__modal-close ds-modal-close" onClick={handleCancelReopen}>&times;</button>
            </div>
            <div className="mstudents__modal-body">
              <p className="mstudents__modal-hint">Set the custom time window for this reopened attempt. The student can only access the test during this period.</p>

              <div className="mstudents__card ds-card">
                <div className="mstudents__fieldset">
                  <label className="mstudents__label ds-label">Start time</label>
                  <div className="mstudents__row">
                    <div className="mstudents__input-group ds-input-group">
                      <DatePicker value={reopenStartDate} onChange={(v) => setReopenStartDate(v)} />
                    </div>
                    <div className="mstudents__input-group ds-input-group">
                      <TimePicker value={reopenStartTime} onChange={(v) => setReopenStartTime(v)} />
                    </div>
                  </div>
                </div>

                <div className="mstudents__fieldset">
                  <label className="mstudents__label ds-label">End time</label>
                  <div className="mstudents__row">
                    <div className="mstudents__input-group ds-input-group">
                      <DatePicker value={reopenEndDate} onChange={(v) => setReopenEndDate(v)} />
                    </div>
                    <div className="mstudents__input-group ds-input-group">
                      <TimePicker value={reopenEndTime} onChange={(v) => setReopenEndTime(v)} />
                    </div>
                  </div>
                </div>

                {reopenStartDate && reopenStartTime && reopenEndDate && reopenEndTime && new Date(`${reopenEndDate}T${reopenEndTime}`) <= new Date(`${reopenStartDate}T${reopenStartTime}`) && (
                  <p className="mstudents__error">End time must be after the start time.</p>
                )}
              </div>
            </div>
            <div className="mstudents__modal-footer ds-modal-footer">
              <button className="mstudents__btn ds-btn ds-btn--secondary" onClick={handleCancelReopen}>Cancel</button>
              <button className="mstudents__btn mstudents__btn--primary ds-btn ds-btn--primary" onClick={handleConfirmReopen} disabled={!reopenStartDate || !reopenStartTime || !reopenEndDate || !reopenEndTime}>
                Reopen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
