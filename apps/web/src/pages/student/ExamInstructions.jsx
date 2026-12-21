import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ChevronLeft, Clock, ListChecks, ShieldAlert, MonitorX, Play, RotateCcw,
  Camera, CameraOff, Maximize, Minimize,
} from 'lucide-react';
import { listAvailableTests } from '../../api/studentTests';
import { handOffMediaStream } from '../../utils/mediaHandoff';
import BrandMark from '../../components/ui/BrandMark';
import ThemeToggle from '../../components/ui/ThemeToggle';
import './ExamInstructions.css';

// ─────────────────────────────────────────────────────────────────────────
// INSTRUCTIONS CONTENT
// This is the single place to paste the final wording. Each section is
// { icon, title, items } and renders as a heading with a bullet list.
// ─────────────────────────────────────────────────────────────────────────
const INSTRUCTION_SECTIONS = [
  {
    icon: Clock,
    title: 'Time limit',
    items: [
      'Total time starts when you press "Start test" and cannot be paused. Remaining time is shown at the top.',
      'Each question also has its own allowance, which runs only while that question is open. When it expires, that question auto-submits and locks.',
      { text: 'When total time expires, your current answers auto-submit in the language currently selected — drafts in other languages are lost. Submit each question before moving on.', highlight: true },
    ],
  },
  {
    icon: ListChecks,
    title: 'Questions',
    items: [
      'Move between questions with the numbered rail. Submitted or timed-out questions lock and cannot be edited.',
      '"Run" checks your code against the sample tests any number of times — it does not submit. Press "Submit" to grade and lock the question.',
      'Each language keeps its own draft. Only the language selected when you submit — or when time runs out — is graded, so switch back to your intended language before submitting.',
      'Coding is marked on hidden tests (partial marks possible). Subjective answers are evaluated after the whole test is submitted.',
    ],
  },
  {
    icon: ShieldAlert,
    title: 'Proctoring',
    items: [
      'Stay on this tab in fullscreen. Switching tabs or windows, leaving fullscreen, or navigating away counts as a warning — leaving also auto-submits your work.',
      'Reload is blocked: F5 or Ctrl+R shows a warning, and reloading auto-submits your test. Never refresh or close the tab.',
      'Reach the maximum warnings and the attempt is disqualified and submitted.',
    ],
  },
  {
    icon: MonitorX,
    title: 'Before you begin',
    items: [
      'Use the same browser and network throughout, with phones, notes and other people away from your desk.',
      'If something goes wrong, contact your instructor before continuing.',
    ],
  },
];

// Only tests in these states can actually be entered.
const ENTERABLE_STATUSES = new Set(['ACTIVE', 'REOPEN_ATTEMPT']);

function formatWindow(start, end) {
  const opts = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  return `${new Date(start).toLocaleString(undefined, opts)} — ${new Date(end).toLocaleString(undefined, opts)}`;
}

function formatDateTime(value) {
  return new Date(value).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

// Why the test cannot be entered right now (shown instead of the start button).
function unavailableMessage(test) {
  switch (test.status) {
    case 'SCHEDULED': return 'This test has not started yet. Come back when its window opens.';
    case 'REOPENED': return `Your reopened attempt starts at ${formatDateTime(test.reopenStartTime)}.`;
    case 'SUBMITTED': return 'You have already submitted this test.';
    case 'DISQUALIFIED': return 'This attempt was disqualified.';
    case 'ENDED': return 'The window for this test has closed.';
    default: return 'This test is not currently available.';
  }
}

export default function ExamInstructions() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [test, setTest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [agreed, setAgreed] = useState(false);

  // ── Camera / fullscreen readiness ──────────────────────────────────────
  const [camState, setCamState] = useState('idle'); // idle | requesting | on | error
  const [camError, setCamError] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  // Set when the stream is handed over to the exam page, so this page's
  // unmount does not stop it.
  const handedOffRef = useRef(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => () => {
    if (!handedOffRef.current) streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  const enableCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamState('error');
      setCamError('Camera access needs a secure connection (HTTPS or localhost).');
      return;
    }
    setCamState('requesting');
    setCamError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCamState('on');
    } catch (err) {
      setCamState('error');
      setCamError(
        err?.name === 'NotAllowedError'
          ? 'Camera access was denied. Allow it in your browser settings and try again.'
          : err?.name === 'NotFoundError'
            ? 'No camera was found on this device.'
            : 'The camera could not be started.',
      );
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* browser may refuse */ }
  };

  // Hand the live camera stream to the exam page so it does not need to
  // request the camera again (which could trigger a proctoring warning).
  const enterTest = () => {
    handedOffRef.current = true;
    handOffMediaStream(streamRef.current);
    navigate(`/student/tests/${testId}`);
  };

  useEffect(() => {
    listAvailableTests()
      .then((tests) => {
        const found = tests.find((t) => t.id === testId) ?? null;
        setTest(found);
        if (!found) setError('This test is not available to you right now.');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [testId]);

  const canEnter = !!test && ENTERABLE_STATUSES.has(test.status);
  // Camera/fullscreen checks and proctoring wording only apply when the
  // test actually has security enabled.
  const proctored = test?.securityEnabled !== false;
  const sections = proctored
    ? INSTRUCTION_SECTIONS
    : INSTRUCTION_SECTIONS.map((s) => (s.title === 'Proctoring'
      ? { ...s, items: ['Proctoring checks (tab-switch warnings, fullscreen and camera) are disabled for this test.'] }
      : s));
  // An attempt row exists already → the student is coming back mid-test.
  const isResume = canEnter && !!test.attemptId && !test.submitted;

  return (
    <div className="exi">
      <nav className="exi__nav">
        <div className="exi__nav-inner">
          <div className="exi__brand">
            <span className="exi__logo"><BrandMark size={15} /></span>
            <span className="exi__brand-text">XRSpectre</span>
          </div>
          <ThemeToggle />
        </div>
      </nav>

      <main className="exi__main">
        <div className="exi__card ds-card">
          {loading ? (
            <div className="exi__loading ds-empty">Loading…</div>
          ) : error || !test ? (
            <div className="exi__unavailable">
              <h1 className="exi__title ds-title">Test unavailable</h1>
              <p className="ds-subtitle">{error || 'This test could not be found.'}</p>
              <button className="ds-btn ds-btn--secondary" onClick={() => navigate('/student/tests')}>
                <ChevronLeft size={15} /> Back to tests
              </button>
            </div>
          ) : (
            <>
              <header className="exi__header">
                <h1 className="exi__title ds-title">{test.title}</h1>
                <div className="exi__meta">
                  <span>
                    <Clock size={12} />
                    {formatWindow(test.reopenStartTime || test.startTime, test.reopenEndTime || test.endTime)}
                  </span>
                  {test.durationMinutes != null && (
                    <span className="exi__meta-duration">· {test.durationMinutes} min total</span>
                  )}
                </div>
              </header>

              {!canEnter && (
                <div className="exi__notice ds-alert ds-alert--info">{unavailableMessage(test)}</div>
              )}

              <div className="exi__sections">
                {sections.map(({ icon: Icon, title, items }) => (
                  <section key={title} className="exi__section">
                    <h2 className="exi__section-title"><Icon size={16} /> {title}</h2>
                    <ul className="exi__list">
                      {items.map((item) => {
                        const text = typeof item === 'string' ? item : item.text;
                        const highlighted = typeof item === 'object' && item.highlight;
                        return (
                          <li key={text} className={highlighted ? 'exi__item--highlight' : undefined}>
                            {text}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>

              {canEnter && proctored && (
                <div className="exi__checks">
                  <div className="exi__check">
                    <div className="exi__check-head">
                      {camState === 'on' ? <Camera size={15} /> : <CameraOff size={15} />}
                      <span className="exi__check-title">Camera</span>
                      <span className={`exi__check-status ${camState === 'on' ? 'exi__check-status--ok' : ''}`}>
                        {camState === 'on' ? 'Ready' : camState === 'requesting' ? 'Requesting…' : 'Recommended'}
                      </span>
                    </div>
                    <video
                      ref={videoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`exi__cam-preview ${camState === 'on' ? '' : 'exi__cam-preview--hidden'}`}
                    />
                    {camState !== 'on' && (
                      <button
                        type="button"
                        className="ds-btn ds-btn--secondary ds-btn--sm"
                        onClick={enableCamera}
                        disabled={camState === 'requesting'}
                      >
                        <Camera size={14} /> Allow camera
                      </button>
                    )}
                    {camError && <p className="exi__check-error">{camError}</p>}
                  </div>
                  <div className="exi__check">
                    <div className="exi__check-head">
                      <Maximize size={15} />
                      <span className="exi__check-title">Fullscreen</span>
                      <span className={`exi__check-status ${isFullscreen ? 'exi__check-status--ok' : ''}`}>
                        {isFullscreen ? 'Active' : 'Recommended'}
                      </span>
                    </div>
                    <button type="button" className="ds-btn ds-btn--secondary ds-btn--sm" onClick={toggleFullscreen}>
                      {isFullscreen
                        ? <><Minimize size={14} /> Exit fullscreen</>
                        : <><Maximize size={14} /> Enter fullscreen</>}
                    </button>
                  </div>
                </div>
              )}

              {canEnter && (
                <label className="exi__agree ds-check">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                  />
                  I have read the instructions above and I am ready to begin.
                </label>
              )}

              <div className="exi__footer ds-actions">
                <button className="ds-btn ds-btn--secondary" onClick={() => navigate('/student/tests')}>
                  <ChevronLeft size={15} /> Back
                </button>
                {canEnter && (
                  <button
                    className="ds-btn ds-btn--primary"
                    disabled={!agreed}
                    onClick={enterTest}
                  >
                    {isResume
                      ? <><RotateCcw size={15} /> Resume test</>
                      : <><Play size={15} /> Start test</>}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
