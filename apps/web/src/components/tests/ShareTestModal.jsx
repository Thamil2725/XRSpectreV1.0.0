import { useState, useEffect } from 'react';
import { X, UserPlus, Trash2 } from 'lucide-react';
import * as adminsApi from '../../api/adminManagement';
import { listTestShares, addTestShare, updateTestShare, removeTestShare } from '../../api/adminTests';
import { useAuth } from '../../context/AuthContext';
import CustomSelect from '../ui/CustomSelect';
import './ShareTestModal.css';

const LEVEL_OPTIONS = [
  { value: 'VIEW', label: 'View only' },
  { value: 'EDIT', label: 'Can edit' },
];

const initials = (name) =>
  ((name || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()) || '?';

export default function ShareTestModal({ testId, testTitle, onClose }) {
  const { user } = useAuth();
  const [admins, setAdmins] = useState([]);
  const [shares, setShares] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [accessLevel, setAccessLevel] = useState('VIEW');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [a, s] = await Promise.all([adminsApi.listAdmins(), listTestShares(testId)]);
      setAdmins(a);
      setShares(s);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [testId]);

  const availableAdmins = admins.filter(
    (a) => a.id !== user?.id && !shares.some((s) => s.userId === a.id),
  );

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setError('');
    try {
      await addTestShare(testId, { userId: selectedUserId, accessLevel });
      setSelectedUserId('');
      setAccessLevel('VIEW');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLevelChange = async (share, level) => {
    setError('');
    try {
      await updateTestShare(testId, share.id, { accessLevel: level });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemove = async (share) => {
    if (!window.confirm(`Revoke access for ${share.name}?`)) return;
    setError('');
    try {
      await removeTestShare(testId, share.id);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="stm-overlay ds-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="stm-modal ds-modal">
        <div className="stm-header ds-modal-header">
          <h3 className="ds-modal-title">Share test access</h3>
          <button className="stm-close ds-modal-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <p className="stm-subtitle ds-subtitle">{testTitle}</p>
        <p className="stm-hint ds-hint">Default access is view-only. Grant edit access to let another admin modify the test.</p>

        {error && <div className="stm-error ds-alert ds-alert--danger">{error}</div>}

        <form className="stm-add" onSubmit={handleAdd}>
          <CustomSelect
            className="stm-select"
            placeholder="Select admin…"
            options={availableAdmins.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))}
            value={selectedUserId}
            onChange={setSelectedUserId}
          />
          <CustomSelect
            className="stm-select stm-select--sm"
            options={LEVEL_OPTIONS}
            value={accessLevel}
            onChange={setAccessLevel}
          />
          <button type="submit" className="stm-btn ds-btn ds-btn--primary" disabled={!selectedUserId}>
            <UserPlus size={14} /> Share
          </button>
        </form>

        {loading ? (
          <p className="stm-loading ds-hint">Loading…</p>
        ) : shares.length === 0 ? (
          <p className="stm-empty ds-hint">Not shared with anyone yet.</p>
        ) : (
          <ul className="stm-list">
            {shares.map((s) => (
              <li key={s.id} className="stm-item ds-card">
                <span className="stm-avatar" aria-hidden="true">{initials(s.name)}</span>
                <div className="stm-item-info">
                  <span className="stm-item-name">{s.name}</span>
                  <span className="stm-item-email">{s.email}</span>
                </div>
                <div className="stm-item-actions">
                  <CustomSelect
                    className="stm-select stm-select--sm"
                    options={LEVEL_OPTIONS}
                    value={s.accessLevel}
                    onChange={(level) => handleLevelChange(s, level)}
                  />
                  <button className="stm-remove ds-btn ds-btn--icon" onClick={() => handleRemove(s)} aria-label="Revoke access" title="Revoke access">
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
