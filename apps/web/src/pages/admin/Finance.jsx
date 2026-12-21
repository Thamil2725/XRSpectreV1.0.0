import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, CheckCircle2, X, Info } from 'lucide-react';
import * as orgApi from '../../api/org';
import * as financeApi from '../../api/finance';
import CustomSelect from '../../components/ui/CustomSelect';
import MultiSelect from '../../components/ui/MultiSelect';
import './Finance.css';

function money(n) { return '₹' + Number(n || 0).toLocaleString(); }

// "N departments" / "N batches" with an info icon; hovering lists the
// matching names of the smart batch (rendered in a portal so the table's
// scroll container can't clip it). `show` limits it to one of the two.
function SmartBatchInfo({ smartBatch, show = 'all' }) {
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const hideTimer = useRef(null);
  const departments = smartBatch?.departments || [];
  const batches = smartBatch?.batches || [];
  const showDepartments = show !== 'batches';
  const showBatches = show !== 'departments';

  const summary = [
    showDepartments ? `${departments.length} department${departments.length === 1 ? '' : 's'}` : null,
    showBatches ? `${batches.length} batch${batches.length === 1 ? '' : 'es'}` : null,
  ].filter(Boolean).join(' · ');

  const showPopup = () => {
    clearTimeout(hideTimer.current);
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) setPos({ left: rect.left, top: rect.bottom + 6 });
  };
  const hidePopup = () => { hideTimer.current = setTimeout(() => setPos(null), 150); };

  return (
    <>
      <span ref={triggerRef} className="fin__smart" tabIndex={0} onMouseEnter={showPopup} onMouseLeave={hidePopup} onFocus={showPopup} onBlur={hidePopup}>
        <Info size={12} />
        {summary}
      </span>
      {pos && createPortal(
        <div
          className="fin__smart-popup"
          style={{ position: 'fixed', left: pos.left, top: pos.top }}
          onMouseEnter={() => clearTimeout(hideTimer.current)}
          onMouseLeave={() => setPos(null)}
        >
          {showDepartments && (
            <div className="fin__smart-block">
              <strong>Departments</strong>
              {departments.length > 0 ? departments.map((d) => <span key={d.id}>{d.name}</span>) : <span className="ds-muted">None</span>}
            </div>
          )}
          {showBatches && (
            <div className="fin__smart-block">
              <strong>Batches</strong>
              {batches.length > 0 ? batches.map((b) => <span key={b.id}>{b.name}</span>) : <span className="ds-muted">None</span>}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

// A record's scope: its linked smart batch if set, else its own
// department/batch links (legacy single picks appear as one-element lists
// via the API's department/batch fields).
function recordScope(r) {
  const departments = r.smartBatch?.departments?.length
    ? r.smartBatch.departments
    : [...(r.departments || []).map((x) => x.department).filter(Boolean),
      ...(r.department && !(r.departments || []).some((x) => x.department?.id === r.department.id) ? [r.department] : [])];
  const batches = r.smartBatch?.batches?.length
    ? r.smartBatch.batches
    : [...(r.batches || []).map((x) => x.batch).filter(Boolean),
      ...(r.batch && !(r.batches || []).some((x) => x.batch?.id === r.batch.id) ? [r.batch] : [])];
  return { departments, batches };
}

function Detail({ label, children, wide }) {
  return (
    <div className={`fin__detail${wide ? ' fin__detail--wide' : ''}`}>
      <span className="ds-label">{label}</span>
      <span className="fin__detail-value">{children || '—'}</span>
    </div>
  );
}

const PAYMENT_BADGE = {
  PAID: 'ds-badge--success',
  PENDING: 'ds-badge--warning',
};

const TRAINING_BADGE = {
  SCHEDULED: 'ds-badge--warning',
  IN_PROGRESS: 'ds-badge--info',
  COMPLETED: 'ds-badge--success',
  CANCELLED: 'ds-badge--danger',
};

const EMPTY_FORM = {
  institutionId: '', departmentIds: [], batchIds: [], smartBatchId: '', trainingType: '', amount: '', notes: '',
  trainingStatus: 'SCHEDULED', placementCoordinatorName: '', placementCoordinatorContact: '',
  placementCoordinatorEmail: '',
};

export default function Finance() {
  const [records, setRecords] = useState([]);
  const [institutions, setInstitutions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [viewRecord, setViewRecord] = useState(null);
  const [allRecords, setAllRecords] = useState([]);
  const [suggested, setSuggested] = useState(false);
  const [smartBatches, setSmartBatches] = useState([]);
  const [selectedSmartBatchId, setSelectedSmartBatchId] = useState('');
  const applyingSmartRef = useRef(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const recs = await financeApi.listRecords(filterStatus ? { status: filterStatus } : {});
      setRecords(recs);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [filterStatus]);

  // All records (unfiltered) are used to suggest coordinator details when an
  // institution already has a record on file.
  useEffect(() => {
    financeApi.listRecords({}).then(setAllRecords).catch(() => {});
  }, []);

  useEffect(() => {
    orgApi.getInstitutions().then(setInstitutions).catch(() => {});
    orgApi.getSmartBatches().then(setSmartBatches).catch(() => {});
  }, []);

  // Same shortcut semantics as the mentor-contract form: picking a smart
  // batch fills the institution and selects ALL of its departments/batches
  // in the multi-selects, where they stay editable like any manual pick.
  const applySmartBatch = (id) => {
    setSelectedSmartBatchId(id);
    const sb = smartBatches.find((b) => b.id === id);
    if (!sb) {
      setForm((f) => ({ ...f, smartBatchId: '' }));
      return;
    }
    setForm((f) => ({
      ...f,
      institutionId: sb.institutionId,
      departmentIds: (sb.departments || []).map((d) => d.id),
      batchIds: (sb.batches || []).map((b) => b.id),
      smartBatchId: sb.id,
    }));
    applyInstitutionSuggestion(sb.institutionId);
  };

  const applyInstitutionSuggestion = (institutionId) => {
    const match = allRecords.find((r) => r.institutionId === institutionId && (
      r.placementCoordinatorName || r.placementCoordinatorContact || r.placementCoordinatorEmail
    ));
    setSuggested(Boolean(match));
    setForm((f) => (match ? {
      ...f,
      placementCoordinatorName: match.placementCoordinatorName || f.placementCoordinatorName,
      placementCoordinatorContact: match.placementCoordinatorContact || f.placementCoordinatorContact,
      placementCoordinatorEmail: match.placementCoordinatorEmail || f.placementCoordinatorEmail,
    } : f));
  };

  useEffect(() => {
    if (form.institutionId) {
      orgApi.getDepartments(form.institutionId).then(setDepartments).catch(() => {});
    } else if (!applyingSmartRef.current) {
      setDepartments([]); setBatches([]); setForm((f) => ({ ...f, departmentIds: [], batchIds: [] }));
    }
  }, [form.institutionId]);

  useEffect(() => {
    if (form.departmentIds.length && form.institutionId) {
      Promise.all(form.departmentIds.map((id) => orgApi.getBatches(form.institutionId, id)))
        .then((results) => setBatches(results.flat().filter((b, i, arr) => arr.findIndex((x) => x.id === b.id) === i)))
        .catch(() => {});
    } else {
      setBatches([]);
    }
  }, [form.departmentIds, form.institutionId]);

  const closeForm = () => {
    setShowForm(false);
    setForm(EMPTY_FORM);
    setSelectedSmartBatchId('');
    setSuggested(false);
    setError('');
  };

  useEffect(() => {
    if (!showForm && !viewRecord) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (viewRecord) setViewRecord(null);
      else closeForm();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showForm, viewRecord]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      // Link the smart batch only when the current selection is exactly its
      // scope; any tweak saves as a plain multi-department/batch record.
      const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
      const matchedSmart = smartBatches.find((sb) => sb.institutionId === form.institutionId
        && sameIds(form.departmentIds, (sb.departments || []).map((d) => d.id))
        && sameIds(form.batchIds, (sb.batches || []).map((b) => b.id)));
      await financeApi.createRecord({
        institutionId: form.institutionId,
        departmentIds: form.departmentIds,
        batchIds: form.batchIds,
        smartBatchId: matchedSmart?.id || null,
        trainingType: form.trainingType,
        amount: Number(form.amount),
        notes: form.notes || null,
        trainingStatus: form.trainingStatus,
        placementCoordinatorName: form.placementCoordinatorName || null,
        placementCoordinatorContact: form.placementCoordinatorContact || null,
        placementCoordinatorEmail: form.placementCoordinatorEmail || null,
      });
      setForm(EMPTY_FORM);
      setSelectedSmartBatchId('');
      setSuggested(false);
      setShowForm(false);
      load();
      financeApi.listRecords({}).then(setAllRecords).catch(() => {});
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (id) => {
    try { await financeApi.markPaid(id); load(); } catch (err) { setError(err.message); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this finance record?')) return;
    try { await financeApi.deleteRecord(id); load(); } catch (err) { setError(err.message); }
  };

  return (
    <div className="fin ds-page">
      <div className="fin__header ds-page-header">
        <div>
          <h1 className="ds-title">Finance</h1>
          <p className="ds-subtitle">Track training revenue, placement coordination and payment status across institutions, departments and batches.</p>
        </div>
        <button
          className="fin__btn fin__btn--primary ds-btn ds-btn--primary"
          onClick={() => { setForm(EMPTY_FORM); setSelectedSmartBatchId(''); setSuggested(false); setError(''); setShowForm(true); }}
        >
          <Plus size={14} /> New record
        </button>
      </div>

      {error && <div className="fin__error ds-alert ds-alert--danger">{error}</div>}

      {/* Summary */}
      {(() => {
        const totalAmount = records.reduce((s, r) => s + r.amount, 0);
        const paidAmount = records.filter((r) => r.status === 'PAID').reduce((s, r) => s + r.amount, 0);
        const pendingAmount = totalAmount - paidAmount;
        const paidCount = records.filter((r) => r.status === 'PAID').length;
        const pendingCount = records.filter((r) => r.status === 'PENDING').length;
        return (
          <div className="fin__summary ds-grid ds-grid--4">
            <div className="fin__card ds-stat">
              <span className="fin__card-label ds-stat-label">Total amount</span>
              <span className="fin__card-value ds-stat-value">{money(totalAmount)}</span>
            </div>
            <div className="fin__card fin__card--paid ds-stat">
              <span className="fin__card-label ds-stat-label">Paid</span>
              <span className="fin__card-value ds-stat-value">{money(paidAmount)}</span>
              <span className="fin__card-sub">{paidCount} records</span>
            </div>
            <div className="fin__card fin__card--pending ds-stat">
              <span className="fin__card-label ds-stat-label">Pending</span>
              <span className="fin__card-value ds-stat-value">{money(pendingAmount)}</span>
              <span className="fin__card-sub">{pendingCount} records</span>
            </div>
            <div className="fin__card ds-stat">
              <span className="fin__card-label ds-stat-label">Total records</span>
              <span className="fin__card-value ds-stat-value">{records.length}</span>
            </div>
          </div>
        );
      })()}

      {showForm && (
        <div className="ds-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeForm(); }}>
          <form className="ds-modal ds-modal--wide fin__modal" onSubmit={handleCreate}>
            <div className="ds-modal-header">
              <h2 className="ds-modal-title">Add finance record</h2>
              <button type="button" className="ds-modal-close" onClick={closeForm} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="ds-modal-body">
              {error && <div className="fin__error ds-alert ds-alert--danger">{error}</div>}
              <div className="fin__form-grid">
                {smartBatches.length > 0 && (
                  <label className="ds-field fin__field--wide">
                    <span className="ds-label">Smart batch (optional shortcut)</span>
                    <CustomSelect
                      options={[{ value: '', label: 'Select batches' }, ...smartBatches.map((sb) => ({ value: sb.id, label: `${sb.name} — ${sb.institution?.name || ''}` }))]}
                      value={selectedSmartBatchId}
                      onChange={applySmartBatch}
                    />
                  </label>
                )}
                <label className="ds-field">
                  <span className="ds-label">Institution</span>
                  <CustomSelect
                    options={[{ value: '', label: 'Select institution' }, ...institutions.map((i) => ({ value: i.id, label: i.name }))]}
                    value={form.institutionId}
                    onChange={(v) => {
                      setSelectedSmartBatchId('');
                      setForm({ ...form, institutionId: v, departmentIds: [], batchIds: [], smartBatchId: '' });
                      applyInstitutionSuggestion(v);
                    }}
                  />
                </label>
                <MultiSelect
                  label="Department"
                  options={departments}
                  selected={form.departmentIds}
                  onChange={(ids) => { setSelectedSmartBatchId(''); setForm({ ...form, departmentIds: ids, batchIds: [], smartBatchId: '' }); }}
                  placeholder={!form.institutionId ? 'Select an institution first' : 'Select departments'}
                />
                <MultiSelect
                  label="Batch"
                  options={batches.map((b) => ({ ...b, subtitle: departments.find((d) => d.id === b.departmentId)?.name }))}
                  selected={form.batchIds}
                  onChange={(ids) => { setSelectedSmartBatchId(''); setForm({ ...form, batchIds: ids, smartBatchId: '' }); }}
                  placeholder={form.departmentIds.length === 0 ? 'Select a department first' : 'Select batches'}
                />
                <label className="ds-field">
                  <span className="ds-label">Training type</span>
                  <input className="fin__input ds-input" placeholder="e.g. Full Stack Development" required value={form.trainingType} onChange={(e) => setForm({ ...form, trainingType: e.target.value })} />
                </label>
                <label className="ds-field">
                  <span className="ds-label">Amount</span>
                  <input className="fin__input ds-input" type="number" placeholder="0" required min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                </label>
                <label className="ds-field">
                  <span className="ds-label">Training status</span>
                  <CustomSelect
                    options={[
                      { value: 'SCHEDULED', label: 'Scheduled' },
                      { value: 'IN_PROGRESS', label: 'In progress' },
                      { value: 'COMPLETED', label: 'Completed' },
                      { value: 'CANCELLED', label: 'Cancelled' },
                    ]}
                    value={form.trainingStatus}
                    onChange={(v) => setForm({ ...form, trainingStatus: v })}
                  />
                </label>
                <label className="ds-field fin__field--wide">
                  <span className="ds-label">Notes (optional)</span>
                  <textarea className="fin__input ds-textarea" rows="2" placeholder="Additional details" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                </label>
                <label className="ds-field">
                  <span className="ds-label">Placement coordinator name</span>
                  <input className="fin__input ds-input" placeholder="Name" value={form.placementCoordinatorName} onChange={(e) => setForm({ ...form, placementCoordinatorName: e.target.value })} />
                </label>
                <label className="ds-field">
                  <span className="ds-label">Coordinator contact</span>
                  <input className="fin__input ds-input" placeholder="Phone" value={form.placementCoordinatorContact} onChange={(e) => setForm({ ...form, placementCoordinatorContact: e.target.value })} />
                </label>
                <label className="ds-field">
                  <span className="ds-label">Coordinator email</span>
                  <input className="fin__input ds-input" type="email" placeholder="name@example.com" value={form.placementCoordinatorEmail} onChange={(e) => setForm({ ...form, placementCoordinatorEmail: e.target.value })} />
                </label>
                {suggested && (
                  <p className="ds-hint fin__suggestion fin__field--wide">
                    Suggested from an existing record for this institution — edit if anything has changed.
                  </p>
                )}
              </div>
            </div>
            <div className="ds-modal-footer">
              <button type="button" className="ds-btn ds-btn--secondary" onClick={closeForm}>Cancel</button>
              <button type="submit" className="ds-btn ds-btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Save record'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Filters */}
      <div className="fin__filters ds-toolbar">
        <CustomSelect
          className="fin__filter-select"
          options={[
            { value: '', label: 'All statuses' },
            { value: 'PENDING', label: 'Pending' },
            { value: 'PAID', label: 'Paid' },
          ]}
          value={filterStatus}
          onChange={setFilterStatus}
        />
      </div>

      {/* Records table */}
      {loading ? (
        <p className="fin__loading ds-muted">Loading…</p>
      ) : records.length === 0 ? (
        <div className="fin__empty ds-empty">
          <span className="ds-empty-title">No records yet.</span>
        </div>
      ) : (
        <div className="fin__table ds-table-wrap">
          <div className="fin__row fin__row--head">
            <span>Institution</span><span>Department</span><span>Batch</span><span>Training</span><span>Amount</span><span>Payment</span><span>Training status</span><span />
          </div>
          {records.map((r) => (
            <div
              key={r.id}
              className="fin__row fin__row--data"
              role="button"
              tabIndex={0}
              aria-label={`View details for ${r.institution?.name || 'record'}`}
              onClick={() => setViewRecord(r)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setViewRecord(r); }
              }}
            >
              <span>{r.institution?.name}</span>
              <span>{recordScope(r).departments.length ? <SmartBatchInfo smartBatch={recordScope(r)} show="departments" /> : '—'}</span>
              <span>{recordScope(r).batches.length ? <SmartBatchInfo smartBatch={recordScope(r)} show="batches" /> : '—'}</span>
              <span>{r.trainingType}</span>
              <span className="fin__num">{money(r.amount)}</span>
              <span className={`fin__status ds-badge ${PAYMENT_BADGE[r.status] || 'ds-badge--neutral'}`}>{r.status}</span>
              <span className={`fin__training-status ds-badge ${TRAINING_BADGE[r.trainingStatus] || 'ds-badge--neutral'}`}>{(r.trainingStatus || '').replace('_', ' ')}</span>
              <span className="fin__actions">
                {r.status === 'PENDING' && (
                  <button className="fin__action-btn fin__action-btn--paid ds-btn ds-btn--sm" onClick={(e) => { e.stopPropagation(); handleMarkPaid(r.id); }} title="Mark as paid">
                    <CheckCircle2 size={14} /> Paid
                  </button>
                )}
                <button className="fin__action-btn fin__action-btn--delete ds-btn ds-btn--sm ds-btn--danger" onClick={(e) => { e.stopPropagation(); handleDelete(r.id); }} title="Delete">
                  <Trash2 size={14} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {viewRecord && (
        <div className="ds-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setViewRecord(null); }}>
          <div className="ds-modal fin__details-modal" role="dialog" aria-modal="true" aria-labelledby="fin-details-title">
            <div className="ds-modal-header">
              <div>
                <h2 className="ds-modal-title" id="fin-details-title">Finance record</h2>
                <p className="ds-subtitle">{viewRecord.institution?.name}</p>
              </div>
              <button type="button" className="ds-modal-close" onClick={() => setViewRecord(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="ds-modal-body">
              <div className="fin__detail-grid">
                <Detail label="Institution">{viewRecord.institution?.name}</Detail>
                <Detail label="Department">{recordScope(viewRecord).departments.length ? <SmartBatchInfo smartBatch={recordScope(viewRecord)} show="departments" /> : null}</Detail>
                <Detail label="Batch">{recordScope(viewRecord).batches.length ? <SmartBatchInfo smartBatch={recordScope(viewRecord)} show="batches" /> : null}</Detail>
                <Detail label="Training type">{viewRecord.trainingType}</Detail>
                <Detail label="Amount"><span className="fin__num">{money(viewRecord.amount)}</span></Detail>
                <Detail label="Training status">
                  <span className={`ds-badge ${TRAINING_BADGE[viewRecord.trainingStatus] || 'ds-badge--neutral'}`}>
                    {(viewRecord.trainingStatus || '').replace('_', ' ')}
                  </span>
                </Detail>
                <Detail label="Payment status">
                  <span className={`ds-badge ${PAYMENT_BADGE[viewRecord.status] || 'ds-badge--neutral'}`}>{viewRecord.status}</span>
                </Detail>
                <Detail label="Paid on">
                  {viewRecord.paidAt ? new Date(viewRecord.paidAt).toLocaleString() : 'Not yet paid'}
                </Detail>
                <Detail label="Coordinator name">{viewRecord.placementCoordinatorName}</Detail>
                <Detail label="Coordinator contact">{viewRecord.placementCoordinatorContact}</Detail>
                <Detail label="Coordinator email">{viewRecord.placementCoordinatorEmail}</Detail>
                <Detail label="Created">{viewRecord.createdAt ? new Date(viewRecord.createdAt).toLocaleString() : null}</Detail>
                <Detail label="Notes" wide>{viewRecord.notes}</Detail>
              </div>
            </div>
            <div className="ds-modal-footer">
              <button type="button" className="ds-btn ds-btn--secondary" onClick={() => setViewRecord(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

