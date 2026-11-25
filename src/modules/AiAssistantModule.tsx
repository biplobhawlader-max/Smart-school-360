import React, { useMemo, useState } from 'react';
import { Bot, Loader2, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { ROLE_LABELS } from '../lib/utils';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export const AiAssistantModule: React.FC = () => {
  const { data, language, effectiveRole, pushToast } = useSchool();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  // Strict Role-Scoped Context Builder (Never leaks sensitive student/finance records to unauthorized roles)
  const authorizedContext = useMemo(() => {
    const schoolMeta = {
      schoolName: data.school?.nameBn || "Dreamer's School & College",
      academicYear: data.school?.academicYear || '2026',
    };

    if (effectiveRole === 'student') {
      const me = data.students[0];
      return {
        ...schoolMeta,
        student: me ? { name: me.nameBn, className: me.className, group: me.group } : null,
        myMarks: me ? data.marks.filter((m) => m.studentId === me.id).map((m) => ({ subject: m.subjectName, total: m.totalMarks, grade: m.grade })) : [],
        subjects: data.academics.map((a) => ({ className: a.className, subject: a.subjectName, syllabusProgress: a.syllabusProgress })),
      };
    }

    if (effectiveRole === 'parent') {
      const child = data.students[0];
      return {
        ...schoolMeta,
        child: child ? { name: child.nameBn, className: child.className, roll: child.roll } : null,
        childMarks: child ? data.marks.filter((m) => m.studentId === child.id).map((m) => ({ subject: m.subjectName, total: m.totalMarks, grade: m.grade, gpa: m.gpa })) : [],
        childFees: child ? data.fees.filter((f) => f.studentId === child.id).map((f) => ({ category: f.category, amount: f.amount, paid: f.paidAmount, status: f.status })) : [],
      };
    }

    return {
      ...schoolMeta,
      totalStudents: data.students.length,
      totalStaff: data.staff.length,
      attendanceRecords: data.attendance.slice(0, 20).map((a) => ({ name: a.targetName, className: a.className, status: a.status, date: a.date })),
      examMarks: data.marks.slice(0, 25).map((m) => ({ student: m.studentName, className: m.className, subject: m.subjectName, total: m.totalMarks, grade: m.grade, passed: m.passed })),
      subjects: data.academics.map((a) => ({ className: a.className, subject: a.subjectName, teacher: a.teacherName, syllabusProgress: a.syllabusProgress })),
      ...(effectiveRole === 'super_admin' || effectiveRole === 'principal' || effectiveRole === 'vice_principal' || effectiveRole === 'admin' || effectiveRole === 'accountant'
        ? {
            financeSummary: {
              totalFeeBilled: data.fees.reduce((s, f) => s + f.amount, 0),
              totalFeeCollected: data.fees.reduce((s, f) => s + f.paidAmount, 0),
              totalExpenses: data.expenses.filter((e) => e.type === 'Expense').reduce((s, e) => s + e.amount, 0),
            },
          }
        : {}),
    };
  }, [data, effectiveRole]);

  const quickActions = useMemo(() => {
    if (effectiveRole === 'student') {
      return language === 'bn'
        ? [
            { taskType: 'study_helper', label: 'পদার্থবিজ্ঞান অধ্যয়ন পরিকল্পনা', prompt: '৯ম শ্রেণির পদার্থবিজ্ঞান কাজ, ক্ষমতা ও শক্তি অধ্যায়ের জন্য একটি সহজ ৩ দিনের রিভিশন পরিকল্পনা ও ৩টি অনুশীলনী প্রশ্ন দাও।' },
            { taskType: 'mcq', label: 'আইসিটি অনুশীলন MCQ', prompt: '৯ম শ্রেণির আইসিটি লজিক গেট অধ্যায় থেকে ৫টি গুরুত্বপূর্ণ বহুনির্বাচনি প্রশ্ন ও ব্যাখ্যা তৈরি করো।' },
          ]
        : [
            { taskType: 'study_helper', label: 'Physics Revision Plan', prompt: 'Create a focused 3-day revision guide for Class 9 NCTB Physics Work, Power & Energy with 3 practice problems.' },
            { taskType: 'mcq', label: 'ICT Practice MCQs', prompt: 'Generate 5 practice MCQs with explanations on Class 9 ICT Logic Gates.' },
          ];
    }

    if (effectiveRole === 'parent') {
      return language === 'bn'
        ? [
            { taskType: 'exam_analysis', label: 'সন্তানের ফলাফল বিশ্লেষণ', prompt: 'আমার সন্তানের সাম্প্রতিক পরীক্ষার ফলাফল বিশ্লেষণ করে বাসায় পড়াশোনার জন্য ৩টি কার্যকর পরামর্শ দাও।' },
            { taskType: 'parent_draft', label: 'শিক্ষককে বার্তা খসড়া', prompt: 'আমার সন্তানের গণিত প্রস্তুতি সম্পর্কে শ্রেণি শিক্ষককে পাঠানোর জন্য একটি বিনয়ী বার্তা লিখে দাও।' },
          ]
        : [
            { taskType: 'exam_analysis', label: 'Analyze My Child Results', prompt: 'Review my child recent marks and suggest 3 practical home study habits.' },
            { taskType: 'parent_draft', label: 'Draft Teacher Message', prompt: 'Draft a polite note to the class teacher asking for guidance on upcoming final exam preparation.' },
          ];
    }

    return language === 'bn'
      ? [
          { taskType: 'weak_students', label: 'দুর্বল শিক্ষার্থী শনাক্ত ও ফলাফল বিশ্লেষণ', prompt: 'পরীক্ষার নম্বরগুলো বিশ্লেষণ করে একাডেমিকভাবে দুর্বল শিক্ষার্থীদের শনাক্ত করো এবং তাদের উন্নতির জন্য করণীয় সুপারিশ করো।' },
          { taskType: 'routine', label: 'ক্লাস রুটিন জেনারেট করুন', prompt: 'আমাদের ৯ম ও ১০ম শ্রেণির বিষয় ও শিক্ষকদের তালিকা অনুযায়ী রবিবার থেকে বৃহস্পতিবারের একটি冲突মুক্ত সাপ্তাহিক ক্লাস রুটিন তৈরি করে দাও।' },
          { taskType: 'question_paper', label: 'এনসিটিবি প্রশ্নপত্র ও MCQ', prompt: '৯ম শ্রেণির সাধারণ গণিত (ত্রিকোণমিতি) বিষয়ের ওপর ২টি সৃজনশীল ও ৫টি বহুনির্বাচনি প্রশ্নসহ একটি মডেল টেস্ট তৈরি করো।' },
          { taskType: 'attendance_summary', label: 'উপস্থিতি সারাংশ ও অভিভাবক বার্তা', prompt: 'আজকের উপস্থিতির পরিসংখ্যান সংক্ষিপ্ত আকারে বিশ্লেষণ করো এবং অনুপস্থিত শিক্ষার্থীদের অভিভাবকদের জন্য একটি আনুষ্ঠানিক SMS খসড়া লিখে দাও।' },
          { taskType: 'lesson_plan', label: 'শিক্ষকের লেসন প্ল্যান', prompt: '৪৫ মিনিটের একটি ইন্টারঅ্যাক্টিভ ৯ম শ্রেণির পদার্থবিজ্ঞান ক্লাসের পূর্ণাঙ্গ লেসন প্ল্যান তৈরি করো।' },
        ]
      : [
          { taskType: 'weak_students', label: 'Identify Weak Students & Analyze Results', prompt: 'Analyze current exam marks, flag academically weak or failed students, and recommend targeted remediation.' },
          { taskType: 'routine', label: 'Generate Weekly Class Routine', prompt: 'Generate a conflict-free Sunday–Thursday class routine for Class 9 & Class 10 using our subjects and teachers.' },
          { taskType: 'question_paper', label: 'Create NCTB Question Paper & MCQs', prompt: 'Draft a Class 9 Mathematics model test with 2 creative questions and 5 MCQs aligned with NCTB.' },
          { taskType: 'attendance_summary', label: 'Attendance Summary & Parent Draft', prompt: 'Summarize current attendance trends and draft a concise Bengali/English SMS alert for absent students.' },
          { taskType: 'lesson_plan', label: '45-Min Teacher Lesson Plan', prompt: 'Prepare a structured 45-minute interactive lesson plan for Class 9 Physics.' },
        ];
  }, [effectiveRole, language]);

  const sendPrompt = async (promptText: string, taskType = 'chat') => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userTurn: ChatTurn = { id: `u_${Date.now()}`, role: 'user', content: clean };
    setTurns((prev) => [...prev, userTurn]);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          taskType,
          role: effectiveRole,
          language,
          contextSummary: authorizedContext,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || `Server error (${response.status})`);
      }
      setTurns((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', content: json.text || 'No response received.' },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pushToast({
        title: language === 'bn' ? 'এআই অনুরোধে ত্রুটি' : 'AI Assistant Error',
        message: msg,
        type: 'error',
      });
      setTurns((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: language === 'bn' ? `ত্রুটি ঘটেছে: ${msg}` : `Error: ${msg}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'এআই স্মার্ট অ্যাসিস্ট্যান্ট' : 'AI Smart Educational Assistant'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            {language === 'bn'
              ? `রোল-ভিত্তিক সুরক্ষিত অ্যাক্সেস: ${ROLE_LABELS[effectiveRole].bn} · শুধুমাত্র অনুমোদিত তথ্য বিশ্লেষণ করা হয়`
              : `Role-Scoped Context: ${ROLE_LABELS[effectiveRole].en} · Only authorized records are shared`}
          </p>
        </div>
      </div>

      {/* Quick Action Workflow Chips */}
      <div className="flex flex-wrap gap-2">
        {quickActions.map((act) => (
          <button
            key={act.label}
            type="button"
            disabled={loading}
            onClick={() => void sendPrompt(act.prompt, act.taskType)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-400 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {act.label}
          </button>
        ))}
      </div>

      {/* Conversation Surface */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col min-h-[460px]">
        <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[540px]">
          {turns.length === 0 ? (
            <div className="py-16 text-center max-w-md mx-auto">
              <Bot className="w-9 h-9 text-blue-700 dark:text-blue-400 mx-auto" />
              <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'কীভাবে সাহায্য করতে পারি?' : 'How can I assist your school today?'}
              </h3>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {language === 'bn'
                  ? 'উপরের দ্রুত বাটনগুলোর যেকোনো একটি নির্বাচন করুন অথবা বাংলা বা ইংরেজিতে সরাসরি প্রশ্ন লিখুন।'
                  : 'Select a smart workflow above or ask any question in Bengali or English about your authorized school data.'}
              </p>
            </div>
          ) : (
            turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-3xl rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    turn.role === 'user'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {turn.content}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              {language === 'bn' ? 'এআই উত্তর প্রস্তুত করছে...' : 'Analyzing authorized school data...'}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input, 'chat');
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              language === 'bn'
                ? 'রুটিন, ফলাফল বিশ্লেষণ, প্রশ্নপত্র বা অভিভাবক বার্তা সম্পর্কে জিজ্ঞাসা করুন...'
                : 'Ask for routine drafts, exam insights, question papers, or parent notices...'
            }
            className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/40"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-semibold whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            {language === 'bn' ? 'পাঠান' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
};
