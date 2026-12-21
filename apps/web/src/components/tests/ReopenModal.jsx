import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { useTestsApi } from '../../api/tests';
import { useOrgData } from '../../hooks/useOrgData';
import MultiSelect from '../ui/MultiSelect';
import DatePicker from '../ui/DatePicker';
import TimePicker from '../ui/TimePicker';
import './ReopenModal.css';

export default function ReopenModal({ testId, testTitle, onClose }) {
  const testsApi = useTestsApi();
  const { departments, batches, loading: orgLoading } = useOrgData();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [institutionIds, setInstitutionIds] = useState([]);
  const [institutionNames, setInstitutionNames] = useState('');

  const [departmentIds, setDepartmentIds] = useState([]);
  const [batchIds, setBatchIds] = useState([]);
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');

  useEffect(() => {
    testsApi.getTestDetails(testId)
      .then((data) => {
        const instIds = data.institutions.map((i) => i.id);
        setInstitutionIds(instIds);
        setInstitutionNames(data.institutions.map((i) => i.name).join(', ') || 'Unknown');
        setDepartmentIds(data.departments.map((d) => d.id));
        setBatchIds(data.batches.map((b) => b.id));
        setStartDate('');
        setStartTime('');
        setEndDate('');
        setEndTime('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [testId, testsApi]);

  const filteredDepartments = institutionIds.length > 0
    ? departments.filter((d) => institutionIds.includes(d.institutionId))
    : [];

  const filteredBatches = batches
    .filter((b) => departmentIds.includes(b.departmentId))
    .map((b) => {
      const dept = departments.find((d) => d.id === b.departmentId);
      return { ...b, subtitle: dept ? dept.name : '' };
    });

  // Keep only the batches that still belong to a selected department.
  const selectDepartments = (ids) => {
    setDepartmentIds(ids);
    setBatchIds((current) => current.filter((id) => batches.some((b) => b.id === id && ids.includes(b.departmentId))));
  };

  const canSubmit = departmentIds.length > 0 && batchIds.length > 0 && startDate && startTime && endDate && endTime;

  const handleSubmit = async () => {
    setError('');
    setSubmitting(true);
    try {
      await testsApi.reopenTest(testId, {
        startTime: new Date(`${startDate}T${startTime}`).toISOString(),
        endTime: new Date(`${endDate}T${endTime}`).toISOString(),
        departmentIds,
        batchIds,
      });
      onClose(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rmodal__overlay ds-backdrop" onClick={() => onClose()}>
      <div className="rmodal ds-modal" onClick={(e) => e.stopPropagation()}>
        <div className="rmodal__header ds-modal-header">
          <h2 className="rmodal__title ds-modal-title">Reopen test</h2>
          <button className="rmodal__close ds-modal-close" onClick={() => onClose()} aria-label="Close"><X size={18} /></button>
        </div>

        <p className="rmodal__subtitle ds-subtitle">{testTitle}</p>

        {loading && <p className="rmodal__loading ds-hint">Loading test details...</p>}

        {!loading && error && <p className="rmodal__error ds-alert ds-alert--danger">{error}</p>}

        {!loading && (
          <div className="rmodal__body ds-modal-body">
            <div className="rmodal__field ds-field">
              <label className="rmodal__label ds-label">Institution</label>
              <input className="rmodal__input rmodal__input--readonly ds-input" value={institutionNames} readOnly disabled />
            </div>

            <div className="rmodal__row">
              <MultiSelect
                label="Department"
                options={filteredDepartments}
                selected={departmentIds}
                onChange={selectDepartments}
                placeholder={orgLoading ? 'Loading…' : 'Select departments'}
              />
              <MultiSelect
                label="Batch"
                options={filteredBatches}
                selected={batchIds}
                onChange={setBatchIds}
                placeholder={orgLoading ? 'Loading…' : (departmentIds.length === 0 ? 'Select a department first' : 'Select batches')}
              />
            </div>

            <div className="rmodal__row">
              <div className="rmodal__field ds-field">
                <label className="rmodal__label ds-label">Start time</label>
                <div className="rmodal__input-group ds-input-group"><DatePicker value={startDate} onChange={setStartDate} /></div>
                <div className="rmodal__input-group ds-input-group"><TimePicker value={startTime} onChange={setStartTime} /></div>
              </div>
              <div className="rmodal__field ds-field">
                <label className="rmodal__label ds-label">End time</label>
                <div className="rmodal__input-group ds-input-group"><DatePicker value={endDate} onChange={setEndDate} /></div>
                <div className="rmodal__input-group ds-input-group"><TimePicker value={endTime} onChange={setEndTime} /></div>
              </div>
            </div>
          </div>
        )}

        <div className="rmodal__footer ds-modal-footer">
          <button className="rmodal__cancel ds-btn ds-btn--secondary" onClick={() => onClose()}>Cancel</button>
          <button className="rmodal__submit ds-btn ds-btn--primary" disabled={!canSubmit || submitting || loading} onClick={handleSubmit}>
            {submitting ? 'Reopening…' : 'Reopen test'}
          </button>
        </div>
      </div>
    </div>
  );
}
