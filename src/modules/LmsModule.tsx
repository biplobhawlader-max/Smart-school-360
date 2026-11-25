import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { StudentDiaryBehaviorPanel } from '../components/StudentDiaryBehaviorPanel';
import { useSchool } from '../context/SchoolContext';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  formatBDDate,
  getTodayISO,
  toBnDigits,
} from '../lib/utils';
import { LmsResource, QuizQuestion } from '../types';

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LmsModule: React.FC = () => {
  const {
    data,
    language,
    profile,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
    effectiveRole,
  } = useSchool();

  const [mainTab, setMainTab] = useState<'resources' | 'scores' | 'diary'>('resources');
  const [filterType, setFilterType] = useState<'All' | LmsResource['resourceType']>('All');
  const [classFilter, setClassFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);

  // Active timed MCQ Quiz Runner state
  const [activeQuiz, setActiveQuiz] = useState<LmsResource | null>(null);
  const [quizStudentId, setQuizStudentId] = useState<string>('');
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(600);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Scoreboard filters
  const [scoreQuizFilter, setScoreQuizFilter] = useState<string>('All');

  // Create resource / manual + AI MCQ quiz state
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [form, setForm] = useState({
    title: '',
    resourceType: 'Quiz' as LmsResource['resourceType'],
    className: 'Class 9',
    subjectName: 'পদার্থবিজ্ঞান (Physics)',
    teacherName: data.staff[1]?.nameBn || data.staff[0]?.nameBn || 'ফারজানা আক্তার চৌধুরী',
    description: '',
    dueDate: getTodayISO(),
    durationMinutes: 10,
    passPercent: 40,
    aiTopic: '',
  });
  const [draftQuestions, setDraftQuestions] = useState<QuizQuestion[]>([]);
  const [newQ, setNewQ] = useState({
    question: '',
    opt0: '',
    opt1: '',
    opt2: '',
    opt3: '',
    correctIndex: 0,
    explanation: '',
  });

  const canCreate = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(
    effectiveRole
  );
  const isAdmin = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  // Live countdown timer when taking an active MCQ quiz
  useEffect(() => {
    if (!activeQuiz || quizSubmitted) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeQuiz, quizSubmitted]);

  // Auto-submit if countdown reaches 0
  useEffect(() => {
    if (activeQuiz && !quizSubmitted && remainingSeconds === 0 && elapsedSeconds > 0) {
      void handleSubmitQuizAttempt();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingSeconds]);

  const filtered = useMemo(
    () =>
      data.lmsResources.filter((item) => {
        if (filterType !== 'All' && item.resourceType !== filterType) return false;
        if (classFilter !== 'All' && item.className !== classFilter) return false;
        return true;
      }),
    [data.lmsResources, filterType, classFilter]
  );

  const quizList = useMemo(
    () => data.lmsResources.filter((r) => r.resourceType === 'Quiz'),
    [data.lmsResources]
  );

  const filteredAttempts = useMemo(() => {
    return data.quizAttempts
      .filter((a) => {
        if (scoreQuizFilter !== 'All' && a.quizId !== scoreQuizFilter) return false;
        if (classFilter !== 'All' && a.className !== classFilter) return false;
        return true;
      })
      .sort((a, b) => b.percentage - a.percentage || (b.submittedDate || '').localeCompare(a.submittedDate || ''));
  }, [data.quizAttempts, scoreQuizFilter, classFilter]);

  const scoreStats = useMemo(() => {
    const total = filteredAttempts.length;
    if (total === 0) {
      return { total: 0, avgPct: 0, passRate: 0, highestPct: 0 };
    }
    const avgPct = Math.round(
      filteredAttempts.reduce((s, a) => s + a.percentage, 0) / total
    );
    const passed = filteredAttempts.filter((a) => a.passed).length;
    const passRate = Math.round((passed / total) * 100);
    const highestPct = Math.max(...filteredAttempts.map((a) => a.percentage));
    return { total, avgPct, passRate, highestPct };
  }, [filteredAttempts]);

  const handleAddManualQuestion = () => {
    if (!newQ.question.trim() || !newQ.opt0.trim() || !newQ.opt1.trim()) {
      pushToast({
        title:
          language === 'bn'
            ? 'প্রশ্ন এবং অন্তত ২টি অপশন লিখুন'
            : 'Enter a question and at least 2 options',
        type: 'warning',
      });
      return;
    }
    const opts = [newQ.opt0, newQ.opt1, newQ.opt2, newQ.opt3]
      .map((s) => s.trim())
      .filter(Boolean);
    const safeIdx = Math.min(newQ.correctIndex, opts.length - 1);
    setDraftQuestions((prev) => [
      ...prev,
      {
        question: newQ.question.trim(),
        options: opts,
        correctIndex: safeIdx,
        explanation: newQ.explanation.trim() || undefined,
      },
    ]);
    setNewQ({
      question: '',
      opt0: '',
      opt1: '',
      opt2: '',
      opt3: '',
      correctIndex: 0,
      explanation: '',
    });
  };

  const handleGenerateAiQuestions = async () => {
    if (!form.aiTopic.trim()) {
      pushToast({
        title: language === 'bn' ? 'এআই-এর জন্য একটি টপিক লিখুন' : 'Enter a topic for AI MCQs',
        type: 'warning',
      });
      return;
    }
    setGeneratingQuiz(true);
    try {
      const res = await fetch('/api/ai/generate-mcq', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: form.subjectName,
          className: form.className,
          topic: form.aiTopic,
          count: 4,
          language,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'AI MCQ generation failed');
      const incoming = Array.isArray(json.questions) ? (json.questions as QuizQuestion[]) : [];
      setDraftQuestions((prev) => [...prev, ...incoming].slice(0, 30));
      pushToast({
        title:
          language === 'bn'
            ? `${toBnDigits(incoming.length)}টি এআই MCQ প্রশ্ন যুক্ত হয়েছে`
            : `Added ${incoming.length} AI MCQ questions`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'এআই কুইজ জেনারেশন ত্রুটি' : 'AI Quiz Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.resourceType === 'Quiz' && draftQuestions.length === 0) {
      pushToast({
        title:
          language === 'bn'
            ? 'কুইজের জন্য অন্তত ১টি MCQ প্রশ্ন যুক্ত করুন'
            : 'Add at least 1 MCQ question before publishing',
        type: 'warning',
      });
      return;
    }

    try {
      await createRecord('lms_resources', {
        title: form.title.trim().slice(0, 200),
        resourceType: form.resourceType,
        className: form.className,
        subjectName: form.subjectName.trim().slice(0, 100),
        teacherName: (form.teacherName || profile?.displayName || 'Teacher').slice(0, 120),
        description: form.description.trim().slice(0, 1500),
        dueDate: form.dueDate,
        submissionStatus: 'Open',
        ...(form.resourceType === 'Quiz'
          ? {
              quizQuestions: draftQuestions.slice(0, 30),
              durationMinutes: Math.max(1, Math.min(180, Math.round(form.durationMinutes || 10))),
              passPercent: Math.max(0, Math.min(100, Math.round(form.passPercent || 40))),
            }
          : {}),
      });
      await logAudit(
        'PUBLISH_LMS_RESOURCE',
        'LMS',
        `Published ${form.resourceType}: ${form.title.trim()} (${form.className})`
      );
      pushToast({
        title:
          language === 'bn'
            ? 'নতুন ডিজিটাল উপকরণ / কুইজ প্রকাশিত হয়েছে'
            : 'LMS resource published',
        type: 'success',
      });
      setModalOpen(false);
      setDraftQuestions([]);
      setForm((prev) => ({ ...prev, title: '', description: '', aiTopic: '' }));
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const openQuizRunner = (item: LmsResource) => {
    const durationSec = Math.max(1, item.durationMinutes || 10) * 60;
    const classMatchStudent = data.students.find(
      (s) => s.status === 'Active' && s.className === item.className
    );
    setActiveQuiz(item);
    setQuizStudentId(classMatchStudent?.id || data.students[0]?.id || '');
    setAnswers({});
    setQuizSubmitted(false);
    setRemainingSeconds(durationSec);
    setElapsedSeconds(0);
  };

  const handleSubmitQuizAttempt = async () => {
    if (!activeQuiz || quizSubmitted || savingAttempt) return;
    const questions = activeQuiz.quizQuestions || [];
    if (questions.length === 0) return;

    const correctCount = questions.filter((q, idx) => answers[idx] === q.correctIndex).length;
    const pct = Math.round((correctCount / questions.length) * 100);
    const passThreshold = activeQuiz.passPercent ?? 40;
    const passed = pct >= passThreshold;

    const selectedStudent = data.students.find((s) => s.id === quizStudentId);
    const studentDisplayName = selectedStudent
      ? language === 'bn'
        ? selectedStudent.nameBn
        : selectedStudent.nameEn
      : profile?.displayName || 'Student';

    const answersSummary = questions
      .map((q, idx) => `Q${idx + 1}:${answers[idx] === q.correctIndex ? '✓' : '✗'}`)
      .join(' ')
      .slice(0, 500);

    setSavingAttempt(true);
    try {
      await createRecord('quiz_attempts', {
        quizId: activeQuiz.id,
        quizTitle: activeQuiz.title.slice(0, 200),
        className: activeQuiz.className.slice(0, 50),
        subjectName: activeQuiz.subjectName.slice(0, 100),
        studentId: selectedStudent?.id || '',
        studentName: studentDisplayName.slice(0, 120),
        studentCode: selectedStudent?.studentCode || '',
        score: correctCount,
        totalQuestions: questions.length,
        percentage: pct,
        passed,
        timeSpentSeconds: Math.min(18000, Math.max(0, elapsedSeconds)),
        submittedDate: getTodayISO(),
        answersSummary,
      });
      await logAudit(
        'SUBMIT_MCQ_QUIZ',
        'LMS',
        `${studentDisplayName} scored ${correctCount}/${questions.length} (${pct}%) on "${activeQuiz.title}"`
      );
      setQuizSubmitted(true);
      pushToast({
        title:
          language === 'bn'
            ? `কুইজ স্কোর সংরক্ষিত: ${toBnDigits(correctCount)}/${toBnDigits(questions.length)} (${toBnDigits(pct)}%)`
            : `Quiz Score Saved: ${correctCount}/${questions.length} (${pct}%)`,
        type: passed ? 'success' : 'warning',
      });
    } catch (err) {
      setQuizSubmitted(true);
      pushToast({
        title: language === 'bn' ? 'স্কোর সংরক্ষণ ত্রুটি' : 'Could not save score',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingAttempt(false);
    }
  };

  const handleSubmitAssignment = async (item: LmsResource) => {
    try {
      await updateRecord('lms_resources', item.id, { submissionStatus: 'Submitted' });
      pushToast({
        title:
          language === 'bn'
            ? 'অ্যাসাইনমেন্ট সফলভাবে জমা দেওয়া হয়েছে'
            : 'Assignment submitted successfully',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  const handleGradeAssignment = async (item: LmsResource) => {
    try {
      await updateRecord('lms_resources', item.id, {
        submissionStatus: 'Graded',
        feedback:
          language === 'bn'
            ? 'চমৎকার উপস্থাপনা — ১০/১০ নম্বর প্রদান করা হলো।'
            : 'Well structured solution — Graded 10/10.',
      });
      pushToast({
        title: language === 'bn' ? 'মূল্যায়ন ও ফিডব্যাক সংরক্ষিত' : 'Assignment graded',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Main Tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'ডিজিটাল এলএমএস, অনলাইন MCQ কুইজ ও ডায়েরি'
              : 'Digital LMS, Online MCQ Quizzes & Diary'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'ভিডিও লেসন, নোটস, অ্যাসাইনমেন্ট · টাইমারযুক্ত অনলাইন MCQ পরীক্ষা ও লিডারবোর্ড · ডেইলি স্টুডেন্ট ডায়েরি'
              : 'Lessons & assignments · Timed online MCQ exams with auto-grading & leaderboard · Daily student diary'}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 gap-1">
          {[
            {
              id: 'resources' as const,
              label: language === 'bn' ? 'পাঠ্যউপকরণ ও MCQ কুইজ' : 'Resources & Quizzes',
              icon: BookOpen,
            },
            {
              id: 'scores' as const,
              label:
                language === 'bn'
                  ? `কুইজ লিডারবোর্ড (${toBnDigits(data.quizAttempts.length)})`
                  : `Quiz Scoreboard (${data.quizAttempts.length})`,
              icon: Trophy,
            },
            {
              id: 'diary' as const,
              label: language === 'bn' ? 'ডেইলি ডায়েরি ও আচরণ' : 'Daily Diary & Conduct',
              icon: BookMarked,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMainTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                mainTab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: RESOURCES & ONLINE MCQ QUIZZES */}
      {mainTab === 'resources' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
                {(['All', 'Quiz', 'Assignment', 'Note', 'Video'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFilterType(type)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      filterType === type
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {language === 'bn' ? CLASS_BN[c] || c : c}
                  </option>
                ))}
              </select>
            </div>

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setDraftQuestions([]);
                  setModalOpen(true);
                }}
                className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'নতুন কন্টেন্ট / MCQ কুইজ' : 'Create Resource / Quiz'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((item) => {
              const attemptCount = data.quizAttempts.filter((a) => a.quizId === item.id).length;
              return (
                <div
                  key={item.id}
                  className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-orange-600 dark:text-orange-400">
                        {item.resourceType} ·{' '}
                        {language === 'bn' ? CLASS_BN[item.className] || item.className : item.className}
                      </span>
                      <div className="flex items-center gap-2">
                        {item.dueDate && (
                          <span className="font-mono text-[11px]">
                            {formatBDDate(item.dueDate, language)}
                          </span>
                        )}
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => void deleteRecord('lms_resources', item.id)}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.subjectName} · {item.teacherName}
                    </p>
                    {item.resourceType === 'Quiz' && (
                      <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                        {item.quizQuestions?.length || 0} Qs · {item.durationMinutes || 10} min ·{' '}
                        {attemptCount} {language === 'bn' ? 'জন অংশ নিয়েছে' : 'attempts'}
                      </p>
                    )}
                    <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.description}
                    </p>
                    {item.feedback && (
                      <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-950/40 p-2.5 rounded-lg">
                        {item.feedback}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">
                      {item.submissionStatus || 'Open'}
                    </span>

                    {item.resourceType === 'Quiz' &&
                    item.quizQuestions &&
                    item.quizQuestions.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => openQuizRunner(item)}
                        className="btn-3d-orange inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? 'কুইজ শুরু করুন' : 'Start Timed Quiz'}</span>
                      </button>
                    ) : item.resourceType === 'Assignment' ? (
                      <div className="flex items-center gap-2">
                        {item.submissionStatus === 'Open' && (
                          <button
                            type="button"
                            onClick={() => void handleSubmitAssignment(item)}
                            className="btn-3d-orange rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            {language === 'bn' ? 'জমা দিন' : 'Submit'}
                          </button>
                        )}
                        {canCreate && item.submissionStatus === 'Submitted' && (
                          <button
                            type="button"
                            onClick={() => void handleGradeAssignment(item)}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            {language === 'bn' ? 'মূল্যায়ন করুন' : 'Grade'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400">
                        {item.resourceType === 'Video' ? (
                          <PlayCircle className="w-3.5 h-3.5" />
                        ) : (
                          <BookOpen className="w-3.5 h-3.5" />
                        )}
                        {language === 'bn' ? 'অধ্যয়নের জন্য উন্মুক্ত' : 'Available'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: QUIZ SCOREBOARD & LEADERBOARD */}
      {mainTab === 'scores' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
              <p className="text-xs text-slate-500">
                {language === 'bn' ? 'মোট অংশগ্রহণ' : 'Total Attempts'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? toBnDigits(scoreStats.total) : scoreStats.total}
              </p>
            </div>
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
              <p className="text-xs text-slate-500">
                {language === 'bn' ? 'গড় স্কোর' : 'Average Score'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-orange-600 dark:text-orange-400">
                {language === 'bn' ? `${toBnDigits(scoreStats.avgPct)}%` : `${scoreStats.avgPct}%`}
              </p>
            </div>
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
              <p className="text-xs text-slate-500">
                {language === 'bn' ? 'পাসের হার' : 'Pass Rate'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {language === 'bn' ? `${toBnDigits(scoreStats.passRate)}%` : `${scoreStats.passRate}%`}
              </p>
            </div>
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
              <p className="text-xs text-slate-500">
                {language === 'bn' ? 'সর্বোচ্চ স্কোর' : 'Highest Score'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? `${toBnDigits(scoreStats.highestPct)}%` : `${scoreStats.highestPct}%`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={scoreQuizFilter}
                onChange={(e) => setScoreQuizFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              >
                <option value="All">{language === 'bn' ? 'সকল কুইজ' : 'All Quizzes'}</option>
                {quizList.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.title}
                  </option>
                ))}
              </select>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {language === 'bn' ? CLASS_BN[c] || c : c}
                  </option>
                ))}
              </select>
            </div>

            {filteredAttempts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportToCSV(
                    `mcq_quiz_results_${getTodayISO()}.csv`,
                    ['Rank', 'Student', 'Code', 'Class', 'Quiz', 'Subject', 'Score', 'Total', 'Percent', 'Result', 'Time (s)', 'Date'],
                    filteredAttempts.map((a, idx) => [
                      idx + 1,
                      a.studentName,
                      a.studentCode || '',
                      a.className,
                      a.quizTitle,
                      a.subjectName,
                      a.score,
                      a.totalQuestions,
                      `${a.percentage}%`,
                      a.passed ? 'Pass' : 'Fail',
                      a.timeSpentSeconds,
                      a.submittedDate,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            )}
          </div>

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            {filteredAttempts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {language === 'bn'
                  ? 'এখনো কোনো শিক্ষার্থী অনলাইন MCQ কুইজ জমা দেয়নি। "পাঠ্যউপকরণ ও MCQ কুইজ" ট্যাব থেকে একটি কুইজ শুরু করুন।'
                  : 'No quiz attempts recorded yet. Start any MCQ quiz from the Resources & Quizzes tab to see live auto-graded results here.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-semibold">#</th>
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'শিক্ষার্থী' : 'Student'}</th>
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'কুইজ ও বিষয়' : 'Quiz & Subject'}</th>
                      <th className="py-3 px-4 font-semibold text-right">{language === 'bn' ? 'নম্বর' : 'Score'}</th>
                      <th className="py-3 px-4 font-semibold text-right">{language === 'bn' ? 'সময়' : 'Time'}</th>
                      <th className="py-3 px-4 font-semibold">{language === 'bn' ? 'ফলাফল' : 'Result'}</th>
                      {isAdmin && <th className="py-3 px-4 font-semibold text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {filteredAttempts.map((a, idx) => (
                      <tr key={a.id}>
                        <td className="py-3 px-4 font-mono font-bold text-slate-500">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900 dark:text-white">{a.studentName}</p>
                          <p className="text-[11px] text-slate-500">
                            {language === 'bn' ? CLASS_BN[a.className] || a.className : a.className}
                            {a.studentCode ? ` · ${a.studentCode}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{a.quizTitle}</p>
                          <p className="text-[11px] text-slate-500">
                            {a.subjectName} · {formatBDDate(a.submittedDate, language)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                          {a.score}/{a.totalQuestions} ({a.percentage}%)
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                          {formatSeconds(a.timeSpentSeconds)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              a.passed
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {a.passed
                              ? language === 'bn'
                                ? 'উত্তীর্ণ'
                                : 'Passed'
                              : language === 'bn'
                              ? 'অনুত্তীর্ণ'
                              : 'Needs Practice'}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => void deleteRecord('quiz_attempts', a.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DAILY STUDENT DIARY & BEHAVIOR */}
      {mainTab === 'diary' && <StudentDiaryBehaviorPanel />}

      {/* CREATE RESOURCE / MANUAL + AI MCQ QUIZ MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'নতুন পাঠ্যউপকরণ বা অনলাইন MCQ কুইজ তৈরি'
                  : 'Publish LMS Resource or Online MCQ Quiz'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={form.resourceType}
                  onChange={(e) =>
                    setForm({ ...form, resourceType: e.target.value as LmsResource['resourceType'] })
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="Quiz">Online MCQ Quiz (Manual / AI)</option>
                  <option value="Assignment">Assignment / Homework</option>
                  <option value="Note">Digital Note</option>
                  <option value="Video">Video Lesson</option>
                </select>
                <select
                  value={form.className}
                  onChange={(e) => setForm({ ...form, className: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {CLASSES_LIST.map((c) => (
                    <option key={c} value={c}>
                      {language === 'bn' ? CLASS_BN[c] || c : c}
                    </option>
                  ))}
                </select>
              </div>

              <input
                required
                placeholder={language === 'bn' ? 'শিরোনাম *' : 'Title *'}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  required
                  placeholder={language === 'bn' ? 'বিষয় *' : 'Subject *'}
                  value={form.subjectName}
                  onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
                {form.resourceType === 'Quiz' ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={form.durationMinutes}
                      onChange={(e) =>
                        setForm({ ...form, durationMinutes: Number(e.target.value) || 10 })
                      }
                      title="Duration (Minutes)"
                      placeholder="Min"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={form.passPercent}
                      onChange={(e) =>
                        setForm({ ...form, passPercent: Number(e.target.value) || 40 })
                      }
                      title="Pass %"
                      placeholder="Pass %"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 font-mono"
                    />
                  </div>
                ) : (
                  <input
                    value={form.teacherName}
                    onChange={(e) => setForm({ ...form, teacherName: e.target.value })}
                    placeholder="Teacher"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                )}
              </div>

              <textarea
                required
                rows={2}
                placeholder={language === 'bn' ? 'নির্দেশনা বা বিবরণ...' : 'Description or instructions...'}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />

              {/* MCQ Builder (Both AI Generator & Manual Question Composer) */}
              {form.resourceType === 'Quiz' && (
                <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={form.aiTopic}
                      onChange={(e) => setForm({ ...form, aiTopic: e.target.value })}
                      placeholder={
                        language === 'bn'
                          ? 'এআই দিয়ে MCQ তৈরি করতে টপিক লিখুন (যেমন: নিউটনের গতির সূত্র)'
                          : 'Optional: Enter topic to auto-generate 4 MCQs with AI'
                      }
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                    <button
                      type="button"
                      disabled={generatingQuiz}
                      onClick={() => void handleGenerateAiQuestions()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 px-3.5 py-2 font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {generatingQuiz
                          ? language === 'bn'
                            ? 'তৈরি হচ্ছে...'
                            : 'Generating...'
                          : language === 'bn'
                          ? 'এআই ৪টি প্রশ্ন যোগ'
                          : 'AI Add 4 MCQs'}
                      </span>
                    </button>
                  </div>

                  {/* Manual MCQ Composer */}
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-2.5">
                    <p className="font-bold text-slate-800 dark:text-slate-200">
                      {language === 'bn'
                        ? `ম্যানুয়াল MCQ প্রশ্ন যোগ করুন (মোট যুক্ত: ${toBnDigits(draftQuestions.length)})`
                        : `Manual MCQ Question Builder (${draftQuestions.length} added)`}
                    </p>
                    <input
                      value={newQ.question}
                      onChange={(e) => setNewQ({ ...newQ, question: e.target.value })}
                      placeholder={language === 'bn' ? 'প্রশ্ন লিখুন...' : 'Type question text...'}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={newQ.opt0}
                        onChange={(e) => setNewQ({ ...newQ, opt0: e.target.value })}
                        placeholder="Option A"
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                      />
                      <input
                        value={newQ.opt1}
                        onChange={(e) => setNewQ({ ...newQ, opt1: e.target.value })}
                        placeholder="Option B"
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                      />
                      <input
                        value={newQ.opt2}
                        onChange={(e) => setNewQ({ ...newQ, opt2: e.target.value })}
                        placeholder="Option C"
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                      />
                      <input
                        value={newQ.opt3}
                        onChange={(e) => setNewQ({ ...newQ, opt3: e.target.value })}
                        placeholder="Option D"
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={newQ.correctIndex}
                        onChange={(e) => setNewQ({ ...newQ, correctIndex: Number(e.target.value) })}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                      >
                        <option value={0}>Correct: Option A</option>
                        <option value={1}>Correct: Option B</option>
                        <option value={2}>Correct: Option C</option>
                        <option value={3}>Correct: Option D</option>
                      </select>
                      <input
                        value={newQ.explanation}
                        onChange={(e) => setNewQ({ ...newQ, explanation: e.target.value })}
                        placeholder={language === 'bn' ? 'ব্যাখ্যা (ঐচ্ছিক)' : 'Explanation (optional)'}
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                      />
                      <button
                        type="button"
                        onClick={handleAddManualQuestion}
                        className="rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 font-semibold cursor-pointer"
                      >
                        + {language === 'bn' ? 'প্রশ্ন যোগ' : 'Add Q'}
                      </button>
                    </div>
                  </div>

                  {/* Draft Question List */}
                  {draftQuestions.length > 0 && (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      {draftQuestions.map((q, idx) => (
                        <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2">
                          <p className="truncate text-slate-800 dark:text-slate-200">
                            <span className="font-mono font-bold mr-1.5">{idx + 1}.</span>
                            {q.question}{' '}
                            <span className="text-emerald-600 font-semibold">
                              (✓ {q.options[q.correctIndex]})
                            </span>
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftQuestions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn-3d-orange rounded-lg px-5 py-2 font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'প্রকাশ করুন' : 'Publish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INTERACTIVE TIMED ONLINE MCQ QUIZ RUNNER MODAL */}
      {activeQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-6">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {activeQuiz.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeQuiz.subjectName} · {activeQuiz.quizQuestions?.length || 0} Qs · Pass{' '}
                  {activeQuiz.passPercent ?? 40}%
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div
                  className={`inline-flex items-center gap-1.5 font-mono tabular-nums text-sm font-bold ${
                    remainingSeconds <= 60
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-orange-600 dark:text-orange-400'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>{formatSeconds(remainingSeconds)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveQuiz(null)}
                  className="cursor-pointer"
                >
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>
            </div>

            {!quizSubmitted && data.students.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="font-semibold text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'পরীক্ষার্থী শিক্ষার্থী:' : 'Examinee Student:'}
                </label>
                <select
                  value={quizStudentId}
                  onChange={(e) => setQuizStudentId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                >
                  {data.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {language === 'bn' ? s.nameBn : s.nameEn} ({s.className} · #{s.roll})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="mt-4 space-y-5 max-h-[55vh] overflow-y-auto pr-1">
              {(activeQuiz.quizQuestions || []).map((q, qIdx) => {
                const chosen = answers[qIdx];
                return (
                  <div key={qIdx} className="space-y-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {qIdx + 1}. {q.question}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const isSelected = chosen === optIdx;
                        const isCorrect = q.correctIndex === optIdx;
                        let style =
                          'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800';
                        if (quizSubmitted) {
                          if (isCorrect)
                            style =
                              'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300';
                          else if (isSelected)
                            style =
                              'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300';
                        } else if (isSelected) {
                          style =
                            'border-orange-500 bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200';
                        }
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={quizSubmitted}
                            onClick={() => setAnswers({ ...answers, [qIdx]: optIdx })}
                            className={`text-left rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {quizSubmitted && q.explanation && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{q.explanation}</p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              {quizSubmitted ? (
                <div className="flex items-center gap-2 text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Score:{' '}
                    {(activeQuiz.quizQuestions || []).filter(
                      (q, idx) => answers[idx] === q.correctIndex
                    ).length}{' '}
                    / {activeQuiz.quizQuestions?.length || 0} (
                    {Math.round(
                      (((activeQuiz.quizQuestions || []).filter(
                        (q, idx) => answers[idx] === q.correctIndex
                      ).length) /
                        Math.max(1, activeQuiz.quizQuestions?.length || 1)) *
                        100
                    )}
                    %)
                  </span>
                </div>
              ) : (
                <span className="text-xs text-slate-500 flex items-center gap-1.5 font-mono tabular-nums">
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {Object.keys(answers).length} / {activeQuiz.quizQuestions?.length || 0}{' '}
                    {language === 'bn' ? 'টি উত্তর নির্বাচিত' : 'answered'}
                  </span>
                </span>
              )}

              {!quizSubmitted ? (
                <button
                  type="button"
                  disabled={savingAttempt}
                  onClick={() => void handleSubmitQuizAttempt()}
                  className="btn-3d-orange rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {savingAttempt
                    ? language === 'bn'
                      ? 'জমা হচ্ছে...'
                      : 'Submitting...'
                    : language === 'bn'
                    ? 'উত্তর জমা ও মূল্যায়ন করুন'
                    : 'Submit & Auto-Grade'}
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveQuiz(null);
                      setMainTab('scores');
                    }}
                    className="btn-3d-orange rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {language === 'bn' ? 'লিডারবোর্ড দেখুন' : 'View Scoreboard'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveQuiz(null)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {language === 'bn' ? 'বন্ধ করুন' : 'Close'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
