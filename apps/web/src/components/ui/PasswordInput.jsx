import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import './PasswordInput.css';

// Password field with a show/hide (eye) toggle. Accepts every regular
// <input> prop; className styles the input itself, wrapperClassName the
// positioning wrapper.
export default function PasswordInput({ className = '', wrapperClassName = '', ...props }) {
  const [visible, setVisible] = useState(false);

  return (
    <span className={`pw-field ${wrapperClassName}`.trim()}>
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`pw-field__input ${className}`.trim()}
      />
      <button
        type="button"
        className="pw-field__toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  );
}
