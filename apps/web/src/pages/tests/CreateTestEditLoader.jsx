import { useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { wizardPath } from '../../utils/wizardNav';
import { useTestDraft } from '../../context/TestDraftContext';
import { useTestsApi } from '../../api/tests';

export default function CreateTestEditLoader() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { updateDraft } = useTestDraft();
  const testsApi = useTestsApi();

  useEffect(() => {
    if (!testId) { navigate(wizardPath(location.pathname, '/create'), { replace: true }); return; }
    testsApi.getTestDetails(testId)
      .then((data) => {
        updateDraft({
          testId: data.id,
          title: data.title,
          institutionIds: data.institutions.map((i) => i.id),
          departmentIds: data.departments.map((d) => d.id),
          batchIds: data.batches.map((b) => b.id),
          smartBatchId: data.smartBatchId || null,
          questionSource: data.questionSource || 'manual',
          selectedPoolIds: data.selectedPoolIds || [],
          questionsPerStudent: data.questionsPerStudent || 5,
          selectedCategoryIds: data.selectedCategoryIds || [],
          selectedQuestionIds: data.selectedQuestionIds || [],
          questionsPerCategory: data.questionsPerCategory || [],
          questions: data.questions || [],
          startTime: data.startTime || '',
          endTime: data.endTime || '',
        });
        if (data.displayStatus === 'ACTIVE') {
          navigate(wizardPath(location.pathname, '/tests'), { replace: true });
        } else if (data.startTime && data.endTime) {
          navigate(wizardPath(location.pathname, '/create/summary'), { replace: true });
        } else if (data.selectedPoolIds?.length > 0 || data.questionsPerCategory?.length > 0 || (data.questions && data.questions.length > 0)) {
          navigate(wizardPath(location.pathname, '/create/questions'), { replace: true });
        } else {
          navigate(wizardPath(location.pathname, '/create'), { replace: true });
        }
      })
      .catch(() => navigate(wizardPath(location.pathname, '/create'), { replace: true }));
  }, [testId]);

  return (
    <div className="ds-page">
      <div className="ds-empty">
        <span className="spinner" aria-hidden="true" />
        <span className="ds-empty-text">Loading test…</span>
      </div>
    </div>
  );
}
