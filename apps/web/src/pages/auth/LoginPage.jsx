import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Eye, EyeOff } from 'lucide-react';
import './AuthPages.css';
import BrandMark from '../../components/ui/BrandMark';
import ThemeToggle from '../../components/ui/ThemeToggle';
import { homeFor } from '../../utils/roleHome';

export default function LoginPage() {
  const navigate = useNavigate();
  const { user, loading: restoringSession, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPw, setShowPw] = useState(false);

  if (restoringSession) return null;
  if (user && !submitting) return <Navigate to={homeFor(user.role)} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const signedIn = await login({ email, password });
      navigate(homeFor(signedIn.role));
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth auth--login">
      <form className="auth__card" onSubmit={handleSubmit}>
        <ThemeToggle className="auth__theme" />
        <div className="auth__brand">
          <span className="auth__logo"><BrandMark size={18} /></span>
          <h1 className="auth__title">XRSpectre</h1>
        </div>
        <p className="auth__tagline">Deconstruct your code down to silicon</p>
        <p className="auth__subtitle">Access your tests or your admin dashboard.</p>

        {error && <div className="auth__error" role="alert">{error}</div>}

        <label className="auth__label" htmlFor="login-email">Email</label>
        <input
          id="login-email"
          className="auth__input"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />

        <label className="auth__label" htmlFor="login-password">Password</label>
        <div className="auth__pw">
          <input
            id="login-password"
            className="auth__input"
            type={showPw ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
          <button
            type="button"
            className="auth__pw-toggle"
            onClick={() => setShowPw((v) => !v)}
            aria-label={showPw ? 'Hide password' : 'Show password'}
            aria-pressed={showPw}
          >
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        <button className="auth__submit" type="submit" disabled={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>

        <p className="auth__switch">
          Don&apos;t have an account? <Link to="/signup/student">Sign up as student</Link>.
        </p>
      </form>
    </div>
  );
}
