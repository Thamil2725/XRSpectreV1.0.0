import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Trash2, AlertCircle, UserPlus, Eye } from 'lucide-react';
import * as mentorsApi from '../../api/mentorManagement';
import { formatDate } from '../../utils/dateFormat';
import PasswordInput from '../../components/ui/PasswordInput';
import './ManageMentors.css';

const EMPTY_FORM = { name: '', email: '', password: '' };

export default function ManageMentors() {
  const navigate = useNavigate();
  const [mentors, setMentors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadAll = () => {
    setLoading(true);
    setError('');
    mentorsApi.listMentors()
      .then(setMentors)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadAll(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      await mentorsApi.createMentor(form);
      setForm(EMPTY_FORM);
      setShowForm(false);
      loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (mentorId, name) => {
    if (!window.confirm(`Remove mentor "${name}"?`)) return;
    setDeleting(mentorId);
    setError('');
    try {
      await mentorsApi.deleteMentor(mentorId);
      loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="mmentors ds-page">
      <div className="mmentors__header ds-page-header">
        <h1 className="mmentors__title ds-title"><Users size={18} /> Mentors</h1>
        <div className="ds-actions">
          <button
            className="mmentors__btn mmentors__btn--primary ds-btn ds-btn--primary"
            onClick={() => { setForm(EMPTY_FORM); setError(''); setShowForm((v) => !v); }}
          >
            <UserPlus size={14} /> {showForm ? 'Cancel' : 'New mentor'}
          </button>
        </div>
      </div>

      {error && <div className="mmentors__banner mmentors__banner--error ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>}

      {showForm && (
        <form className="mmentors__form ds-card" onSubmit={handleCreate}>
          <h3 className="mmentors__form-title ds-card-title">Add mentor</h3>
          <div className="mmentors__form-row">
            <input className="mmentors__input ds-input" placeholder="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="mmentors__input ds-input" type="email" placeholder="Email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <PasswordInput className="ds-input" placeholder="Password (min 8 chars)" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <button type="submit" className="mmentors__btn mmentors__btn--primary ds-btn ds-btn--primary" disabled={creating}>
              {creating ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="mmentors__loading ds-muted">Loading mentors…</p>
      ) : mentors.length === 0 ? (
        <div className="mmentors__empty ds-empty">No mentors yet.</div>
      ) : (
        <div className="mmentors__list">
          <div className="mmentors__row mmentors__row--head">
            <span>Mentor</span>
            <span>Status</span>
            <span>Date joined</span>
            <span>Actions</span>
          </div>
          {mentors.map((m) => (
            <div key={m.id} className="mmentors__row">
              <span className="mmentors__mentor">
                <span className="mmentors__avatar">{m.name?.charAt(0)?.toUpperCase() || '?'}</span>
                <span className="mmentors__info">
                  <span className="mmentors__name">{m.name}</span>
                  <span className="mmentors__email">{m.email}</span>
                </span>
              </span>
              <span>
                <span className={`ds-badge ${m.active ? 'ds-badge--success' : 'ds-badge--neutral'}`}>
                  {m.active ? 'Under contract' : 'No active contract'}
                </span>
              </span>
              <span className="mmentors__joined">{m.createdAt ? formatDate(m.createdAt) : '—'}</span>
              <span className="mmentors__actions">
                <button
                  className="mmentors__view-btn ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"
                  onClick={() => navigate(`/admin/mentors/${m.id}`)}
                  title="View mentor details"
                  aria-label={`View ${m.name}`}
                >
                  <Eye size={14} />
                </button>
                <button
                  className="mmentors__delete-btn ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"
                  onClick={() => handleDelete(m.id, m.name)}
                  disabled={deleting === m.id}
                  title="Remove mentor"
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
