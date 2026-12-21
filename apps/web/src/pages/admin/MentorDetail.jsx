import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, AlertCircle, Plus, X, PowerOff, Pencil, Eye, Info } from 'lucide-react';
import * as mentorsApi from '../../api/mentorManagement';
import * as orgApi from '../../api/org';
import CustomSelect from '../../components/ui/CustomSelect';
import MultiSelect from '../../components/ui/MultiSelect';
import DatePicker from '../../components/ui/DatePicker';
import { formatDate as fmtDate } from '../../utils/dateFormat';
import './MentorDetail.css';

const EMPTY_CONTRACT = {
  institutionId: '', departmentIds: [], batchIds: [], start: '', end: '',
};

// Audience cell, mirroring the Smart Batches table (ManageOrg's
// AudienceHover): department names inline after an info icon; hovering
// (or focusing) the icon lists each department's batches in a portal
// popup, so the contracts table's clipping can't cut it off.
function AudienceInfo({ departments, batches }) {
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const hideTimer = useRef(null);

  if (!departments || departments.length === 0) return <span className="ds-muted">—</span>;

  const showPopup = () => {
    clearTimeout(hideTimer.current);
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) setPos({ left: rect.left, top: rect.top + rect.height + 6 });
  };
  const hidePopup = () => { hideTimer.current = setTimeout(() => setPos(null), 150); };

  return (
    <>
      <span
        ref={triggerRef}
        className="mdet__audience-info"
        tabIndex={0}
        aria-label="Department and batch details"
        onMouseEnter={showPopup}
        onMouseLeave={hidePopup}
        onFocus={showPopup}
        onBlur={hidePopup}
      >
        <Info size={12} />
      </span>
      {departments.map((d) => d.name).join(', ')}
      {pos && createPortal(
        <div
          className="mdet__audience-popup"
          style={{ position: 'fixed', left: pos.left, top: pos.top }}
          onMouseEnter={() => clearTimeout(hideTimer.current)}
          onMouseLeave={() => setPos(null)}
        >
          {departments.map((d) => {
            const deptBatches = (batches || []).filter((b) => b.departmentId === d.id);
            return (
              <div key={d.id} className="mdet__audience-popup-line">
                <strong>{d.name}</strong>: {deptBatches.length ? deptBatches.map((b) => b.name).join(', ') : '—'}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}

export default function MentorDetail() {
  const { mentorId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [contractModal, setContractModal] = useState(null);
  const [contractForm, setContractForm] = useState(EMPTY_CONTRACT);
  const [contractError, setContractError] = useState('');
  const [savingContract, setSavingContract] = useState(false);

  const [institutions, setInstitutions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [smartBatches, setSmartBatches] = useState([]);
  const [selectedSmartBatchId, setSelectedSmartBatchId] = useState('');
  const applyingSmartRef = useRef(false);

  const load = () => {
    setLoading(true);
    mentorsApi.getMentor(mentorId)
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [mentorId]);

  useEffect(() => {
    orgApi.getInstitutions().then(setInstitutions).catch(() => {});
    orgApi.getSmartBatches().then(setSmartBatches).catch(() => {});
  }, []);

  const applySmartBatch = (id) => {
    setSelectedSmartBatchId(id);
    const sb = smartBatches.find((b) => b.id === id);
    if (!sb) return;
    applyingSmartRef.current = true;
    setContractForm((f) => ({
      ...f,
      institutionId: sb.institutionId,
      departmentIds: (sb.departments || []).map((d) => d.id),
      batchIds: (sb.batches || []).map((b) => b.id),
    }));
    queueMicrotask(() => { applyingSmartRef.current = false; });
  };

  useEffect(() => {
    if (contractForm.institutionId) {
      orgApi.getDepartments(contractForm.institutionId).then(setDepartments).catch(() => {});
    } else {
      setDepartments([]);
    }
  }, [contractForm.institutionId]);

  useEffect(() => {
    if (contractForm.departmentIds.length && contractForm.institutionId) {
      Promise.all(contractForm.departmentIds.map((id) => orgApi.getBatches(contractForm.institutionId, id)))
        .then((results) => setBatches(results.flat().filter((b, i, arr) => arr.findIndex((x) => x.id === b.id) === i)))
        .catch(() => {});
    } else {
      setBatches([]);
    }
  }, [contractForm.departmentIds, contractForm.institutionId]);

  const contractValues = (contract) => {
    const start = contract?.startDate || data?.contractStart;
    const end = contract?.endDate || data?.contractEnd;
    return {
      institutionId: contract?.institutionId || data?.institutionId || '',
      departmentIds: (contract?.departments || data?.departments || []).map((d) => d.id),
      batchIds: (contract?.batches || data?.batches || []).map((b) => b.id),
      start: start ? start.slice(0, 10) : new Date().toISOString().slice(0, 10),
      end: end ? end.slice(0, 10) : '',
    };
  };

  const openContractForm = () => {
    setContractForm(contractValues(null));
    setSelectedSmartBatchId('');
    setError('');
    setContractError('');
    setContractModal({ mode: 'new', contract: null });
  };

  const openContractDetails = (contract) => {
    setContractForm(contractValues(contract));
    setError('');
    setContractError('');
    setContractModal({ mode: contract.ongoing ? 'edit' : 'view', contract });
  };

  const closeContractModal = () => { setContractModal(null); setSelectedSmartBatchId(''); setContractError(''); };

  const handleEndContract = async (contract) => {
    if (!window.confirm(`End the ${contract.institution} contract now? The mentor will lose access immediately.`)) return;
    setSavingContract(true);
    setError('');
    try {
      await mentorsApi.endMentorContract(mentorId, contract.id);
      setContractModal(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingContract(false);
    }
  };

  const handleSaveContract = async (e) => {
    e.preventDefault();
    if (contractForm.start && contractForm.end && contractForm.end <= contractForm.start) {
      setContractError('End date must be after the start date.');
      return;
    }
    setContractError('');
    const payload = {
      institutionId: contractForm.institutionId,
      departmentIds: contractForm.departmentIds,
      batchIds: contractForm.batchIds,
      contractStart: contractForm.start || null,
      contractEnd: contractForm.end || null,
    };
    setSavingContract(true);
    setError('');
    try {
      if (contractModal.mode === 'new') {
        await mentorsApi.updateMentorContract(mentorId, payload);
      } else {
        await mentorsApi.updateMentorContractById(mentorId, contractModal.contract.id, payload);
      }
      setContractModal(null);
      load();
    } catch (err) {
      setError(err.message);
      setContractError(err.message);
    } finally {
      setSavingContract(false);
    }
  };

  if (loading) return <p className="mdet__loading ds-muted">Loading…</p>;
  if (error && !data) return <div className="mdet__banner mdet__banner--error ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>;
  if (!data) return null;

  const activeCount = (data.contracts || []).filter((c) => !c.endDate || new Date(c.endDate) >= new Date()).length;
  const contractDatesInvalid = !!(contractForm.start && contractForm.end && contractForm.end <= contractForm.start);

  return (
    <div className="mdet ds-page">
      <Link to="/admin/mentors" className="mdet__back ds-backlink"><ArrowLeft size={14} /> Back to mentors</Link>

      <div className="mdet__header ds-card">
        <div className="mdet__avatar">{data.name?.charAt(0)?.toUpperCase() || '?'}</div>
        <div className="mdet__header-info">
          <h1 className="mdet__title ds-title">{data.name}</h1>
          <p className="mdet__meta">{data.email}</p>
        </div>
        <span className={`mdet__status ds-badge ${activeCount > 0 ? 'ds-badge--success' : 'ds-badge--neutral'}`}>
          {activeCount} active {activeCount === 1 ? 'contract' : 'contracts'}
        </span>
      </div>

      {error && <div className="mdet__banner mdet__banner--error ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>}

      <div className="mdet__card mdet__card--full ds-card">
        <div className="mdet__card-head">
          <h3 className="mdet__card-title ds-card-title">Contracts</h3>
          <button className="mdet__btn mdet__btn--primary ds-btn ds-btn--primary" onClick={openContractForm}>
            <Plus size={14} /> New contract
          </button>
        </div>
        {(!data.contracts || data.contracts.length === 0) ? (
          <p className="mdet__empty ds-empty">No contract history. Add a contract to give this mentor access to students.</p>
        ) : (
          <div className="mdet__contracts">
            <div className="mdet__contract-row mdet__contract-row--head">
              <span>Institute</span>
              <span>Audience</span>
              <span>Period</span>
              <span>Status</span>
              <span>Tests created</span>
              <span>Actions</span>
            </div>
            {data.contracts.map((c) => (
              <div
                key={c.id}
                className="mdet__contract-row"
              >
                <span>{c.institution || '—'}</span>
                <span className="mdet__contract-audience">
                  <AudienceInfo departments={c.departments || []} batches={c.batches || []} />
                </span>
                <span>
                  {c.startDate ? fmtDate(c.startDate) : '—'} – {c.endDate ? fmtDate(c.endDate) : '∞'}
                </span>
                <span>
                  <span className={`ds-badge ${c.ongoing ? 'ds-badge--success' : 'ds-badge--neutral'}`}>
                    {c.ongoing ? 'Ongoing' : 'Finished'}
                  </span>
                </span>
                <span>{c.testsCreated}</span>
                <span className="mdet__contract-actions">
                  <button
                    type="button"
                    className="mdet__contract-edit ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"
                    onClick={() => openContractDetails(c)}
                    aria-label={`${c.ongoing ? 'Edit' : 'View'} ${c.institution} contract`}
                    title={c.ongoing ? 'Edit contract' : 'View contract'}
                  >
                    {c.ongoing ? <Pencil size={14} /> : <Eye size={14} />}
                  </button>
                  {c.ongoing ? (
                    <button
                      type="button"
                      className="ds-btn ds-btn--danger ds-btn--sm ds-btn--icon"
                      onClick={() => handleEndContract(c)}
                      disabled={savingContract}
                      aria-label={`End ${c.institution} contract`}
                      title="End contract (immediately remove mentor access)"
                    >
                      <PowerOff size={14} />
                    </button>
                  ) : (
                    <span className="ds-muted" title="Only ongoing contracts can be ended">—</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {contractModal && (() => {
        const readOnly = contractModal.mode === 'view';
        const title = contractModal.mode === 'new' ? 'New contract'
          : contractModal.mode === 'edit' ? 'Edit contract' : 'Contract details';
        const Wrapper = readOnly ? 'div' : 'form';
        return (
          <div className="mdet__modal-overlay ds-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeContractModal(); }}>
            <Wrapper className="mdet__modal ds-modal ds-modal--wide" {...(readOnly ? {} : { onSubmit: handleSaveContract })}>
              <div className="ds-modal-header">
                <h3 className="mdet__modal-title ds-modal-title">{title} — {data.name}</h3>
                <button type="button" className="ds-modal-close" aria-label="Close" onClick={closeContractModal}>
                  <X size={18} />
                </button>
              </div>
              <div className="ds-modal-body">
                {readOnly ? (
                  <div className="mdet__detail-grid">
                    <div className="mdet__detail"><span className="ds-label">Institute</span><span>{contractForm.institutionId ? institutions.find((i) => i.id === contractForm.institutionId)?.name : '—'}</span></div>
                    <div className="mdet__detail"><span className="ds-label">Tests created</span><span>{contractModal.contract.testsCreated}</span></div>
                    <div className="mdet__detail"><span className="ds-label">Departments</span><span>{contractForm.departmentIds.map((id) => departments.find((d) => d.id === id)?.name).filter(Boolean).join(', ') || '—'}</span></div>
                    <div className="mdet__detail"><span className="ds-label">Batches</span><span>{contractForm.batchIds.map((id) => batches.find((b) => b.id === id)?.name).filter(Boolean).join(', ') || '—'}</span></div>
                    <div className="mdet__detail"><span className="ds-label">Start date</span><span>{contractForm.start || '—'}</span></div>
                    <div className="mdet__detail"><span className="ds-label">End date</span><span>{contractForm.end || '—'}</span></div>
                  </div>
                ) : (
                  <>
                    {smartBatches.length > 0 && (
                      <label className="ds-field">
                        <span className="ds-label">Smart batch (optional shortcut)</span>
                        <CustomSelect
                          options={smartBatches.map((sb) => ({ value: sb.id, label: `${sb.name} — ${sb.institution?.name || ''}` }))}
                          value={selectedSmartBatchId}
                          onChange={applySmartBatch}
                          placeholder="Select batches"
                        />
                      </label>
                    )}
                    <label className="ds-field">
                      <span className="ds-label">Institute</span>
                      <CustomSelect
                        options={institutions.map((i) => ({ value: i.id, label: i.name }))}
                        value={contractForm.institutionId}
                        onChange={(v) => { setSelectedSmartBatchId(''); setContractForm({ ...contractForm, institutionId: v, departmentIds: [], batchIds: [] }); }}
                        placeholder="Select institution"
                      />
                    </label>
                    <MultiSelect
                      label="Departments"
                      options={departments.map((d) => ({ ...d, subtitle: institutions.find((i) => i.id === d.institutionId)?.name }))}
                      selected={contractForm.departmentIds}
                      onChange={(ids) => { setSelectedSmartBatchId(''); setContractForm({ ...contractForm, departmentIds: ids, batchIds: [] }); }}
                      placeholder={!contractForm.institutionId ? 'Select an institution first' : 'Select departments'}
                    />
                    <MultiSelect
                      label="Batches"
                      options={batches.map((b) => ({ ...b, subtitle: departments.find((d) => d.id === b.departmentId)?.name }))}
                      selected={contractForm.batchIds}
                      onChange={(ids) => { setSelectedSmartBatchId(''); setContractForm({ ...contractForm, batchIds: ids }); }}
                      placeholder={contractForm.departmentIds.length === 0 ? 'Select a department first' : 'Select batches'}
                    />
                    <div className="mdet__date-row">
                      <label className="ds-field">
                        <span className="ds-label">Start date</span>
                        <DatePicker value={contractForm.start} onChange={(v) => setContractForm({ ...contractForm, start: v })} />
                      </label>
                      <label className="ds-field">
                        <span className="ds-label">End date</span>
                        <DatePicker value={contractForm.end} onChange={(v) => setContractForm({ ...contractForm, end: v })} />
                      </label>
                    </div>
                    {(contractDatesInvalid || contractError) && (
                      <p className="mdet__contract-error" role="alert">
                        <AlertCircle size={13} />
                        {contractDatesInvalid ? 'End date must be after the start date.' : contractError}
                      </p>
                    )}
                  </>
                )}
              </div>
              <div className="mdet__modal-actions ds-modal-footer">
                {readOnly ? (
                  <button type="button" className="mdet__btn ds-btn ds-btn--secondary" onClick={closeContractModal}>Close</button>
                ) : (
                  <>
                    <button type="button" className="mdet__btn ds-btn ds-btn--secondary" onClick={closeContractModal}>Cancel</button>
                    <button type="submit" className="mdet__btn mdet__btn--primary ds-btn ds-btn--primary" disabled={savingContract || !contractForm.institutionId || contractDatesInvalid}>
                      {savingContract ? 'Saving…' : 'Save contract'}
                    </button>
                  </>
                )}
              </div>
            </Wrapper>
          </div>
        );
      })()}
    </div>
  );
}
