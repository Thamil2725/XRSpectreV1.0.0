import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import './TimePicker.css';

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTE_STEPS = [0, 15, 30, 45];

const pad = (n) => String(n).padStart(2, '0');

// "HH:MM" (24h) -> { hour (1-12), minute, ampm }, or null when unparseable.
function parse(slot) {
  if (!slot) return null;
  const [h, m] = slot.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return { hour: h % 12 || 12, minute: m, ampm: h >= 12 ? 'PM' : 'AM' };
}

function compose({ hour, minute, ampm }) {
  const h24 = (hour % 12) + (ampm === 'PM' ? 12 : 0);
  return `${pad(h24)}:${pad(minute)}`;
}

function label(slot) {
  const p = parse(slot);
  return p ? `${p.hour}:${pad(p.minute)} ${p.ampm}` : slot;
}

// Current time rounded up to the next 15-minute step (the default draft).
function nextQuarter(from = new Date()) {
  const d = new Date(from);
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15);
  return parse(`${pad(d.getHours())}:${pad(d.getMinutes() % 60)}`);
}

// Hour/minute/AM-PM popover picker. Same value contract as the old native
// select ("HH:MM" 24h, or "" when unset) so callers don't change.
export default function TimePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => parse(value) || nextQuarter());
  const ref = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    // Scroll the current hour/minute into view instead of starting at midnight.
    panelRef.current?.querySelectorAll('[data-selected="true"]')
      .forEach((el) => el.scrollIntoView({ block: 'nearest' }));
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (patch) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onChange(compose(next));
  };

  const pickNow = () => {
    const now = nextQuarter();
    setDraft(now);
    onChange(compose(now));
    setOpen(false);
  };

  const clear = () => {
    onChange('');
    setDraft(nextQuarter());
    setOpen(false);
  };

  // Preserve an off-step minute from an existing value (e.g. 18:23).
  const minutes = MINUTE_STEPS.includes(draft.minute)
    ? MINUTE_STEPS
    : [...MINUTE_STEPS, draft.minute].sort((a, b) => a - b);

  const col = (ariaLabel, items, selectedValue, onPick, fmt) => (
    <div className="tp__col" role="group" aria-label={ariaLabel}>
      {items.map((v) => (
        <button
          key={v}
          type="button"
          data-selected={v === selectedValue}
          aria-pressed={v === selectedValue}
          className={`tp__opt${v === selectedValue ? ' tp__opt--selected' : ''}`}
          onClick={() => onPick(v)}
        >
          {fmt(v)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="tp" ref={ref}>
      <button
        type="button"
        className={`tp__btn ds-select${value ? '' : ' tp__btn--empty'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Select time"
        onClick={() => {
          // Re-seed the draft from the current value on open, so changes made
          // from outside (smart batch, edit-existing-test, reopen defaults)
          // are reflected.
          if (!open) setDraft(parse(value) || nextQuarter());
          setOpen((p) => !p);
        }}
      >
        <Clock size={14} className="tp__clock" />
        <span>{value ? label(value) : 'Select time'}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
      </button>
      {open && (
        <div className="tp__panel" role="dialog" aria-label="Select time" ref={panelRef}>
          <div className="tp__cols">
            {col('Hour', HOURS, draft.hour, (hour) => pick({ hour }), (h) => h)}
            {col('Minute', minutes, draft.minute, (minute) => pick({ minute }), pad)}
            <div className="tp__col tp__col--ampm" role="group" aria-label="AM or PM">
              {['AM', 'PM'].map((ampm) => (
                <button
                  key={ampm}
                  type="button"
                  data-selected={draft.ampm === ampm}
                  aria-pressed={draft.ampm === ampm}
                  className={`tp__opt${draft.ampm === ampm ? ' tp__opt--selected' : ''}`}
                  onClick={() => pick({ ampm })}
                >
                  {ampm}
                </button>
              ))}
            </div>
          </div>
          <div className="tp__foot">
            <button type="button" className="tp__foot-btn" onClick={clear}>Clear</button>
            <button type="button" className="tp__foot-btn" onClick={pickNow}>Now</button>
            <button type="button" className="tp__done" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
