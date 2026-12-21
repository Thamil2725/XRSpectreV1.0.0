import { Check } from 'lucide-react';
import './QuestionRail.css';

export default function QuestionRail({ questions, activeIndex, statuses, onSelect, lockedQuestions }) {
  return (
    <nav className="qrail" aria-label="Question navigation">
      <div className="qrail__list">
        {questions.map((q, i) => {
          const status = statuses[q.id] || 'untouched';
          const locked = lockedQuestions?.has(q.id) ?? false;
          return (
            <button
              key={q.id}
              disabled={locked}
              className={`qrail__item qrail__item--${status} ${i === activeIndex ? 'qrail__item--active' : ''} ${locked ? 'qrail__item--locked' : ''}`}
              onClick={() => onSelect(i)}
              aria-current={i === activeIndex}
              aria-label={`Question ${i + 1}: ${q.title} (${locked ? 'submitted' : status})`}
              title={`${i + 1}. ${q.title}${q.category ? ` (${q.category})` : ''} — ${locked ? 'submitted' : status}`}
            >
              <span className="qrail__num">{i + 1}</span>
              {locked && (
                <span className="qrail__tick" aria-hidden="true">
                  <Check size={9} strokeWidth={3.5} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
