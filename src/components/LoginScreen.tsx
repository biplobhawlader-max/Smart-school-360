import React, { useState } from 'react';
import {
  BellRing,
  Cloud,
  Eye,
  EyeOff,
  FileBarChart2,
  GraduationCap,
  KeyRound,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  WifiOff,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { ASSETS } from '../lib/seedData';
import { InstitutionLogo } from './InstitutionLogo';
import { PWAInstallButton } from './PWAInstallButton';

export const LoginScreen: React.FC = () => {
  const {
    signIn,
    signInWithCredentials,
    authLoading,
    authError,
    language,
    setLanguage,
    darkMode,
    toggleDarkMode,
  } = useSchool();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const highlights =
    language === 'bn'
      ? [
          {
            icon: Cloud,
            title: 'ক্লাউড-সিনক্রোনাইজড ও অফলাইন সক্ষম',
            desc: 'Cloud Firestore ও IndexedDB অফলাইন ক্যাশ — ইন্টারনেট না থাকলেও কাজ চলমান থাকে।',
          },
          {
            icon: BellRing,
            title: 'রিয়েল-টাইম নোটিফিকেশন ও অভিভাবক পোর্টাল',
            desc: 'অনুপস্থিতি, পরীক্ষার ফলাফল ও ফি-এর তাৎক্ষণিক আপডেট সরাসরি অভিভাবকের ড্যাশবোর্ডে।',
          },
          {
            icon: FileBarChart2,
            title: 'কাস্টম রিপোর্ট জেনারেটর ও এনসিটিবি গ্রেডিং',
            desc: 'স্বয়ংক্রিয় GPA হিসাব, প্রিন্টযোগ্য মার্কশিট, আইডি কার্ড এবং CSV/Excel/PDF এক্সপোর্ট।',
          },
          {
            icon: Sparkles,
            title: 'এআই-সমৃদ্ধ স্মার্ট অ্যাসিস্ট্যান্ট',
            desc: 'রুটিন তৈরি, দুর্বল শিক্ষার্থী শনাক্তকরণ, প্রশ্নপত্র ও MCQ জেনারেশন।',
          },
        ]
      : [
          {
            icon: Cloud,
            title: 'Cloud-Synced & Offline-Ready PWA',
            desc: 'Powered by Cloud Firestore with IndexedDB persistence so schools operate seamlessly even offline.',
          },
          {
            icon: BellRing,
            title: 'Real-Time Alerts & Parent Portal',
            desc: 'Instant absence notifications, exam publications, fee ledgers, and direct teacher messaging.',
          },
          {
            icon: FileBarChart2,
            title: 'Custom Report Builder & NCTB Grading',
            desc: 'Configurable GPA engine, printable ID cards, marksheets, and instant PDF/Excel/CSV export.',
          },
          {
            icon: Sparkles,
            title: 'Role-Aware Gemini AI Assistant',
            desc: 'Generate class routines, question papers, MCQs, attendance summaries, and parent drafts.',
          },
        ];

  return (
    <div className="relative min-h-screen flex flex-col text-slate-900 dark:text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden -z-10"
      >
        <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-orange-400/26 dark:bg-orange-600/24 blur-3xl" />
        <div className="absolute top-1/3 -right-28 w-[440px] h-[440px] rounded-full bg-amber-400/22 dark:bg-amber-600/20 blur-3xl" />
        <div className="absolute -bottom-32 left-1/3 w-[520px] h-[420px] rounded-full bg-orange-300/22 dark:bg-orange-700/18 blur-3xl" />
      </div>

      {/* Clean top bar */}
      <header className="w-full max-w-7xl mx-auto flex items-center justify-between gap-6 px-6 py-5">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <InstitutionLogo size="sm" />
          <span className="font-display text-lg font-bold tracking-tight">Dreamer&apos;s School &amp; College</span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton lang={language} />
          <button
            type="button"
            onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
            className="rounded-xl glass-control px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            {language === 'bn' ? 'English' : 'বাংলা'}
          </button>
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="Toggle theme"
            className="rounded-xl glass-control p-2 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main 2-column stretch split */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-6 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs font-semibold tracking-wide text-orange-600 dark:text-orange-400">
            {language === 'bn'
              ? 'বাংলাদেশের শিক্ষা প্রতিষ্ঠানের জন্য সমন্বিত ডিজিটাল প্ল্যাটফর্ম'
              : 'Integrated School Management Platform for Bangladesh'}
          </p>
          <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'উপস্থিতি, ফলাফল, ফি ও অভিভাবক সংযোগ — একক ক্লাউড ড্যাশবোর্ডে'
              : 'Attendance, Results, Fees & Parent Sync in One Cloud Workspace'}
          </h1>
          <p className="mt-4 text-base text-slate-700 dark:text-slate-300 leading-relaxed max-w-xl">
            {language === 'bn'
              ? 'Smart School 360-এ রয়েছে ১০টি রোল-ভিত্তিক ড্যাশবোর্ড, এনসিটিবি ফলাফল বিশ্লেষণ, টাকা (৳) হিসাবব্যবস্থা, কাস্টম রিপোর্ট জেনারেটর এবং অফলাইন-সক্ষম PWA সুবিধা।'
              : 'Manage admissions, daily QR attendance, NCTB results, BDT fee ledgers, HR payroll, library, transport, LMS, and AI reporting across 10 role-based portals.'}
          </p>

          <div className="mt-8 glass-panel rounded-3xl p-6 max-w-md">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {language === 'bn' ? 'সুরক্ষিত পোর্টাল লগইন' : 'Secure Portal Sign-In'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {language === 'bn'
                ? 'প্রতিষ্ঠানের দেওয়া ইউজারনেম ও পাসওয়ার্ড দিয়ে অথবা Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন।'
                : 'Sign in with your school-issued Username & Password or continue with Google.'}
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 p-2.5 text-xs text-rose-800 dark:text-rose-200"
              >
                {authError}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await signInWithCredentials(identifier, password);
              }}
              className="mt-4 space-y-3"
            >
              <input
                required
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={language === 'bn' ? 'ইউজারনেম বা ইমেইল' : 'Username or Email'}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-white"
              />
              <div className="relative">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={language === 'bn' ? 'পাসওয়ার্ড' : 'Password'}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-10 py-2.5 text-xs font-mono text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl btn-3d-orange disabled:opacity-60 px-5 py-2.5 text-sm font-semibold cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{language === 'bn' ? 'লগইন করুন' : 'Sign In'}</span>
              </button>
            </form>

            <div className="my-3.5 flex items-center gap-3 text-[11px] text-slate-400">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span>{language === 'bn' ? 'অথবা' : 'Or'}</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void signIn()}
              className="w-full inline-flex items-center justify-center gap-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 px-5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 3v2.49h3.18c1.86-1.71 2.93-4.24 2.93-7.24 0-.4-.04-.79-.23-1.17z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 22c2.65 0 4.88-.88 6.51-2.38l-3.18-2.49c-.88.59-2.01.94-3.33.94-2.56 0-4.73-1.73-5.51-4.05H3.38v2.57A9.83 9.83 0 0 0 12.17 22z"
                />
                <path
                  fill="currentColor"
                  d="M6.66 14.02a5.88 5.88 0 0 1 0-3.82V7.63H3.38a9.84 9.84 0 0 0 0 8.96l3.28-2.57z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 6.15c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 3.22 14.81 2.22 12.17 2.22A9.83 9.83 0 0 0 3.38 7.63l3.28 2.57c.78-2.32 2.95-4.05 5.51-4.05z"
                />
              </svg>
              <span>
                {language === 'bn' ? 'Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন' : 'Continue with Google'}
              </span>
            </button>
            <div className="mt-4 flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                {language === 'bn' ? 'রোল-ভিত্তিক সুরক্ষা' : 'RBAC Protected'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                {language === 'bn' ? 'অফলাইন ক্যাশ প্রস্তুত' : 'Offline Cache Ready'}
              </span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 flex flex-col gap-6">
          <div className="relative overflow-hidden rounded-3xl p-2 glass-panel min-h-[270px] lg:flex-1 flex">
            <div className="relative overflow-hidden rounded-2xl w-full flex-1 bg-slate-900">
              <img
                src={ASSETS.campusHero}
                alt="Dreamer's School & College modern school campus"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent flex flex-col justify-end p-4 sm:p-5">
                <div className="rounded-2xl bg-slate-950/15 backdrop-blur-xs border border-white/15 p-4 flex items-center gap-3.5">
                  <InstitutionLogo size="lg" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-orange-200">
                      EIIN-161971 · ESTD 2026
                    </p>
                    <h3 className="mt-0.5 font-display text-xl font-bold text-white truncate">
                      Dreamer&apos;s School &amp; College
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-200">
                      {language === 'bn'
                        ? 'মাল্টি-টেন্যান্ট স্কুল আর্কিটেকচার · রিয়েল-টাইম ক্লাউড সিঙ্ক'
                        : 'Multi-tenant school architecture · Real-time cloud synchronization'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="glass-panel rounded-2xl p-4 transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="w-9 h-9 rounded-xl icon-3d-orange flex items-center justify-center">
                    <Icon className="w-4 h-4 text-white" />
                  </div>
                  <h4 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
};
