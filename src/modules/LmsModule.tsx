import React, { useState } from 'react';
import { BookOpen, CheckCircle2, FileText, PlayCircle, Plus, Sparkles, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { CLASSES_LIST, formatBDDate, getTodayISO } from '../lib/utils';
import { LmsResource, QuizQuestion } from '../types';

export const LmsModule: React.FC = () => {
  const { data, language, createRecord, updateRecord, pushToast, effectiveRole } = useSchool();
  const [filterType, setFilterType] = useState<'All' | LmsResource['resourceType']>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<LmsResource | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);

  const [form, setForm] = useState({
    title: '',
    resourceType: 'Assignment' as LmsResource['resourceType'],
    className: 'Class 9',
    subjectName: 'পদার্থবিজ্ঞান (Physics)',
    teacherName: data.staff[1]?.nameBn || 'ফারজানা আক্তার চৌধুরী',
    description: '',
    dueDate: getTodayISO(),
    aiTopic: '',
  });

  const canCreate = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(effectiveRole);

  const filtered = data.lmsResources.filter(
    (item) => filterType === 'All' || item.resourceType === filterType
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    let generatedQuestions: QuizQuestion[] | undefined;

    if (form.resourceType === 'Quiz' && form.aiTopic.trim()) {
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
        generatedQuestions = json.questions;
      } catch (err) {
        setGeneratingQuiz(false);
        pushToast({
          title: language === 'bn' ? 'এআই কুইজ জেনারেশন ত্রুটি' : 'AI Quiz Error',
          message: err instanceof Error ? err.message : String(err),
          type: 'error',
        });
        return;
      } finally {
        setGeneratingQuiz(false);
      }
    }

    try {
      await createRecord('lms_resources', {
        title: form.title.trim().slice(0, 200),
        resourceType: form.resourceType,
        className: form.className,
        subjectName: form.subjectName,
        teacherName: form.teacherName,
        description: form.description.trim().slice(0, 1500),
        dueDate: form.dueDate,
        submissionStatus: 'Open',
        ...(generatedQuestions ? { quizQuestions: generatedQuestions } : {}),
      });
      pushToast({ title: language === 'bn' ? 'নতুন ডিজিটাল উপকরণ যুক্ত হয়েছে' : 'LMS resource published', type: 'success' });
      setModalOpen(false);
      setForm({ ...form, title: '', description: '', aiTopic: '' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleSubmitAssignment = async (item: LmsResource) => {
    try {
      await updateRecord('lms_resources', item.id, { submissionStatus: 'Submitted' });
      pushToast({
        title: language === 'bn' ? 'অ্যাসাইনমেন্ট সফলভাবে জমা দেওয়া হয়েছে' : 'Assignment submitted successfully',
        type: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleGradeAssignment = async (item: LmsResource) => {
    try {
      await updateRecord('lms_resources', item.id, {
        submissionStatus: 'Graded',
        feedback: language === 'bn' ? 'চমৎকার উপস্থাপনা — ১০/১০ নম্বর প্রদান করা হলো।' : 'Well structured solution — Graded 10/10.',
      });
      pushToast({ title: language === 'bn' ? 'মূল্যায়ন ও ফিডব্যাক সংরক্ষিত' : 'Assignment graded', type: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'ডিজিটাল লার্নিং ম্যানেজমেন্ট সিস্টেম (LMS)' : 'Digital Learning Management System (LMS)'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'ভিডিও লেসন, ডিজিটাল নোটস, অ্যাসাইনমেন্ট জমা এবং এআই-জেনারেটেড অনলাইন MCQ কুইজ'
              : 'Video lessons, digital notes, assignment workflows & AI-generated online MCQ quizzes'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            {(['All', 'Note', 'Video', 'Assignment', 'Quiz'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setFilterType(type)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  filterType === type
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              {language === 'bn' ? 'নতুন কন্টেন্ট / কুইজ' : 'Create Resource / Quiz'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((item) => (
          <div key={item.id} className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold text-blue-700 dark:text-blue-400">
                  {item.resourceType} · {item.className}
                </span>
                {item.dueDate && <span className="font-mono">Due {formatBDDate(item.dueDate, language)}</span>}
              </div>
              <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">{item.title}</h3>
              <p className="mt-1 text-xs text-slate-500">{item.subjectName} · {item.teacherName}</p>
              <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{item.description}</p>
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
              {item.resourceType === 'Quiz' && item.quizQuestions && item.quizQuestions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuiz(item);
                    setAnswers({});
                    setQuizSubmitted(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 text-xs font-semibold"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'কুইজ শুরু করুন' : 'Take MCQ Quiz'}
                </button>
              ) : item.resourceType === 'Assignment' ? (
                <div className="flex items-center gap-2">
                  {item.submissionStatus === 'Open' && (
                    <button
                      type="button"
                      onClick={() => void handleSubmitAssignment(item)}
                      className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      {language === 'bn' ? 'জমা দিন' : 'Submit'}
                    </button>
                  )}
                  {canCreate && item.submissionStatus === 'Submitted' && (
                    <button
                      type="button"
                      onClick={() => void handleGradeAssignment(item)}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      {language === 'bn' ? 'মূল্যায়ন করুন' : 'Grade'}
                    </button>
                  )}
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400">
                  {item.resourceType === 'Video' ? <PlayCircle className="w-3.5 h-3.5" /> : <BookOpen className="w-3.5 h-3.5" />}
                  {language === 'bn' ? 'অধ্যয়নের জন্য উন্মুক্ত' : 'Available'}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Create Resource / AI Quiz Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'নতুন পাঠ্যউপকরণ / এআই কুইজ তৈরি' : 'Publish LMS Resource or AI Quiz'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <select value={form.resourceType} onChange={(e) => setForm({ ...form, resourceType: e.target.value as LmsResource['resourceType'] })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="Note">Digital Note</option>
                  <option value="Video">Video Lesson</option>
                  <option value="Assignment">Assignment</option>
                  <option value="Quiz">Online MCQ Quiz (AI Powered)</option>
                </select>
                <select value={form.className} onChange={(e) => setForm({ ...form, className: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {CLASSES_LIST.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <input required placeholder={language === 'bn' ? 'শিরোনাম' : 'Title'} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Subject" value={form.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <textarea required rows={3} placeholder={language === 'bn' ? 'বিস্তারিত নির্দেশনা...' : 'Description or instructions...'} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              {form.resourceType === 'Quiz' && (
                <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3.5">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 mb-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'Gemini AI দিয়ে স্বয়ংক্রিয় ৪টি MCQ তৈরি করুন (টপিক লিখুন):' : 'Auto-generate 4 NCTB MCQs with Gemini AI (Topic):'}
                  </label>
                  <input
                    value={form.aiTopic}
                    onChange={(e) => setForm({ ...form, aiTopic: e.target.value })}
                    placeholder={language === 'bn' ? 'যেমন: নিউটনের গতির সূত্র / বুলিয়ান অ্যালজেবরা' : 'e.g. Newton Laws of Motion / Boolean Algebra'}
                    className="w-full rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={generatingQuiz} className="rounded-lg bg-blue-700 disabled:opacity-60 text-white px-5 py-2 text-xs font-semibold">
                  {generatingQuiz ? (language === 'bn' ? 'এআই প্রশ্ন তৈরি করছে...' : 'Generating MCQs...') : (language === 'bn' ? 'প্রকাশ করুন' : 'Publish')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Interactive Online MCQ Quiz Modal */}
      {activeQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{activeQuiz.title}</h3>
                <p className="text-xs text-slate-500">{activeQuiz.subjectName} · {activeQuiz.quizQuestions?.length || 0} Questions</p>
              </div>
              <button type="button" onClick={() => setActiveQuiz(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="mt-4 space-y-5 max-h-[60vh] overflow-y-auto pr-1">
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
                        let style = 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800';
                        if (quizSubmitted) {
                          if (isCorrect) style = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300';
                          else if (isSelected) style = 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300';
                        } else if (isSelected) {
                          style = 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200';
                        }
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={quizSubmitted}
                            onClick={() => setAnswers({ ...answers, [qIdx]: optIdx })}
                            className={`text-left rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${style}`}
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
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              {quizSubmitted ? (
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Score:{' '}
                  {(activeQuiz.quizQuestions || []).filter((q, idx) => answers[idx] === q.correctIndex).length} /{' '}
                  {activeQuiz.quizQuestions?.length || 0}
                </div>
              ) : (
                <span className="text-xs text-slate-500 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" /> Select your answers above
                </span>
              )}
              {!quizSubmitted ? (
                <button
                  type="button"
                  onClick={() => setQuizSubmitted(true)}
                  className="rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-5 py-2 text-xs font-semibold"
                >
                  {language === 'bn' ? 'উত্তর জমা দিন' : 'Submit Quiz'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveQuiz(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
