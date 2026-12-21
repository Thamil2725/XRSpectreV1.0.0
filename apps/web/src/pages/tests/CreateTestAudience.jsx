import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { wizardPath } from '../../utils/wizardNav';
import { ShieldCheck } from 'lucide-react';
import MultiSelect from '../../components/ui/MultiSelect';
import CustomSelect from '../../components/ui/CustomSelect';
import DatePicker from '../../components/ui/DatePicker';
import TimePicker from '../../components/ui/TimePicker';
import { useOrgData } from '../../hooks/useOrgData';
import { getSmartBatches } from '../../api/org';
import { getMentorScope } from '../../api/mentor';
import { useAuth } from '../../context/AuthContext';
import { useTestDraft } from '../../context/TestDraftContext';
import ProgressTracker from '../../components/tests/ProgressTracker';
import './CreateTestAudience.css';

export default function CreateTestAudience() {
  const navigate = useNavigate();
  const location = useLocation();
  const { draft, createTestOnServer, updateDraft } = useTestDraft();
  const { user } = useAuth();
  const { institutions, departments, batches, loading: orgLoading, error: orgError } = useOrgData();
  const isMentor = user?.role === 'MENTOR';
  const [mentorScope, setMentorScope] = useState(isMentor ? null : { institutionId: null, departmentIds: null, batchIds: null });

  const [title, setTitle] = useState(draft.title);
  const [institutionId, setInstitutionId] = useState(draft.institutionIds[0] ?? '');
  const [departmentIds, setDepartmentIds] = useState(draft.departmentIds);
  const [batchIds, setBatchIds] = useState(draft.batchIds);
  const [smartBatches, setSmartBatches] = useState([]);
  const [selectedSmartBatchId, setSelectedSmartBatchId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');
  const [maxWarnings, setMaxWarnings] = useState(draft.maxWarnings ?? 3);
  const [securityEnabled, setSecurityEnabled] = useState(draft.securityEnabled ?? true);

  const startISO = startDate && startTime ? `${startDate}T${startTime}:00` : '';
  const endISO = endDate && endTime ? `${endDate}T${endTime}:00` : '';
  const scheduleValid = startISO && endISO && endISO > startISO;

  useEffect(() => {
    getSmartBatches().then(setSmartBatches).catch(() => {});
    if (isMentor) getMentorScope().then(setMentorScope).catch(() => setError('Could not load your assigned audience.'));
  }, [isMentor]);

  const visibleInstitutions = isMentor && mentorScope?.institutionId
    ? institutions.filter((i) => i.id === mentorScope.institutionId)
    : isMentor ? [] : institutions;
  const visibleDepartments = isMentor && mentorScope?.departmentIds
    ? departments.filter((d) => mentorScope.departmentIds.includes(d.id))
    : isMentor ? [] : departments;
  const visibleBatches = isMentor && mentorScope?.batchIds
    ? batches.filter((b) => mentorScope.batchIds.includes(b.id))
    : isMentor ? [] : batches;

  // These depend on the visible* lists above, so they must be computed after them.
  const filteredDepartments = visibleDepartments
    .filter((d) => d.institutionId === institutionId)
    .map((d) => ({
      ...d,
      subtitle: institutions.find((i) => i.id === d.institutionId)?.name ?? '',
    }));
  const filteredBatches = visibleBatches
    .filter((b) => b.departmentId && departmentIds.includes(b.departmentId))
    .map((b) => ({
      ...b,
      subtitle: departments.find((d) => d.id === b.departmentId)?.name ?? '',
    }));

  const visibleSmartBatches = isMentor && mentorScope
    ? smartBatches.filter((sb) => sb.institutionId === mentorScope.institutionId
      && (sb.departments || []).every((d) => mentorScope.departmentIds.includes(d.id))
      && (sb.batches || []).every((b) => mentorScope.batchIds.includes(b.id)))
    : smartBatches;

  const applySmartBatch = (id) => {
    setSelectedSmartBatchId(id);
    const sb = smartBatches.find((b) => b.id === id);
    if (!sb) return;
    setInstitutionId(sb.institutionId);
    setDepartmentIds((sb.departments || []).map((d) => d.id));
    setBatchIds((sb.batches || []).map((b) => b.id));
  };

  const canProceed = (!isMentor || mentorScope) && institutionId && departmentIds.length > 0 && batchIds.length > 0 && title.trim().length > 0 && scheduleValid;

  const handleProceed = async () => {
    setError('');
    setSubmitting(true);
    try {
      await createTestOnServer({
        title: title.trim(),
        institutionIds: [institutionId], departmentIds, batchIds,
        smartBatchId: selectedSmartBatchId || null,
      });
      updateDraft({
        startTime: new Date(startISO).toISOString(),
        endTime: new Date(endISO).toISOString(),
        maxWarnings,
        securityEnabled,
      });
      navigate(wizardPath(location.pathname, '/create/questions'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cta ds-page">
      <ProgressTracker currentStep={1} />

      <div className="cta__header ds-page-header">
        <div className="cta__heading">
          <h1 className="cta__title ds-title">Who is this test for?</h1>
          <p className="cta__subtitle ds-subtitle">Only students in the institutions, departments, and batches you select here will be able to access this test.</p>
        </div>
      </div>

      {orgError && (
        <div className="cta__alert ds-alert ds-alert--danger" role="alert">
          Could not load institutions/departments/batches: {orgError}
        </div>
      )}
      {error && (
        <div className="cta__alert ds-alert ds-alert--danger" role="alert">{error}</div>
      )}

      <div className="cta__field ds-field">
        <label className="cta__label ds-label">Test title</label>
        <input
          className="cta__input ds-input"
          type="text"
          placeholder="e.g. Data Structures — Mid Sem Assessment"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      {visibleSmartBatches.length > 0 && (
        <div className="cta__field ds-field cta__smart">
          <label className="cta__label ds-label">Smart batch (optional shortcut)</label>
          <CustomSelect
            options={visibleSmartBatches.map((sb) => ({
              value: sb.id,
              label: `${sb.name} — ${sb.institution?.name || ''}`,
            }))}
            value={selectedSmartBatchId}
            onChange={applySmartBatch}
            placeholder="Select batches"
          />
        </div>
      )}

      <div className="cta__row">
        <div className="cta__field cta__field--institution ds-field">
          <label className="cta__label ds-label">Educational institution</label>
          <CustomSelect
            options={visibleInstitutions.map((i) => ({ value: i.id, label: i.name }))}
            value={institutionId}
            onChange={(v) => { setSelectedSmartBatchId(''); setInstitutionId(v); setDepartmentIds([]); setBatchIds([]); }}
            placeholder={orgLoading ? 'Loading…' : 'Select an institution'}
          />
        </div>
        <MultiSelect
          label="Department"
          options={filteredDepartments}
          selected={departmentIds}
          onChange={(ids) => { setSelectedSmartBatchId(''); setDepartmentIds(ids); setBatchIds([]); }}
          placeholder={orgLoading ? 'Loading…' : (!institutionId ? 'Select an institution first' : 'Select departments')}
        />
        <MultiSelect
          label="Batch"
          options={filteredBatches}
          selected={batchIds}
          onChange={(ids) => { setSelectedSmartBatchId(''); setBatchIds(ids); }}
          placeholder={orgLoading ? 'Loading…' : (departmentIds.length === 0 ? 'Select a department first' : 'Select batches')}
        />
      </div>

      <div className="cta__section-divider ds-divider" />

      <div className="cta__schedule">
        <h2 className="cta__schedule-title ds-card-title">Schedule</h2>
        <div className="cta__schedule-cards">
          <div className="cta__card cta__card--times ds-card ds-card-body">
            <div className="cta__fieldset ds-field">
              <label className="cta__label ds-label">Start time</label>
              <div className="cta__row">
                <div className="cta__input-group ds-input-group">
                  <DatePicker value={startDate} onChange={setStartDate} />
                </div>
                <div className="cta__input-group ds-input-group">
                  <TimePicker value={startTime} onChange={setStartTime} />
                </div>
              </div>
            </div>
            <div className="cta__fieldset ds-field">
              <label className="cta__label ds-label">End time</label>
              <div className="cta__row">
                <div className="cta__input-group ds-input-group">
                  <DatePicker value={endDate} onChange={setEndDate} />
                </div>
                <div className="cta__input-group ds-input-group">
                  <TimePicker value={endTime} onChange={setEndTime} />
                </div>
              </div>
            </div>
            {startISO && endISO && endISO <= startISO && (
              <p className="cta__hint ds-error-text">End time must be after the start time.</p>
            )}
          </div>

          <div className="cta__card cta__card--security ds-card ds-card-body">
            <div className="cta__fieldset ds-field">
              <label className="cta__label ds-label">
                <ShieldCheck size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Security warnings
              </label>
              <div className="cta__toggle-row">
                <label className="cta__toggle ds-check">
                  <span className="ds-toggle">
                    <input
                      type="checkbox"
                      checked={securityEnabled}
                      onChange={(e) => setSecurityEnabled(e.target.checked)}
                    />
                    <span className="ds-toggle-track" />
                  </span>
                  Enable restrictions
                </label>
              </div>
              {securityEnabled ? (
                <>
                  <p className="cta__hint ds-hint">Number of warnings a student gets before the test is auto-submitted when they attempt to switch tabs or exit fullscreen.</p>
                  <div className="cta__slider-row">
                    <input
                      className="cta__slider"
                      type="range"
                      min={1}
                      max={7}
                      value={maxWarnings}
                      onChange={(e) => setMaxWarnings(Number(e.target.value))}
                      style={{ background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${((maxWarnings - 1) / 6) * 100}%, var(--border-strong) ${((maxWarnings - 1) / 6) * 100}%, var(--border-strong) 100%)` }}
                    />
                    <span className="cta__slider-value ds-mono">{maxWarnings}</span>
                  </div>
                </>
              ) : (
                <p className="cta__hint ds-hint">Tab switching, fullscreen exit, and other security checks are disabled for this test.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="cta__footer ds-actions">
        <button className="cta__proceed ds-btn ds-btn--primary ds-btn--lg" disabled={!canProceed || submitting} onClick={handleProceed}>
          {submitting ? 'Creating…' : 'Proceed to add questions'}
        </button>
        {!canProceed && (
          <span className="cta__hint ds-hint">{!scheduleValid ? 'Set a valid start and end time.' : 'Add a title and at least one selection in each field to continue.'}</span>
        )}
      </div>
    </div>
  );
}
