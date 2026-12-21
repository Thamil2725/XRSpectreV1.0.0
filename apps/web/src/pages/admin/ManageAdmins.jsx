import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ShieldPlus, Trash2, AlertCircle, UserPlus, Crown } from 'lucide-react';
import * as adminsApi from '../../api/adminManagement';
import { formatDate } from '../../utils/dateFormat';
import PasswordInput from '../../components/ui/PasswordInput';
import './ManageAdmins.css';

// e.g. "18-Dec-2026, 7:33 PM" (seconds dropped so the column scans cleanly)
function formatLastSeen(value) {
  const d = new Date(value);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${formatDate(value)}, ${time}`;
}

export default function ManageAdmins() {
  const { user } = useAuth();
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const loadAdmins = () => {
    setLoading(true);
    setError('');
    adminsApi.listAdmins()
      .then(setAdmins)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAdmins();
    const iv = setInterval(loadAdmins, 30000);
    return () => clearInterval(iv);
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      await adminsApi.createAdmin(form);
      setForm({ name: '', email: '', password: '' });
      setShowForm(false);
      loadAdmins();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (adminId, name) => {
    if (!window.confirm(`Remove "${name}" from the admin team?`)) return;
    setDeleting(adminId);
    setError('');
    try {
      await adminsApi.deleteAdmin(adminId);
      loadAdmins();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="madmins ds-page">
      <div className="madmins__header ds-page-header">
        <h1 className="madmins__title ds-title"><ShieldPlus size={18} /> Admins</h1>
        <div className="ds-actions">
          <button className="madmins__btn madmins__btn--primary ds-btn ds-btn--primary" onClick={() => setShowForm((v) => !v)}>
            <UserPlus size={14} /> {showForm ? 'Cancel' : 'New admin'}
          </button>
        </div>
      </div>

      {error && <div className="madmins__banner madmins__banner--error ds-alert ds-alert--danger"><AlertCircle size={14} /> {error}</div>}

      {showForm && (
        <form className="madmins__form ds-card" onSubmit={handleCreate}>
          <h3 className="madmins__form-title ds-card-title">Add admin</h3>
          <div className="madmins__form-row">
            <input className="madmins__input ds-input" placeholder="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="madmins__input ds-input" type="email" placeholder="Email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <PasswordInput className="ds-input" placeholder="Password (min 8 chars)" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <button type="submit" className="madmins__btn madmins__btn--primary ds-btn ds-btn--primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="madmins__loading ds-muted">Loading admins...</p>
      ) : admins.length === 0 ? (
        <div className="madmins__empty ds-empty">No admins found.</div>
      ) : (
        <div className="madmins__list">
          <div className="madmins__row madmins__row--head">
            <span>Admin</span>
            <span>Status</span>
            <span>Last seen</span>
            <span>Joined</span>
            <span>Actions</span>
          </div>
          {admins.map((a) => (
            <div key={a.id} className="madmins__row">
              <span className="madmins__admin">
                <span className="madmins__avatar">{a.name?.charAt(0)?.toUpperCase() || '?'}</span>
                <span className="madmins__info">
                  <span className="madmins__name">{a.name}</span>
                  <span className="madmins__email">{a.email}</span>
                </span>
              </span>
              <span>
                <span className={`ds-badge ${a.online ? 'ds-badge--success' : 'ds-badge--danger'}`}>
                  {a.online ? 'Online' : 'Offline'}
                </span>
              </span>
              <span className="madmins__lastseen">{a.lastSeenAt ? formatLastSeen(a.lastSeenAt) : 'Never'}</span>
              <span className="madmins__date">{formatDate(a.createdAt)}</span>
              <span className="madmins__actions">
                {a.isSuperAdmin && <span className="madmins__super-badge ds-badge ds-badge--accent" title="Super admin"><Crown size={14} /></span>}
                {user?.isSuperAdmin && user?.id !== a.id && !a.isSuperAdmin && (
                  <button
                    className="madmins__delete-btn ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"
                    onClick={() => handleDelete(a.id, a.name)}
                    disabled={deleting === a.id}
                    title="Remove admin"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
                {!a.isSuperAdmin && !(user?.isSuperAdmin && user?.id !== a.id) && (
                  <span className="ds-muted" title="No actions available">—</span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
