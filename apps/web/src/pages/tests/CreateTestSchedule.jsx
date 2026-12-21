import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { wizardPath } from '../../utils/wizardNav';
import { ChevronLeft, ChevronRight, ShieldAlert } from 'lucide-react';
import { useTestDraft } from '../../context/TestDraftContext';
import DatePicker from '../../components/ui/DatePicker';
import TimePicker from '../../components/ui/TimePicker';
import ProgressTracker from '../../components/tests/ProgressTracker';
import './CreateTestSchedule.css';

const pad = (n) => String(n).padStart(2, '0');

// Draft times are UTC ISO strings; the pickers work in the admin's local
// date and time (slicing the ISO string would show UTC).
function localDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function localTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Step 2 of the create-test wizard: the test window and proctoring settings.
export default function CreateTestSchedule() {
  const navigate = useNavigate();
  const location = useLocation();
  const { draft, updateDraft } = useTestDraft();

  const [startDate, setStartDate] = useState(() => localDate(draft.startTime));
  const [startTime, setStartTime] = useState(() => localTime(draft.startTime));
  const [endDate, setEndDate] = useState(() => localDate(draft.endTime));
  const [endTime, setEndTime] = useState(() => localTime(draft.endTime));
  const [maxWarnings, setMaxWarnings] = useState(draft.maxWarnings ?? 3);
  const [securityEnabled, setSecurityEnabled] = useState(draft.securityEnabled ?? true);

  const startISO = startDate && startTime ? `${startDate}T${startTime}:00` : '';
  const endISO = endDate && endTime ? `${endDate}T${endTime}:00` : '';
  const canProceed = Boolean(startISO && endISO && new Date(endISO) > new Date(startISO));

  const handleNext = () => {
    if (!canProceed) return;
    updateDraft({
      startTime: new Date(startISO).toISOString(),
      endTime: new Date(endISO).toISOString(),
      maxWarnings,
      securityEnabled,
    });
    navigate(wizardPath(location.pathname, '/create/summary'));
  };

  return (
    <div className="cts ds-page">
      <ProgressTracker currentStep={1} />

      <div className="cts__header ds-page-header">
        <div className="cts__heading">
          <h1 className="cts__title ds-title">Choose when this test runs</h1>
          <p className="cts__subtitle ds-subtitle">
            Set the window during which students can access and submit the test. Outside this window, the test will not be visible to students.
          </p>
        </div>
      </div>

      <div className="cts__cards-row">
        <div className="cts__card cts__card--times ds-card ds-card-body">
          <div className="cts__fieldset ds-field">
            <span className="cts__label ds-label">Start time</span>
            <div className="cts__row">
              <div className="cts__input-group ds-input-group">
                <DatePicker value={startDate} onChange={setStartDate} />
              </div>
              <div className="cts__input-group ds-input-group">
                <TimePicker value={startTime} onChange={setStartTime} />
              </div>
            </div>
          </div>
          <div className="cts__fieldset ds-field">
            <span className="cts__label ds-label">End time</span>
            <div className="cts__row">
              <div className="cts__input-group ds-input-group">
                <DatePicker value={endDate} onChange={setEndDate} />
              </div>
              <div className="cts__input-group ds-input-group">
                <TimePicker value={endTime} onChange={setEndTime} />
              </div>
            </div>
          </div>
          {startISO && endISO && !canProceed && (
            <p className="cts__error ds-error-text">End time must be after the start time.</p>
          )}
        </div>

        <div className="cts__card cts__card--security ds-card ds-card-body">
          <div className="cts__fieldset ds-field">
            <span className="cts__label ds-label">
              <ShieldAlert size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Security warnings
            </span>
            <div className="cts__toggle-row">
              <label className="cts__toggle ds-check">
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
                <p className="cts__hint ds-hint" id="cts-max-warnings-hint">
                  Warnings allowed for switching tabs or leaving full screen
                </p>
                <div className="cts__row cts__row--narrow">
                  <input
                    className="cts__input cts__input--sm ds-input"
                    type="number"
                    min={1}
                    max={10}
                    aria-label="Maximum warnings"
                    aria-describedby="cts-max-warnings-hint"
                    value={maxWarnings}
                    onChange={(e) => setMaxWarnings(Number(e.target.value))}
                  />
                </div>
              </>
            ) : (
              <p className="cts__hint ds-hint">Tab switching, fullscreen exit, and other security checks are disabled for this test.</p>
            )}
          </div>
        </div>
      </div>

      <div className="cts__footer ds-actions">
        <button className="cts__back ds-btn ds-btn--secondary" onClick={() => navigate(wizardPath(location.pathname, '/create/questions'))}>
          <ChevronLeft size={15} /> Back
        </button>
        <button className="cts__publish ds-btn ds-btn--primary" disabled={!canProceed} onClick={handleNext}>
          Next: Review <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}
