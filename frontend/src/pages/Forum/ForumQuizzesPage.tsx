import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../hooks';
import api from '../../services/api';

interface QuizQuestion {
  prompt: string;
  options: string[];
  correctAnswerIndex?: number;
}

interface QuizAttempt {
  studentId: string;
  score: number;
  totalQuestions: number;
  submittedAt: string;
}

interface ForumQuiz {
  _id: string;
  topic: string;
  questions: QuizQuestion[];
  status?: 'draft' | 'published';
  createdAt: string;
  publishedAt?: string | null;
  attempted?: boolean;
  score?: number | null;
  totalQuestions?: number;
  attempts?: QuizAttempt[];
}

const apiErrorMessage = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (error as { response?: { data?: { message?: string; error?: string } } }).response;
    if (response?.data?.message || response?.data?.error) {
      return response.data.message || response.data.error || 'The request failed.';
    }
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) {
      return message;
    }
  }
  return 'The request failed. Please try again.';
};

const ForumQuizzesPage: React.FC = () => {
  const { user } = useAppSelector((state) => state.auth);
  const isStaff = user?.role === 'staff';
  const [quizzes, setQuizzes] = useState<ForumQuiz[]>([]);
  const [topic, setTopic] = useState('');
  const [draft, setDraft] = useState<ForumQuiz | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<ForumQuiz | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadQuizzes = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const response = await api.get<ForumQuiz[]>('/forum/quizzes');
      setQuizzes(response.data);
    } catch (loadError) {
      setError(apiErrorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuizzes();
  }, [loadQuizzes]);

  const handleGenerateQuiz = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!topic.trim()) {
      setError('Enter a topic for the quiz.');
      return;
    }

    setIsGenerating(true);
    setError('');
    setNotice('');
    try {
      const response = await api.post<ForumQuiz>(
        '/forum/quizzes/generate',
        { topic: topic.trim() },
        { timeout: 65_000 }
      );
      setDraft(response.data);
      setTopic('');
    } catch (generationError) {
      setError(apiErrorMessage(generationError));
    } finally {
      setIsGenerating(false);
    }
  };

  const updateQuestion = (questionIndex: number, update: Partial<QuizQuestion>) => {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        questions: current.questions.map((question, index) =>
          index === questionIndex ? { ...question, ...update } : question
        )
      };
    });
  };

  const saveDraft = async (publish: boolean) => {
    if (!draft) return;

    setIsSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await api.put<ForumQuiz>(`/forum/quizzes/${draft._id}`, {
        questions: draft.questions
      });

      if (publish) {
        await api.post(`/forum/quizzes/${draft._id}/publish`);
        setDraft(null);
        setNotice('Quiz published for students connected to your teacher account.');
        await loadQuizzes();
      } else {
        setDraft(saved.data);
        setNotice('Draft saved.');
      }
    } catch (saveError) {
      setError(apiErrorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const startQuiz = (quiz: ForumQuiz) => {
    setActiveQuiz(quiz);
    setSelectedAnswers(Array(quiz.questions.length).fill(-1));
    setError('');
    setNotice('');
  };

  const selectAnswer = (questionIndex: number, optionIndex: number) => {
    setSelectedAnswers((current) =>
      current.map((answer, index) => (index === questionIndex ? optionIndex : answer))
    );
  };

  const submitAttempt = async () => {
    if (!activeQuiz || selectedAnswers.some((answer) => answer < 0)) {
      setError('Choose an answer for every question before submitting.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      const response = await api.post<{ score: number; totalQuestions: number }>(
        `/forum/quizzes/${activeQuiz._id}/attempt`,
        { answers: selectedAnswers }
      );
      setActiveQuiz(null);
      setNotice(`Your score: ${response.data.score}/${response.data.totalQuestions}.`);
      await loadQuizzes();
    } catch (submitError) {
      setError(apiErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto p-4">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Forum Quizzes</h1>
          <p className="mt-1 text-sm text-gray-600">
            {isStaff
              ? 'Create a quiz for students connected to your teacher account.'
              : 'Take quizzes published by teachers you are connected to.'}
          </p>
        </div>
        <Link
          to="/dashboard/forum"
          className="inline-flex items-center justify-center rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Back to Forum
        </Link>
      </div>

      {error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
      {notice && <p className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-700" role="status">{notice}</p>}

      {isStaff ? (
        <div className="space-y-6">
          {!draft && (
            <form onSubmit={handleGenerateQuiz} className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold text-gray-900">Create an AI Quiz</h2>
              <p className="mt-1 text-sm text-gray-600">
                The topic is sent to Gemini to generate 10 multiple-choice questions. Review and edit every question before publishing.
              </p>
              <label className="mt-4 block text-sm font-medium text-gray-700" htmlFor="quiz-topic">
                Topic
              </label>
              <input
                id="quiz-topic"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                placeholder="For example: Photosynthesis"
                value={topic}
                maxLength={200}
                onChange={(event) => setTopic(event.target.value)}
              />
              <button
                type="submit"
                className="mt-4 rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white hover:bg-violet-600 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={isGenerating || !topic.trim()}
              >
                {isGenerating ? 'Generating questions...' : 'Generate 10 Questions'}
              </button>
            </form>
          )}

          {draft && (
            <section className="rounded-lg border border-violet-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold text-gray-900">Review quiz: {draft.topic}</h2>
              <p className="mt-1 text-sm text-gray-600">
                Edit the questions, options, or correct answer. Students will not see this draft until you publish it.
              </p>
              <div className="mt-5 space-y-5">
                {draft.questions.map((question, questionIndex) => (
                  <fieldset key={questionIndex} className="rounded-md border border-gray-200 p-4">
                    <legend className="px-1 text-sm font-semibold text-gray-800">
                      Question {questionIndex + 1}
                    </legend>
                    <label className="sr-only" htmlFor={`question-${questionIndex}`}>
                      Question {questionIndex + 1} text
                    </label>
                    <textarea
                      id={`question-${questionIndex}`}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                      value={question.prompt}
                      maxLength={500}
                      rows={2}
                      onChange={(event) => updateQuestion(questionIndex, { prompt: event.target.value })}
                    />
                    <div className="mt-3 space-y-2">
                      {question.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-answer-${questionIndex}`}
                            aria-label={`Mark option ${optionIndex + 1} as correct for question ${questionIndex + 1}`}
                            checked={question.correctAnswerIndex === optionIndex}
                            onChange={() => updateQuestion(questionIndex, { correctAnswerIndex: optionIndex })}
                          />
                          <input
                            className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
                            aria-label={`Option ${optionIndex + 1} for question ${questionIndex + 1}`}
                            value={option}
                            maxLength={300}
                            onChange={(event) => {
                              const options = [...question.options];
                              options[optionIndex] = event.target.value;
                              updateQuestion(questionIndex, { options });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-gray-500">Select the radio button beside the correct option.</p>
                  </fieldset>
                ))}
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  onClick={() => saveDraft(false)}
                  disabled={isSaving}
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                  onClick={() => saveDraft(true)}
                  disabled={isSaving}
                >
                  {isSaving ? 'Saving...' : 'Publish to Connected Students'}
                </button>
                <button
                  type="button"
                  className="rounded-md px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100"
                  onClick={() => setDraft(null)}
                  disabled={isSaving}
                >
                  Discard Draft
                </button>
              </div>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-xl font-semibold text-gray-900">Your Quizzes and Results</h2>
            {isLoading ? (
              <p className="text-sm text-gray-600">Loading quizzes...</p>
            ) : quizzes.length === 0 ? (
              <p className="text-sm text-gray-600">You haven’t published any quizzes yet.</p>
            ) : (
              <div className="space-y-4">
                {quizzes.map((quiz) => (
                  <article key={quiz._id} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-lg font-semibold text-gray-900">{quiz.topic}</h3>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase ${
                        quiz.status === 'published' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {quiz.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-gray-600">
                      {quiz.attempts?.length || 0} student attempt(s)
                    </p>
                    {quiz.attempts && quiz.attempts.length > 0 && (
                      <div className="mt-4 overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
                          <thead>
                            <tr>
                              <th className="px-3 py-2 font-semibold text-gray-700">Student ID</th>
                              <th className="px-3 py-2 font-semibold text-gray-700">Score</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {quiz.attempts.map((attempt, index) => (
                              <tr key={`${attempt.studentId}-${index}`}>
                                <td className="px-3 py-2 text-gray-700">{attempt.studentId}</td>
                                <td className="px-3 py-2 text-gray-700">
                                  {attempt.score}/{attempt.totalQuestions}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {activeQuiz ? (
            <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold text-gray-900">{activeQuiz.topic}</h2>
              <p className="mt-1 text-sm text-gray-600">One attempt only. Your score appears after submission.</p>
              <div className="mt-5 space-y-5">
                {activeQuiz.questions.map((question, questionIndex) => (
                  <fieldset key={questionIndex} className="rounded-md border border-gray-200 p-4">
                    <legend className="px-1 text-sm font-semibold text-gray-800">
                      {questionIndex + 1}. {question.prompt}
                    </legend>
                    <div className="mt-2 space-y-2">
                      {question.options.map((option, optionIndex) => (
                        <label key={optionIndex} className="flex items-center gap-2 rounded-md p-2 hover:bg-gray-50">
                          <input
                            type="radio"
                            name={`student-answer-${questionIndex}`}
                            checked={selectedAnswers[questionIndex] === optionIndex}
                            onChange={() => selectAnswer(questionIndex, optionIndex)}
                          />
                          <span className="text-sm text-gray-700">{option}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              <div className="mt-5 flex gap-3">
                <button
                  type="button"
                  className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-50"
                  onClick={submitAttempt}
                  disabled={isSubmitting || selectedAnswers.some((answer) => answer < 0)}
                >
                  {isSubmitting ? 'Submitting...' : 'Submit Answers'}
                </button>
                <button
                  type="button"
                  className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  onClick={() => setActiveQuiz(null)}
                  disabled={isSubmitting}
                >
                  Back to Quizzes
                </button>
              </div>
            </section>
          ) : isLoading ? (
            <p className="text-sm text-gray-600">Loading quizzes...</p>
          ) : quizzes.length === 0 ? (
            <p className="rounded-lg border border-gray-200 bg-white p-5 text-sm text-gray-600">
              No quizzes are available yet. Ask a connected teacher to publish one.
            </p>
          ) : (
            <div className="space-y-4">
              {quizzes.map((quiz) => (
                <article key={quiz._id} className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-semibold text-gray-900">{quiz.topic}</h2>
                  {quiz.attempted ? (
                    <p className="mt-2 text-sm font-medium text-emerald-700">
                      Completed — score {quiz.score}/{quiz.totalQuestions}
                    </p>
                  ) : (
                    <button
                      type="button"
                      className="mt-3 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-600"
                      onClick={() => startQuiz(quiz)}
                    >
                      Take Quiz
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ForumQuizzesPage;
