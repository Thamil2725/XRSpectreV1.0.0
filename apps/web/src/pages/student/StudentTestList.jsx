import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, LogOut, ChevronRight, CheckCircle, AlertTriangle, Timer, Ban, RotateCcw } from 'lucide-react';
import { listAvailableTests } from '../../api/studentTests';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import './StudentTestList.css';
import BrandMark from '../../components/ui/BrandMark';
import ThemeToggle from '../../components/ui/ThemeToggle';

function formatTimeLeft(endTime) {
  const now = Date.now();
  const end = new Date(endTime).getTime();
  const diff = end - now;
  if (diff <= 0) return 'Ended';
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  if (hours > 48) return `${Math.floor(hours / 24)}d left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${minutes}m left`;
}

function formatWindow(start, end) {
  const opts = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  return `${new Date(start).toLocaleString(undefined, opts)} — ${new Date(end).toLocaleString(undefined, opts)}`;
}

/* ── Falling Numbers Canvas ── */
function FallingNumbers() {
  const canvasRef = useRef(null);
  const { theme } = useTheme();

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = (canvas.width = window.innerWidth);
    const H = (canvas.height = window.innerHeight);
    // Start from a clean canvas so a theme switch doesn't leave the old
    // background baked into the accumulated trail.
    ctx.clearRect(0, 0, W, H);
    const cols = Math.floor(W / 16);
    const drops = Array.from({ length: cols }, () => Math.random() * -120);
    const speeds = Array.from({ length: cols }, () => 0.15 + Math.random() * 0.2);
    const sizes = Array.from({ length: cols }, () => 10 + Math.floor(Math.random() * 10));
    const chars = '01'.split('');

    const css = getComputedStyle(document.documentElement);
    const trail = css.getPropertyValue('--surface-page').trim() || '#FBF7FF';
    const accent = css.getPropertyValue('--accent').trim() || '#6B4EA8';

    function render() {
      // Trail fade follows the active theme's page colour.
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = trail;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;

      for (let i = 0; i < cols; i++) {
        const ch = chars[Math.floor(Math.random() * chars.length)];
        const x = i * 16;
        const y = drops[i] * 16;
        const fs = sizes[i];

        ctx.font = `${fs}px 'IBM Plex Mono', monospace`;
        ctx.globalAlpha = 0.12 + Math.random() * 0.14;
        ctx.fillStyle = accent;
        ctx.fillText(ch, x, y);
        ctx.globalAlpha = 1;

        if (y > H && Math.random() > 0.988) { drops[i] = Math.random() * -30; sizes[i] = 10 + Math.floor(Math.random() * 10); }
        drops[i] += speeds[i];
      }
      canvas._raf = requestAnimationFrame(render);
    }
    render();
  }, []);

  useEffect(() => {
    // Defer one frame: on a theme switch the child effect runs before
    // ThemeProvider writes data-theme, so read the tokens after paint.
    const canvas = canvasRef.current;
    const start = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(start);
      if (canvas && canvas._raf) cancelAnimationFrame(canvas._raf);
    };
  }, [draw, theme]);

  return <canvas ref={canvasRef} className="stl__matrix" />;
}

export default function StudentTestList() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    listAvailableTests()
      .then(setTests)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="stl">
      {/* ── Falling Numbers Background ── */}
      <FallingNumbers />

      {/* ── Top Navigation Bar ── */}
      <nav className="stl__navbar">
        <div className="stl__navbar-inner">
          <div className="stl__navbar-brand">
            <span className="stl__logo"><BrandMark size={15} /></span>
            <span className="stl__brand-text">XRSpectre</span>
          </div>
          <div className="stl__navbar-right">
            <ThemeToggle />
            <button className="stl__logout ds-btn ds-btn--secondary" onClick={handleLogout}>
              <LogOut size={14} /> Log out
            </button>
          </div>
        </div>
      </nav>

      {/* ── Modal ── */}
      <main className="stl__main">
        <div className="stl__modal ds-card">
          <div className="stl__modal-header">
            <h1 className="stl__title ds-title">{user?.name?.split(' ')[0] || 'Your'}'s Tests</h1>
            <p className="stl__subtitle ds-subtitle">Tests you're currently eligible to take</p>
          </div>

          {error && <div className="stl__error ds-alert ds-alert--danger">{error}</div>}
          {loading && <div className="stl__loading ds-empty">Loading tests...</div>}

          {!loading && !error && tests.length === 0 && (
            <div className="stl__empty-state ds-empty">
              <div className="stl__empty-icon">
                <Clock size={28} />
              </div>
              <p className="stl__empty-title">No tests available</p>
              <p className="stl__empty-sub">Check back during your test's scheduled window.</p>
            </div>
          )}

          <div className="stl__list">
            {tests.map((t) => {
              const isClickable = t.status === 'ACTIVE' || t.status === 'REOPENED' || t.status === 'REOPEN_ATTEMPT';
              // Enter through the instructions page; it starts the attempt only
              // when the student presses "Start test".
              const linkTo = isClickable ? `/student/tests/${t.id}/instructions` : null;

              return (
                <div
                  className={`stl__card ds-card ds-card--interactive ${t.status === 'SUBMITTED' ? 'stl__card--submitted' : ''} ${t.status === 'DISQUALIFIED' ? 'stl__card--disqualified' : ''} ${t.status === 'ENDED' ? 'stl__card--ended' : ''}`}
                  key={t.id}
                >
                  {linkTo ? (
                    <Link to={linkTo} className="stl__card-link">
                      <CardContent t={t} formatWindow={formatWindow} formatTimeLeft={formatTimeLeft} />
                    </Link>
                  ) : (
                    <CardContent t={t} formatWindow={formatWindow} formatTimeLeft={formatTimeLeft} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}

function CardContent({ t, formatWindow, formatTimeLeft }) {
  return (
    <>
      <div className="stl__card-body">
        <div className="stl__card-title">
          {t.title}
        </div>
        <div className="stl__card-meta">
          <span className="stl__card-window">{t.reopenStartTime ? formatWindow(t.reopenStartTime, t.reopenEndTime) : formatWindow(t.startTime, t.endTime)}</span>
          {t.durationMinutes != null && (
            <>
              <span className="stl__card-sep">·</span>
              <span className="stl__card-duration">
                <Clock size={11} />
                {t.durationMinutes} min
              </span>
            </>
          )}
        </div>
      </div>
      <div className="stl__card-right">
        {t.status === 'DISQUALIFIED' ? (
          <span className="stl__badge stl__badge--red ds-badge ds-badge--danger">
            <AlertTriangle size={11} /> Disqualified
          </span>
        ) : t.status === 'REOPEN_ATTEMPT' ? (
          <span className="stl__badge stl__badge--teal ds-badge ds-badge--info">
            <RotateCcw size={11} /> Reattempt
          </span>
        ) : t.status === 'SUBMITTED' || t.status === 'COMPLETED' ? (
          <span className="stl__badge stl__badge--green ds-badge ds-badge--success">
            <CheckCircle size={11} /> Submitted
          </span>
        ) : t.status === 'REOPENED' ? (
          <span className="stl__badge stl__badge--purple ds-badge ds-badge--info">
            <Timer size={11} /> Reopened
          </span>
        ) : t.status === 'SCHEDULED' ? (
          <span className="stl__badge stl__badge--amber ds-badge ds-badge--warning">
            <Timer size={11} /> Scheduled
          </span>
        ) : t.status === 'ENDED' ? (
          <span className="stl__badge stl__badge--gray ds-badge ds-badge--neutral">
            <Ban size={11} /> Ended
          </span>
        ) : (
          <>
            {(!t.status || t.status === 'ACTIVE') && (
              <span className="stl__badge ds-badge ds-badge--warning">Active</span>
            )}
            <span className="stl__card-time">{formatTimeLeft(t.reopenEndTime || t.endTime)}</span>
            <ChevronRight size={16} className="stl__card-chevron" />
          </>
        )}
      </div>
    </>
  );
}
