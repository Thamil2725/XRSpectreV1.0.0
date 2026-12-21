import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import './DatePicker.css';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
const startDay = (y, m) => new Date(y, m, 1).getDay();

export default function DatePicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const triggerRef = useRef(null);
  const popupRef = useRef(null);

  const today = new Date();
  const todayStr = iso(today.getFullYear(), today.getMonth(), today.getDate());
  const selected = value ? new Date(`${value}T00:00:00`) : null;

  const [viewYear, setViewYear] = useState(selected ? selected.getFullYear() : today.getFullYear());
  const [viewMonth, setViewMonth] = useState(selected ? selected.getMonth() : today.getMonth());

  // Show the month of a newly chosen date.
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    if (selected) { setViewYear(selected.getFullYear()); setViewMonth(selected.getMonth()); }
  }

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || popupRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const POPUP_HEIGHT = 330;
  const toggle = () => {
    if (!open && triggerRef.current) {
      const r = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - r.bottom;
      const top = spaceBelow >= POPUP_HEIGHT + 12
        ? r.bottom + 6
        : Math.max(8, r.top - POPUP_HEIGHT - 6);
      const left = Math.min(r.left, Math.max(8, window.innerWidth - 296));
      setPos({ left, top });
    }
    setOpen((v) => !v);
  };

  const select = (d) => { onChange(iso(viewYear, viewMonth, d)); setOpen(false); };
  const stepMonth = (delta) => {
    let y = viewYear, m = viewMonth + delta;
    if (m < 0) { m = 11; y -= 1; }
    if (m > 11) { m = 0; y += 1; }
    setViewYear(y); setViewMonth(m);
  };

  const display = selected
    ? selected.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
    : '';

  return (
    <div className="dp">
      <button ref={triggerRef} type="button" className={`dp__btn ds-input${display ? '' : ' dp__btn--empty'}`} onClick={toggle}>
        <span>{display || 'Select date'}</span>
        <CalendarDays size={15} />
      </button>
      {open && pos && createPortal(
        <div ref={popupRef} className="dp__popup" style={{ position: 'fixed', left: pos.left, top: pos.top }}>
          <div className="dp__head">
            <button type="button" className="dp__nav-btn" onClick={() => stepMonth(-1)} aria-label="Previous month"><ChevronLeft size={15} /></button>
            <span className="dp__title">{MONTHS[viewMonth]} {viewYear}</span>
            <button type="button" className="dp__nav-btn" onClick={() => stepMonth(1)} aria-label="Next month"><ChevronRight size={15} /></button>
          </div>
          <div className="dp__grid">
            {DAYS.map((d) => <span key={d} className="dp__weekday">{d}</span>)}
            {Array.from({ length: startDay(viewYear, viewMonth) }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: daysInMonth(viewYear, viewMonth) }, (_, i) => {
              const d = i + 1;
              const ds = iso(viewYear, viewMonth, d);
              return (
                <button
                  key={ds}
                  type="button"
                  className={`dp__day${ds === value ? ' dp__day--selected' : ''}${ds === todayStr ? ' dp__day--today' : ''}`}
                  onClick={() => select(d)}
                >{d}</button>
              );
            })}
          </div>
          <div className="dp__footer">
            <button type="button" className="dp__text-btn" onClick={() => { onChange(''); setOpen(false); }}>Clear</button>
            <button type="button" className="dp__text-btn" onClick={() => select(today.getDate())}>Today</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
