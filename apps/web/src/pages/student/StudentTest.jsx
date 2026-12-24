import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useParams, useBlocker } from 'react-router-dom';
import { ShieldAlert, AlertTriangle, Send, ChevronLeft, ChevronRight, ChevronsRight, CheckCircle2 } from 'lucide-react';
import QuestionRail from '../../components/tests/QuestionRail';
import TimerStrip from '../../components/tests/TimerStrip';
import ProblemPanel from '../../components/tests/ProblemPanel';
import EditorPanel from '../../components/tests/EditorPanel';
import { STARTER_CODE } from '../../data/starterCode';
import * as studentTestsApi from '../../api/studentTests';
import { takeHandedOffMediaStream } from '../../utils/mediaHandoff';
import TechUI from '../../components/ui/TechUI';
import { useTheme } from '../../context/ThemeContext';
import './StudentTest.css';

const WEBCAM_POS_KEY = 'xrs_webcam_pos';
const WEBCAM_FALLBACK_SIZE = { w: 160, h: 120 };

function loadWebcamPos() {
  try {
    const p = JSON.parse(localStorage.getItem(WEBCAM_POS_KEY) || 'null');
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  } catch { return null; }
}

export default function StudentTest() {
  const navigate = useNavigate();
  const { testId } = useParams();

  const [test, setTest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [activeIndex, setActiveIndex] = useState(0);
  const [language, setLanguage] = useState('javascript');
  const { theme } = useTheme();
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmittingQuestion, setIsSubmittingQuestion] = useState(false);
  const [output, setOutput] = useState(null);

  // Submit confirmation modal
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [autoSubmitCountdown, setAutoSubmitCountdown] = useState(null);

  // Question submit confirmation modal
  const [showQuestionSubmitConfirm, setShowQuestionSubmitConfirm] = useState(false);

  // Time-up forced submit
  const [showTimeUp, setShowTimeUp] = useState(false);
  const [timeUpCountdown, setTimeUpCountdown] = useState(null);

  // Test submission progress
  const [submitProgress, setSubmitProgress] = useState(null);
  const [fakeProgress, setFakeProgress] = useState(0);
  const submitStartTime = useRef(0);

  // Fullscreen / warning state
  const [warningInfo, setWarningInfo] = useState(null); // { warningCount, maxWarnings, disqualified }
  const [showWarning, setShowWarning] = useState(false);
  const [disqualified, setDisqualified] = useState(false);
  const [disqualCountdown, setDisqualCountdown] = useState(10);
  const lastWarningTime = useRef(0);
  const hasSubmittedRef = useRef(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const submittingRef = useRef(false);
  const showTimeUpRef = useRef(false);

  // Reload intercept modal
  const [showReloadIntercept, setShowReloadIntercept] = useState(false);

  // Local webcam self-view (no analysis, no backend). The stream may be
  // handed over from the instructions page to avoid a second permission
  // prompt inside the proctored page.
  const webcamRef = useRef(null);
  const webcamStreamRef = useRef(null);
  const webcamTileRef = useRef(null);
  const webcamDragRef = useRef(null);
  const handedOffStreamRef = useRef(takeHandedOffMediaStream());
  const [webcamState, setWebcamState] = useState('starting'); // starting | on | off
  const [webcamPos, setWebcamPos] = useState(loadWebcamPos); // { x, y } top-left, null = default corner
  const [webcamDragging, setWebcamDragging] = useState(false);

  const [split, setSplit] = useState(40);
  // Collapse the question pane so the editor gets the full width; the
  // toggle button on the divider (or its collapsed rail) brings it back.
  const [problemCollapsed, setProblemCollapsed] = useState(false);
  const draggingSplit = useRef(false);
  const splitStartX = useRef(0);
  const splitStartPct = useRef(0);
  const splitBodyRef = useRef(null);

  const handleSplitStart = useCallback((e) => {
    draggingSplit.current = true;
    splitStartX.current = e.clientX;
    splitStartPct.current = split;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, [split]);

  useEffect(() => {
    const handleMove = (e) => {
      if (!draggingSplit.current) return;
      const body = splitBodyRef.current;
      if (!body) return;
      const rect = body.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplit(Math.max(25, Math.min(60, pct)));
    };
    const handleUp = () => {
      if (!draggingSplit.current) return;
      draggingSplit.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, []);

  const [subjectiveAnswers, setSubjectiveAnswers] = useState({});
  const [codeByQuestion, setCodeByQuestion] = useState({});
  const [statuses, setStatuses] = useState({});
  const [questionTimeLeft, setQuestionTimeLeft] = useState({});
  const [overallTimeLeft, setOverallTimeLeft] = useState(0);
  const [overallTotalSeconds, setOverallTotalSeconds] = useState(0);
  const overallTotalSecondsRef = useRef(0);
  const autoSubmittedRef = useRef(new Set());
  const [timedOutQuestions, setTimedOutQuestions] = useState(new Set());
  // Questions whose answer was submitted (or timed out) are locked: the
  // student cannot navigate back to them or edit them again.
  const [submittedQuestions, setSubmittedQuestions] = useState(new Set());

  // Refs so event handlers (beforeunload, blocker) can read current state
  const codeByQuestionRef = useRef(codeByQuestion);
  const subjectiveAnswersRef = useRef(subjectiveAnswers);
  const languageRef = useRef(language);
  const testRef = useRef(test);
  useEffect(() => { codeByQuestionRef.current = codeByQuestion; }, [codeByQuestion]);
  useEffect(() => { subjectiveAnswersRef.current = subjectiveAnswers; }, [subjectiveAnswers]);
  useEffect(() => { languageRef.current = language; }, [language]);
  useEffect(() => { testRef.current = test; }, [test]);
  useEffect(() => { showTimeUpRef.current = showTimeUp; }, [showTimeUp]);
  useEffect(() => { hasSubmittedRef.current = hasSubmitted; }, [hasSubmitted]);
  useEffect(() => { overallTotalSecondsRef.current = overallTotalSeconds; }, [overallTotalSeconds]);

  // Sync hasSubmitted state with submitProgress for render access
  useEffect(() => { setHasSubmitted(submitProgress !== null); }, [submitProgress]);

  // Start the local webcam preview. Nothing is sent anywhere: the stream
  // only feeds the <video> element on this page. The stream may be handed
  // over from the instructions page so no permission prompt fires inside
  // the proctored page.
  useEffect(() => {
    // No camera at all on tests without security enabled.
    if (!test?.securityEnabled) {
      handedOffStreamRef.current?.getTracks().forEach((t) => t.stop());
      handedOffStreamRef.current = null;
      return undefined;
    }
    let cancelled = false;
    const handedOff = handedOffStreamRef.current;
    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia && !handedOff) {
        setWebcamState('off');
        return;
      }
      let stream = handedOff && handedOff.getVideoTracks().some((t) => t.readyState === 'live') ? handedOff : null;
      if (!stream) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          if (!cancelled) setWebcamState('off');
          return;
        }
      }
      if (cancelled) {
        // StrictMode remount: release a stream this run obtained itself.
        if (stream !== handedOff) stream.getTracks().forEach((t) => t.stop());
        return;
      }
      webcamStreamRef.current = stream;
      if (webcamRef.current) webcamRef.current.srcObject = stream;
      setWebcamState('on');
    }
    startCamera();
    return () => {
      cancelled = true;
      webcamStreamRef.current?.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current = null;
    };
  }, [test?.securityEnabled]);

  // The <video> only exists once the test finished loading, which can happen
  // after the stream is ready, so attach it here as well.
  useEffect(() => {
    if (!loading && webcamState === 'on' && webcamRef.current && webcamStreamRef.current) {
      webcamRef.current.srcObject = webcamStreamRef.current;
    }
  }, [loading, webcamState]);

  // Draggable webcam tile: pointer events cover mouse and touch. The
  // position is clamped to the viewport and remembered across sessions.
  const webcamPosFrom = useCallback((clientX, clientY, drag) => {
    const el = webcamTileRef.current;
    const w = el?.offsetWidth || WEBCAM_FALLBACK_SIZE.w;
    const h = el?.offsetHeight || WEBCAM_FALLBACK_SIZE.h;
    return {
      x: Math.min(Math.max(0, clientX - drag.dx), Math.max(0, window.innerWidth - w)),
      y: Math.min(Math.max(0, clientY - drag.dy), Math.max(0, window.innerHeight - h)),
    };
  }, []);

  const onWebcamPointerDown = (e) => {
    const el = webcamTileRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    webcamDragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setWebcamDragging(true);
  };

  const onWebcamPointerMove = (e) => {
    const drag = webcamDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    setWebcamPos(webcamPosFrom(e.clientX, e.clientY, drag));
  };

  const onWebcamPointerUp = (e) => {
    const drag = webcamDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    webcamDragRef.current = null;
    setWebcamDragging(false);
    const pos = webcamPosFrom(e.clientX, e.clientY, drag);
    setWebcamPos(pos);
    try { localStorage.setItem(WEBCAM_POS_KEY, JSON.stringify(pos)); } catch { /* storage unavailable */ }
  };

  // Keep a dragged tile on screen when the window (or fullscreen) resizes.
  useEffect(() => {
    const onResize = () => {
      setWebcamPos((p) => {
        if (!p) return p;
        const el = webcamTileRef.current;
        const w = el?.offsetWidth || WEBCAM_FALLBACK_SIZE.w;
        const h = el?.offsetHeight || WEBCAM_FALLBACK_SIZE.h;
        return {
          x: Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - w)),
          y: Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - h)),
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Build unsaved answers payload for auto-submit (beforeunload / blocker)
  const buildAutoSubmitAnswers = useCallback(() => {
    const t = testRef.current;
    const code = codeByQuestionRef.current;
    const subj = subjectiveAnswersRef.current;
    const lang = languageRef.current;
    if (!t) return [];
    const answers = [];
    for (const q of t.questions) {
      if (q.type === 'SUBJECTIVE') {
        const answer = subj[q.id];
        if (answer) answers.push({ questionId: q.id, answer });
      } else {
        const qCode = code[q.id]?.[lang];
        if (qCode) answers.push({ questionId: q.id, code: qCode, language: lang });
      }
    }
    return answers;
  }, []);

  const SESSION_KEY = `test_session_${testId}`;

  const clearSession = () => {
    try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
  };

  // Load persisted session state on mount
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.questionTimeLeft) {
          setQuestionTimeLeft(parsed.questionTimeLeft);
          const timedOut = new Set();
          for (const [qid, secs] of Object.entries(parsed.questionTimeLeft)) {
            if (secs <= 0) {
              timedOut.add(qid);
              autoSubmittedRef.current.add(qid);
            }
          }
          if (timedOut.size > 0) setTimedOutQuestions(timedOut);
        }
        if (parsed.codeByQuestion) setCodeByQuestion(parsed.codeByQuestion);
        if (parsed.statuses) setStatuses(parsed.statuses);
        if (parsed.subjectiveAnswers) setSubjectiveAnswers(parsed.subjectiveAnswers);
        if (parsed.language) setLanguage(parsed.language);
        if (parsed.submittedQuestions) setSubmittedQuestions(new Set(parsed.submittedQuestions));
        if (typeof parsed.activeIndex === 'number') setActiveIndex(parsed.activeIndex);
      }
    } catch {
      // ignore corrupt session data
    }
  }, [SESSION_KEY]);

  useEffect(() => {
    let cancelled = false;
    studentTestsApi.startOrResumeAttempt(testId)
      .then((data) => {
        if (cancelled) return;
        setTest(data.test);

        // Only initialize fresh if no persisted session exists
        try {
          const saved = sessionStorage.getItem(SESSION_KEY);
          if (saved) {
            if (data.reopenedAt) {
              sessionStorage.removeItem(SESSION_KEY);
            } else {
              const deadline = new Date(data.startedAt).getTime() + data.test.questions.reduce((sum, q) => sum + q.timeAllottedMinutes * 60, 0) * 1000;
              const totalSeconds = data.test.questions.reduce((sum, q) => sum + q.timeAllottedMinutes * 60, 0);
              overallTotalSecondsRef.current = totalSeconds;
              setOverallTotalSeconds(totalSeconds);
              setOverallTimeLeft(Math.max(0, Math.floor((deadline - Date.now()) / 1000)));
              return; // skip fresh init — restored from session above
            }
          }
        } catch {
          // ignore
        }

        const initCode = {};
        const initStatus = {};
        const initQTime = {};
        data.test.questions.forEach((q) => {
          // functionTemplates is stored as {} when a question has no
          // signature, so fall back to the stdin starter per language.
          initCode[q.id] = { ...STARTER_CODE, ...(q.functionTemplates || {}) };
          initStatus[q.id] = 'untouched';
          initQTime[q.id] = q.timeAllottedMinutes * 60;
        });
        setCodeByQuestion(initCode);
        setStatuses(initStatus);
        setQuestionTimeLeft(initQTime);
        setActiveIndex(0);
        setSubjectiveAnswers({});
        setOutput(null);

        // Student gets time based on sum of all question timeAllottedMinutes
        const totalSeconds = data.test.questions.reduce((sum, q) => sum + q.timeAllottedMinutes * 60, 0);
        const deadline = new Date(data.startedAt).getTime() + totalSeconds * 1000;
        overallTotalSecondsRef.current = totalSeconds;
        setOverallTotalSeconds(totalSeconds);
        setOverallTimeLeft(Math.max(0, Math.floor((deadline - Date.now()) / 1000)));
      })
      .catch((err) => {
        if (!cancelled) {
          if (err.message?.includes('already submitted')) {
            clearSession();
            navigate('/student/submitted');
          } else {
            setLoadError(err.message);
          }
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [testId, SESSION_KEY]);

  // Persist state to sessionStorage on every change
  useEffect(() => {
    if (!test) return;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        questionTimeLeft,
        codeByQuestion,
        statuses,
        subjectiveAnswers,
        language,
        theme,
        activeIndex,
        timedOutQuestions: [...timedOutQuestions],
        submittedQuestions: [...submittedQuestions],
      }));
    } catch {
      // quota exceeded — silently ignore
    }
  }, [questionTimeLeft, codeByQuestion, statuses, subjectiveAnswers, language, theme, activeIndex, timedOutQuestions, submittedQuestions, SESSION_KEY, test]);

  // A restored session may point at a question that is already locked
  // (submitted or timed out): move to the first question still open.
  useEffect(() => {
    if (!test) return;
    const locked = (qid) => submittedQuestions.has(qid) || timedOutQuestions.has(qid);
    const current = test.questions[activeIndex];
    if (!current || !locked(current.id)) return;
    const next = test.questions.findIndex((q) => !locked(q.id));
    if (next !== -1 && next !== activeIndex) setActiveIndex(next);
  }, [test, activeIndex, submittedQuestions, timedOutQuestions]);

  const activeQuestion = test?.questions[activeIndex];
  const activeQuestionIdRef = useRef(activeQuestion?.id);
  useEffect(() => { activeQuestionIdRef.current = activeQuestion?.id; }, [activeQuestion?.id]);

  // Single interval — never re-created on question switch. Reads the
  // current active question ID from a ref to avoid stale closures.
  useEffect(() => {
    const interval = setInterval(() => {
      setOverallTimeLeft((t) => Math.max(0, t - 1));
      const qid = activeQuestionIdRef.current;
      if (qid) {
        setQuestionTimeLeft((prev) => ({
          ...prev,
          [qid]: Math.max(0, (prev[qid] ?? 0) - 1),
        }));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // When the overall timer hits zero: show the time-up dialog and start a
  // short countdown that submits the test automatically.
  useEffect(() => {
    if (overallTimeLeft > 0 || !test || hasSubmitted) return;
    setShowTimeUp(true);
    setTimeUpCountdown((c) => (c === null ? 5 : c));
  }, [overallTimeLeft, test, hasSubmitted]);

  // Move to the next question that isn't locked (submitted / timed out).
  // `justLockedId` covers the question being submitted right now, whose
  // state update hasn't landed yet. Wraps around so out-of-order submissions
  // can still reach every remaining question; starts the final countdown
  // only when nothing is left.
  const advanceToNextQuestion = useCallback((justLockedId = null) => {
    if (!test) return;
    const locked = (qid) => qid === justLockedId || submittedQuestions.has(qid) || timedOutQuestions.has(qid);
    const find = (from, dir) => {
      for (let i = from; i >= 0 && i < test.questions.length; i += dir) {
        if (!locked(test.questions[i].id)) return i;
      }
      return -1;
    };
    let next = find(activeIndex + 1, 1);
    if (next === -1) next = find(0, 1);
    if (next !== -1) {
      setActiveIndex(next);
      setOutput(null);
    } else {
      setAutoSubmitCountdown(10);
    }
  }, [test, activeIndex, submittedQuestions, timedOutQuestions]);

  // Auto-submit a question when its time hits zero
  useEffect(() => {
    let timedOutActiveId = null;
    for (const [qid, seconds] of Object.entries(questionTimeLeft)) {
      if (seconds <= 0 && !autoSubmittedRef.current.has(qid)) {
        autoSubmittedRef.current.add(qid);
        setTimedOutQuestions((prev) => new Set([...prev, qid]));
        setStatuses((prev) => (prev[qid] === 'solved' || prev[qid] === 'timedOut' ? prev : { ...prev, [qid]: 'timedOut' }));
        const q = test?.questions.find((q) => q.id === qid);
        if (q) {
          const lang = languageRef.current;
          const codeSnap = codeByQuestionRef.current;
          if (q.type === 'SUBJECTIVE') {
            const ans = subjectiveAnswersRef.current[qid];
            if (ans) {
              studentTestsApi.submitQuestion(testId, { questionId: qid, answer: ans }).catch(() => {});
            }
          } else {
            const qCode = codeSnap[qid]?.[lang];
            if (qCode) {
              studentTestsApi.submitQuestion(testId, { questionId: qid, language: lang, code: qCode }).catch(() => {});
            }
          }
        }
        if (qid === activeQuestionIdRef.current) {
          timedOutActiveId = qid;
        }
      }
    }
    if (timedOutActiveId) {
      setTimeout(() => advanceToNextQuestion(timedOutActiveId), 300);
    }
  }, [questionTimeLeft, test, testId, advanceToNextQuestion]);

  // Block navigation away from the test. Uses the ref (set synchronously when
  // submission starts) because the state update lags behind the navigate()
  // that runs right after a successful submit.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !hasSubmittedRef.current && currentLocation.pathname !== nextLocation.pathname
  );

  // Auto-submit silently when navigation is blocked (no modal shown)
  useEffect(() => {
    if (blocker.state !== 'blocked' || hasSubmitted || submittingRef.current) return;
    (async () => {
      hasSubmittedRef.current = true;
      try { await studentTestsApi.autoSubmit(testId, buildAutoSubmitAnswers()); } catch { /* best-effort */ }
      clearSession();
      blocker.proceed();
    })();
  }, [blocker.state, hasSubmitted, testId, buildAutoSubmitAnswers]);

  useEffect(() => {
    const handler = (e) => {
      if (hasSubmittedRef.current || submittingRef.current) return;
      e.preventDefault();
      e.returnValue = '';
      // Auto-submit via fetch keepalive — reliable even as the page unloads
      try {
        studentTestsApi.autoSubmit(testId, buildAutoSubmitAnswers(), true);
      } catch { /* best-effort */ }
      clearSession();
    };
    window.addEventListener('beforeunload', handler);

    return () => {
      window.removeEventListener('beforeunload', handler);
    };
  }, [hasSubmitted, testId, buildAutoSubmitAnswers]);

  const code = activeQuestion ? codeByQuestion[activeQuestion.id]?.[language] ?? '' : '';
  const isSubjective = activeQuestion?.type === 'SUBJECTIVE';
  const subjectiveAnswer = isSubjective ? (subjectiveAnswers[activeQuestion.id] ?? '') : '';
  const questionLocked = activeQuestion
    ? timedOutQuestions.has(activeQuestion.id) || submittedQuestions.has(activeQuestion.id)
    : false;

  // Questions that can no longer be opened from the rail or the nav bar.
  const lockedIds = new Set([...submittedQuestions, ...timedOutQuestions]);
  const findUnlockedFrom = (from, dir) => {
    if (!test) return -1;
    for (let i = from; i >= 0 && i < test.questions.length; i += dir) {
      if (!lockedIds.has(test.questions[i].id)) return i;
    }
    return -1;
  };
  const prevUnlocked = findUnlockedFrom(activeIndex - 1, -1);
  const nextUnlocked = findUnlockedFrom(activeIndex + 1, 1);

  const handleSubjectiveChange = useCallback((value) => {
    if (!activeQuestion) return;
    setSubjectiveAnswers((prev) => ({ ...prev, [activeQuestion.id]: value }));
    setStatuses((prev) => (
      prev[activeQuestion.id] === 'untouched'
        ? { ...prev, [activeQuestion.id]: 'attempted' }
        : prev
    ));
  }, [activeQuestion?.id]);

  const doSubmitSubjective = async () => {
    if (!activeQuestion || questionLocked) return;
    setIsSubmittingQuestion(true);
    try {
      await studentTestsApi.submitQuestion(testId, {
        questionId: activeQuestion.id,
        answer: subjectiveAnswer,
      });
      setSubmittedQuestions((prev) => new Set(prev).add(activeQuestion.id));
      setStatuses((prev) => ({ ...prev, [activeQuestion.id]: 'solved' }));
      setOutput({ type: 'text', text: 'Answer saved. It will be graded when you submit the test.', isError: false });
      advanceToNextQuestion(activeQuestion.id);
    } catch (err) {
      setOutput({ type: 'text', text: err.message, isError: true });
    } finally {
      setIsSubmittingQuestion(false);
    }
  };

  const handleSubmitSubjective = () => {
    if (!activeQuestion || questionLocked) return;
    setShowQuestionSubmitConfirm(true);
  };

  const handleCodeChange = useCallback((value) => {
    if (!activeQuestion) return;
    setCodeByQuestion((prev) => ({
      ...prev,
      [activeQuestion.id]: { ...prev[activeQuestion.id], [language]: value },
    }));
    setStatuses((prev) => (
      prev[activeQuestion.id] === 'untouched'
        ? { ...prev, [activeQuestion.id]: 'attempted' }
        : prev
    ));
  }, [activeQuestion?.id, language]);

  const handleRun = async () => {
    if (!activeQuestion || questionLocked) return;
    setIsRunning(true);
    setOutput(null);
    try {
      const result = await studentTestsApi.runCode(testId, {
        questionId: activeQuestion.id,
        language,
        code,
      });
      if (result.mode === 'sample') {
        const allPassed = result.results.every((r) => r.passed);
        const passed = result.results.filter((r) => r.passed).length;
        setOutput({
          type: 'test-results',
          results: result.results,
          summary: `${passed}/${result.results.length} sample tests passed`,
          allPassed,
        });
      } else {
        let text = result.stdout || '(no output)';
        let isError = false;
        if (result.timedOut) {
          text = 'Time Limit Exceeded\n' + text;
          isError = true;
        }
        if (result.stderr) {
          text = result.stderr + '\n' + text;
          isError = true;
        }
        setOutput({ type: 'text', text, isError });
      }
    } catch (err) {
      setOutput({ type: 'text', text: err.message, isError: true });
    } finally {
      setIsRunning(false);
    }
  };

  const handleRunCustom = async (customInput) => {
    if (!activeQuestion || questionLocked) return;
    setIsRunning(true);
    setOutput(null);
    try {
      const result = await studentTestsApi.runCode(testId, {
        questionId: activeQuestion.id,
        language,
        code,
        customInput,
      });
      let text = result.stdout || '(no output)';
      let isError = false;
      if (result.timedOut) {
        text = 'Time Limit Exceeded\n' + text;
        isError = true;
      }
      if (result.stderr) {
        text = result.stderr + '\n' + text;
        isError = true;
      }
      setOutput({ type: 'text', text, isError });
    } catch (err) {
      setOutput({ type: 'text', text: err.message, isError: true });
    } finally {
      setIsRunning(false);
    }
  };

  const doSubmitQuestion = async () => {
    if (!activeQuestion || questionLocked) return;
    setIsSubmittingQuestion(true);
    try {
      const result = await studentTestsApi.submitQuestion(testId, {
        questionId: activeQuestion.id,
        language,
        code,
      });
      const passed = result.status === 'PASSED';
      setSubmittedQuestions((prev) => new Set(prev).add(activeQuestion.id));
      setStatuses((prev) => ({
        ...prev,
        [activeQuestion.id]: passed ? 'solved' : 'attempted',
      }));
      setOutput({
        type: 'text',
        text: `Submitted. ${result.passedCount}/${result.totalCount} test cases passed.\n${result.pointsAwarded} points awarded.`,
        isError: !passed,
      });
      advanceToNextQuestion(activeQuestion.id);
    } catch (err) {
      setOutput({ type: 'text', text: err.message, isError: true });
    } finally {
      setIsSubmittingQuestion(false);
    }
  };

  const handleSubmitQuestion = () => {
    if (!activeQuestion || questionLocked) return;
    setShowQuestionSubmitConfirm(true);
  };

  // Fullscreen / warning system
  const dismissWarning = () => {
    setShowWarning(false);
    try { document.documentElement.requestFullscreen?.(); } catch { /* ignore */ }
  };

  useEffect(() => {
    if (!test || !test.securityEnabled) return;
    try { document.documentElement.requestFullscreen?.(); } catch { /* browser may block without gesture */ }
  }, [test]);

  // Disqualification countdown — auto-submit after 10s
  useEffect(() => {
    if (!disqualified || disqualCountdown <= 0) return;
    const timer = setInterval(() => {
      setDisqualCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [disqualified, disqualCountdown]);

  useEffect(() => {
    if (!disqualified || disqualCountdown > 0) return;
    (async () => {
      try { await studentTestsApi.autoSubmit(testId, buildAutoSubmitAnswers()); } catch { /* best-effort */ }
      clearSession();
      navigate('/student/submitted');
    })();
  }, [disqualified, disqualCountdown, testId, navigate, buildAutoSubmitAnswers]);

  const handleViolation = useCallback(async () => {
    if (hasSubmittedRef.current || disqualified || showTimeUpRef.current) return;
    const now = Date.now();
    if (now - lastWarningTime.current < 3000) return;
    lastWarningTime.current = now;

    try {
      const result = await studentTestsApi.submitWarning(testId);
      setWarningInfo(result);
      setShowWarning(true);

      if (result.disqualified) {
        hasSubmittedRef.current = true;
        setDisqualified(true);
        setDisqualCountdown(10);
      }
    } catch { /* server rejected — already submitted */ }
  }, [testId, disqualified]);

  useEffect(() => {
    if (!test || !test.securityEnabled) return;
    const onFullscreenChange = () => { if (!document.fullscreenElement) handleViolation(); };
    const onVisibilityChange = () => { if (document.hidden) handleViolation(); };
    const onBlur = () => { handleViolation(); };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
    };
  }, [test, handleViolation]);

  // Block PrintScreen, dev tools, and other capture/save shortcuts
  useEffect(() => {
    if (!test || !test.securityEnabled) return;
    const handler = (e) => {
      if (hasSubmittedRef.current) return;
      if (e.key === 'PrintScreen') {
        e.preventDefault();
        handleViolation();
        return;
      }
      if (e.key === 'F12') {
        e.preventDefault();
        handleViolation();
        return;
      }
      if (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(e.key.toUpperCase())) {
        e.preventDefault();
        handleViolation();
        return;
      }
      if (e.ctrlKey && ['u', 'p', 's'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        handleViolation();
        return;
      }
      // Intercept reload shortcuts — show our own modal instead of browser's native dialog
      if (e.key === 'F5' || (e.ctrlKey && e.key.toLowerCase() === 'r') || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'r')) {
        e.preventDefault();
        e.stopPropagation();
        setShowReloadIntercept(true);
        return;
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [test, handleViolation]);

  // Block opening new tabs
  useEffect(() => {
    if (!test || !test.securityEnabled) return;
    const origOpen = window.open;
    window.open = () => { handleViolation(); return null; };
    return () => { window.open = origOpen; };
  }, [test, handleViolation]);

  const doSubmitTest = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    hasSubmittedRef.current = true;
    submitStartTime.current = Date.now();
    setSubmitProgress({ current: 0, total: 100, message: 'Submitting test…' });
    setFakeProgress(0);
    try {
      await studentTestsApi.submitTest(testId, (p) => setSubmitProgress(p));
      setFakeProgress(100);
      setSubmitProgress((p) => p ? { ...p, current: 100, total: 100, message: 'Done!' } : p);
      clearSession();
      navigate('/student/submitted');
    } catch (err) {
      submittingRef.current = false;
      hasSubmittedRef.current = false;
      setSubmitProgress(null);
      setFakeProgress(0);
      if (err.message?.includes('already been submitted')) {
        clearSession();
        navigate('/student/submitted');
      } else {
        alert(err.message);
      }
    }
  };

  // Overall-timer expiry: auto-submit unsaved answers (current-language
  // drafts) instead of finalizing only per-question submissions, mirroring
  // the leave-page/disqualification path. Falls back to plain finalize.
  const doAutoSubmitTest = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    hasSubmittedRef.current = true;
    try {
      await studentTestsApi.autoSubmit(testId, buildAutoSubmitAnswers());
    } catch {
      try { await studentTestsApi.submitTest(testId, () => {}); } catch { /* best-effort */ }
    }
    clearSession();
    navigate('/student/submitted');
  };

  // Submit the whole test 10 s after the last question is locked.
  useEffect(() => {
    if (autoSubmitCountdown === null || hasSubmitted) return;
    if (autoSubmitCountdown <= 0) {
      setAutoSubmitCountdown(null);
      doSubmitTest();
      return;
    }
    const timer = setTimeout(() => setAutoSubmitCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [autoSubmitCountdown, hasSubmitted]);

  // Forced submission when the overall timer expires. The dialog's
  // "Submit now" button skips the remaining countdown.
  useEffect(() => {
    if (timeUpCountdown === null || hasSubmitted) return;
    if (timeUpCountdown <= 0) {
      setTimeUpCountdown(null);
      setShowTimeUp(false);
      doAutoSubmitTest();
      return;
    }
    const timer = setTimeout(() => setTimeUpCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [timeUpCountdown, hasSubmitted]);

  const handleSubmitTest = () => {
    setShowSubmitConfirm(true);
  };

  if (loading) {
    return <div className="stest__loading">Loading test...</div>;
  }
  if (loadError) {
    return <div className="stest__loading stest__loading--error">{loadError}</div>;
  }
  if (!activeQuestion) {
    return <div className="stest__loading">This test has no questions yet.</div>;
  }

  return (
    <div className={`stest ${theme === 'dark' ? 'stest--dark' : 'stest--light'}`} onContextMenu={test.securityEnabled ? (e) => e.preventDefault() : undefined}>
      <TimerStrip
        testTitle={test.title}
        questionSecondsLeft={questionTimeLeft[activeQuestion.id]}
        questionTotalSeconds={activeQuestion.timeAllottedMinutes * 60}
        overallSecondsLeft={overallTimeLeft}
        overallTotalSeconds={overallTotalSeconds}
        onSubmitTest={handleSubmitTest}
      />
      {!hasSubmitted && test.securityEnabled && (
        <div className="stest__warning-banner">
          Proctored session · tab switching, screenshots or printing trigger a warning
        </div>
      )}
      {/* Local webcam self-view — no detection, nothing leaves the browser. */}
      {test?.securityEnabled && (
      <div
        ref={webcamTileRef}
        className={`stest__webcam ${webcamState !== 'on' ? 'stest__webcam--off' : ''} ${webcamDragging ? 'stest__webcam--dragging' : ''}`}
        style={webcamPos ? { left: webcamPos.x, top: webcamPos.y, right: 'auto', bottom: 'auto' } : undefined}
        onPointerDown={onWebcamPointerDown}
        onPointerMove={onWebcamPointerMove}
        onPointerUp={onWebcamPointerUp}
        onPointerCancel={onWebcamPointerUp}
        title="Drag to move the camera preview"
        aria-label="Camera preview"
      >
        <video ref={webcamRef} className="stest__webcam-video" autoPlay muted playsInline />
        {webcamState !== 'on' && (
          <span className="stest__webcam-fallback">
            {webcamState === 'off' ? 'Camera off' : 'Starting camera…'}
          </span>
        )}
      </div>
      )}
      <div className="stest__body" ref={splitBodyRef}>
        <QuestionRail
          questions={test.questions}
          activeIndex={activeIndex}
          statuses={statuses}
          lockedQuestions={lockedIds}
          onSelect={(index) => {
            if (lockedIds.has(test.questions[index].id)) return;
            setActiveIndex(index);
            setOutput(null);
          }}
        />
        {!problemCollapsed && (
          <div className="stest__problem" id="stest-problem" style={{ width: `${split}%` }}>
            <ProblemPanel question={activeQuestion} onCollapse={() => setProblemCollapsed(true)} />
          </div>
        )}
        <div
          className={`stest__split-handle${problemCollapsed ? ' stest__split-handle--collapsed' : ''}`}
          onMouseDown={problemCollapsed ? undefined : handleSplitStart}
        >
          {!problemCollapsed && <div className="stest__split-bar" />}
          {problemCollapsed && (
            <button
              type="button"
              className="stest__collapse-btn stest__collapse-btn--top"
              onClick={() => setProblemCollapsed(false)}
              aria-expanded={false}
              aria-controls="stest-problem"
              aria-label="Show question"
              title="Show question"
            >
              <ChevronsRight size={14} />
            </button>
          )}
        </div>
        <div className="stest__editor">
          {isSubjective ? (
            <div className="stest__subjective">
              <div className="stest__subjective-toolbar">
                <span className="stest__subjective-label">Your answer</span>
                <button
                  className="stest__subjective-submit"
                  onClick={handleSubmitSubjective}
                  disabled={isSubmittingQuestion || !subjectiveAnswer.trim() || questionLocked}
                >
                  {isSubmittingQuestion ? 'Submitting...' : 'Submit answer'}
                </button>
              </div>
              <textarea
                className="stest__subjective-textarea"
                value={subjectiveAnswer}
                onChange={(e) => handleSubjectiveChange(e.target.value)}
                placeholder="Write your answer here..."
                disabled={isSubmittingQuestion || questionLocked}
              />
              <div className="stest__subjective-output">
                {output && (
                  <pre className={`stest__subjective-result ${output.isError ? 'stest__subjective-result--error' : ''}`}>
                    {output.text}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <EditorPanel
              key={activeQuestion.id}
              code={code}
              onCodeChange={handleCodeChange}
              language={language}
              onLanguageChange={setLanguage}
              theme={theme}
              onRun={handleRun}
              onRunCustom={handleRunCustom}
              onSubmitQuestion={handleSubmitQuestion}
              output={output}
              isRunning={isRunning}
              isSubmitting={isSubmittingQuestion}
              functionSignature={activeQuestion.functionSignature}
              locked={questionLocked}
            />
          )}
        </div>
      </div>

      <div className="stest__nav">
        <button
          type="button"
          className="stest__nav-btn"
          onClick={() => { if (prevUnlocked !== -1) { setActiveIndex(prevUnlocked); setOutput(null); } }}
          disabled={prevUnlocked === -1}
          aria-label="Previous question"
          title="Previous question"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="stest__nav-count">{activeIndex + 1} / {test.questions.length}</span>
        {nextUnlocked !== -1 ? (
          <button
            type="button"
            className="stest__nav-btn"
            onClick={() => { setActiveIndex(nextUnlocked); setOutput(null); }}
            aria-label="Next question"
            title="Next question"
          >
            <ChevronRight size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="stest__nav-btn stest__nav-btn--finish"
            onClick={() => setShowSubmitConfirm(true)}
            aria-label="Finish and submit test"
            title="Finish and submit test"
          >
            <CheckCircle2 size={16} />
          </button>
        )}
      </div>

      {showWarning && warningInfo && (
        <div className="stest__progress-overlay ds-backdrop">
          <div className="stest__warning-modal ds-modal ds-modal--narrow">
            {disqualified ? (
              <>
                <div className="stest__warning-icon stest__warning-icon--error">
                  <ShieldAlert size={32} />
                </div>
                <h3 className="stest__warning-title stest__warning-title--error">Disqualified</h3>
                <p className="stest__warning-desc">
                  Maximum warnings exceeded. Your test is being auto-submitted.
                </p>
                <div className="stest__warning-countdown">
                  <span className="stest__warning-countdown-num">{disqualCountdown}</span>
                  <span className="stest__warning-countdown-label">seconds</span>
                </div>
                <div className="stest__progress-bar-track">
                  <div
                    className="stest__progress-bar-fill stest__progress-bar-fill--red"
                    style={{ width: `${((10 - disqualCountdown) / 10) * 100}%` }}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="stest__warning-icon">
                  <AlertTriangle size={28} />
                </div>
                <h3 className="stest__warning-title">Security Violation</h3>
                <p className="stest__warning-desc">
                  You exited fullscreen or switched tabs.
                </p>
                <div className="stest__warning-dots">
                  {Array.from({ length: warningInfo.maxWarnings }, (_, i) => (
                    <div
                      key={i}
                      className={`stest__warning-dot ${i < warningInfo.warningCount ? 'stest__warning-dot--filled' : ''}`}
                    />
                  ))}
                </div>
                <p className="stest__warning-count">
                  {warningInfo.warningCount} of {warningInfo.maxWarnings} warnings
                </p>
                <button className="stest__warning-btn" onClick={dismissWarning}>
                  Continue test
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {showReloadIntercept && !disqualified && !hasSubmitted && (
        <div className="stest__progress-overlay ds-backdrop">
          <div className="stest__warning-modal ds-modal ds-modal--narrow">
            <div className="stest__warning-icon stest__warning-icon--amber">
              <AlertTriangle size={28} />
            </div>
            <h3 className="stest__warning-title">Page Reload Blocked</h3>
            <p className="stest__warning-desc">
              Reloading will auto-submit your test. Submit manually or continue working.
            </p>
            <div className="stest__warning-actions">
              <button
                className="stest__warning-btn stest__warning-btn--submit"
                onClick={() => {
                  setShowReloadIntercept(false);
                  doSubmitTest();
                }}
              >
                Submit test
              </button>
              <button
                className="stest__warning-btn"
                onClick={() => setShowReloadIntercept(false)}
              >
                Continue test
              </button>
            </div>
          </div>
        </div>
      )}

      {showTimeUp && !hasSubmitted && (
        <div className="stest__progress-overlay ds-backdrop">
          <div className="stest__warning-modal ds-modal ds-modal--narrow">
            <div className="stest__warning-icon stest__warning-icon--error">
              <AlertTriangle size={32} />
            </div>
            <h3 className="stest__warning-title stest__warning-title--error">Time's Up</h3>
            <p className="stest__warning-desc">
              Your test duration has ended. Submitting your test in <strong>{timeUpCountdown ?? 0}</strong> second{(timeUpCountdown ?? 0) !== 1 ? 's' : ''}…
            </p>
            <button
              className="stest__warning-btn stest__warning-btn--submit"
              onClick={() => { setShowTimeUp(false); setTimeUpCountdown(null); doAutoSubmitTest(); }}
            >
              Submit now
            </button>
          </div>
        </div>
      )}

      {showQuestionSubmitConfirm && (
        <div className="stest__progress-overlay ds-backdrop">
          <div className="stest__warning-modal ds-modal ds-modal--narrow">
            <div className="stest__warning-icon">
              <Send size={24} />
            </div>
            <h3 className="stest__warning-title">Submit Question</h3>
            <p className="stest__warning-desc">
              You won't be able to edit this question after submitting. Are you sure?
            </p>
            <div className="stest__warning-actions">
              <button
                className="stest__warning-btn stest__warning-btn--submit"
                onClick={() => {
                  setShowQuestionSubmitConfirm(false);
                  if (isSubjective) doSubmitSubjective();
                  else doSubmitQuestion();
                }}
              >
                Submit
              </button>
              <button
                className="stest__warning-btn"
                onClick={() => setShowQuestionSubmitConfirm(false)}
              >
                Stay on question
              </button>
            </div>
          </div>
        </div>
      )}

      {autoSubmitCountdown !== null && (
        <div className="stest__progress-overlay ds-backdrop">
          <div className="stest__warning-modal ds-modal ds-modal--narrow">
            <div className="stest__warning-icon">
              <Send size={24} />
            </div>
            <h3 className="stest__warning-title">All questions submitted!</h3>
            <p className="stest__warning-desc">
              Your test will be submitted automatically in <strong>{autoSubmitCountdown}</strong> second{autoSubmitCountdown !== 1 ? 's' : ''}.
            </p>
            <div className="stest__warning-actions">
              <button
                className="stest__warning-btn stest__warning-btn--submit"
                onClick={() => { setAutoSubmitCountdown(null); doSubmitTest(); }}
              >
                Submit now
              </button>
            </div>
          </div>
        </div>
      )}

      {showSubmitConfirm && (
        <div className="stest__progress-overlay ds-backdrop">
          <div className="stest__warning-modal ds-modal ds-modal--narrow">
            <div className="stest__warning-icon">
              <Send size={24} />
            </div>
            <h3 className="stest__warning-title">Submit Test</h3>
            <p className="stest__warning-desc">
              Once submitted, you won't be able to change any answers. Are you sure you want to submit?
            </p>
            <div className="stest__warning-actions">
              <button
                className="stest__warning-btn stest__warning-btn--submit"
                onClick={() => { setShowSubmitConfirm(false); doSubmitTest(); }}
              >
                Submit test
              </button>
              <button
                className="stest__warning-btn"
                onClick={() => setShowSubmitConfirm(false)}
              >
                Stay on test
              </button>
            </div>
          </div>
        </div>
      )}

      {submitProgress && (
        <div className="stest__progress-overlay ds-backdrop">
          <TechUI progress={fakeProgress} message={submitProgress.message} />
        </div>
      )}
    </div>
  );
}
