import { useState } from 'react';
import { X, CalendarClock } from 'lucide-react';
import { useTestsApi } from '../../api/tests';
import DatePicker from '../ui/DatePicker';
import TimePicker from '../ui/TimePicker';
import './ExtendTestModal.css';

function toLocalParts(iso) {
  if (!iso) return { date: '', time: '' };
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function formatDate(d) {
  if (!d) return '';
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTime12(t) {
  if (!t) return '';
  const [h, m] = t.split(':');
  const hour = parseInt(h);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  return `${h12}:${m} ${ampm}`;
}

// Pushes back the end of a running test. The start stays put and the end
// can only move later (the server enforces the same rule).
export default function ExtendTestModal({ testId, startTime, endTime, onClose }) {
  const testsApi = useTestsApi();
  const start = toLocalParts(startTime);
  const currentEnd = toLocalParts(endTime);

  const [endDate, setEndDate] = useState(currentEnd.date);
  const [endTimeVal, setEndTimeVal] = useState(currentEnd.time);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const endISO = endDate && endTimeVal ? `${endDate}T${endTimeVal}:00` : '';
  const currentEndISO = `${currentEnd.date}T${currentEnd.time}:00`;
  const extendsWindow = Boolean(endISO) && new Date(endISO) > new Date(currentEndISO);

  const handleSave = async () => {
    if (!extendsWindow) return;
    setSaving(true);
    setError('');
    try {
      await testsApi.scheduleTest(testId, {
        startTime,
        endTime: new Date(endISO).toISOString(),
      });
      onClose(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="etm__overlay ds-backdrop" onClick={() => onClose(false)}>
      <div className="etm ds-modal" onClick={(e) => e.stopPropagation()}>
        <div className="etm__header ds-modal-header">
          <div className="etm__header-left">
            <CalendarClock size={18} />
            <h2 className="ds-modal-title">Extend test window</h2>
          </div>
          <button className="etm__close ds-modal-close" onClick={() => onClose(false)} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="etm__body ds-modal-body">
          <p className="etm__desc ds-hint">The test is running, so its window can only be extended: pick an end time after the current one.</p>

          <div className="etm__card">
            <div className="etm__fieldset ds-field">
              <span className="etm__label ds-label">Started</span>
              <div className="etm__readonly ds-code">
                {formatDate(start.date)} at {formatTime12(start.time)}
              </div>
            </div>

            <div className="etm__fieldset ds-field">
              <span className="etm__label ds-label">Currently ends</span>
              <div className="etm__readonly ds-code">
                {formatDate(currentEnd.date)} at {formatTime12(currentEnd.time)}
              </div>
            </div>

            <div className="etm__fieldset ds-field">
              <span className="etm__label ds-label">New end time</span>
              <div className="etm__row">
                <div className="etm__input-group ds-input-group">
                  <DatePicker value={endDate} onChange={setEndDate} />
                </div>
                <div className="etm__input-group ds-input-group">
                  <TimePicker value={endTimeVal} onChange={setEndTimeVal} />
                </div>
              </div>
            </div>

            {endISO && !extendsWindow && endISO !== currentEndISO && (
              <p className="etm__error ds-error-text">The new end time must be after the current one.</p>
            )}
          </div>

          {error && <p className="etm__error ds-error-text">{error}</p>}
        </div>

        <div className="etm__footer ds-modal-footer">
          <button className="etm__btn ds-btn ds-btn--secondary" onClick={() => onClose(false)}>Cancel</button>
          <button className="etm__btn etm__btn--primary ds-btn ds-btn--primary" disabled={!extendsWindow || saving} onClick={handleSave}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
