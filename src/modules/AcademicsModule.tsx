import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
  Wand2,
  X,
} from 'lucide-react';
import { StudentDiaryBehaviorPanel } from '../components/StudentDiaryBehaviorPanel';
import { SubstituteTeacherPanel } from '../components/SubstituteTeacherPanel';
import { useSchool } from '../context/SchoolContext';
import { CLASS_BN, CLASSES_LIST, DAYS_BN, DAYS_OF_WEEK, formatNumber, SECTIONS_LIST } from '../lib/utils';
import { SectionTeacher, StaffMember } from '../types';

const BD_HOLIDAYS_2026 = [
  { date: '21 Feb 2026', nameBn: 'শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস', nameEn: 'International Mother Language Day' },
  { date: '26 Mar 2026', nameBn: 'স্বাধীনতা ও জাতীয় দিবস', nameEn: 'Independence & National Day' },
  { date: '14 Apr 2026', nameBn: 'পহেলা বৈশাখ (বাংলা নববর্ষ ১৪৩৩)', nameEn: 'Pohela Boishakh (Bengali New Year)' },
  { date: '01 May 2026', nameBn: 'মে দিবস', nameEn: 'May Day' },
  { date: '16 Dec 2026', nameBn: 'মহান বিজয় দিবস', nameEn: 'Victory Day' },
];

function makeSectionDocId(className: string, section: string): string {
  return `sec_${className}_${section}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

interface SectionRow {
  key: string;
  className: string;
  section: string;
  studentCount: number;
  subjectCount: number;
  assignment?: SectionTeacher;
}

export const AcademicsModule: React.FC<{ onOpenAi?: () => void }> = ({ onOpenAi }) => {
  const {
    data,
    language,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
    effectiveRole,
  } = useSchool();

  const [tab, setTab] = useState<'teachers' | 'substitutions' | 'diary' | 'subjects' | 'routine' | 'calendar'>('teachers');
  const [selectedClass, setSelectedClass] = useState('All');
  const [subModal, setSubModal] = useState(false);
  const [routineModal, setRoutineModal] = useState(false);
  const [assignModal, setAssignModal] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [autoAssigning, setAutoAssigning] = useState(false);

  const [subForm, setSubForm] = useState({
    className: 'Class 9',
    section: 'A',
    group: 'Science',
    subjectCode: 'BIO-138',
    subjectName: '',
    teacherName: data.staff[1]?.nameBn || 'ফারজানা আক্তার চৌধুরী',
    fullMarks: 100,
    passMarks: 33,
    syllabusProgress: 45,
    nctbAligned: true,
  });

  const [routineForm, setRoutineForm] = useState({
    day: 'Sunday',
    period: '10:15 - 11:00',
    className: 'Class 9',
    section: 'A',
    subjectName: data.academics[0]?.subjectName || 'পদার্থবিজ্ঞান (Physics)',
    teacherName: data.staff[1]?.nameBn || 'ফারজানা আক্তার চৌধুরী',
    roomNo: 'Room 204',
  });

  const [assignForm, setAssignForm] = useState({
    className: 'Class 9',
    section: 'A',
    teacherId: '',
    roomNo: 'Room 201',
  });

  const canEdit = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(effectiveRole);
  const canAssignClassTeacher = ['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole);

  // Prioritize teaching staff first, then remaining active staff
  const eligibleTeachers = useMemo<StaffMember[]>(() => {
    const active = data.staff.filter((s) => s.status !== 'Resigned');
    return [...active].sort((a, b) => {
      const aScore = a.role === 'teacher' ? 0 : a.role === 'principal' || a.role === 'vice_principal' ? 1 : 2;
      const bScore = b.role === 'teacher' ? 0 : b.role === 'principal' || b.role === 'vice_principal' ? 1 : 2;
      if (aScore !== bScore) return aScore - bScore;
      return a.nameEn.localeCompare(b.nameEn);
    });
  }, [data.staff]);

  // Discover all active (className, section) combinations across students, academics, routines, and saved assignments
  const sectionRows = useMemo<SectionRow[]>(() => {
    const map = new Map<string, SectionRow>();

    const ensureRow = (className: string, sectionRaw?: string) => {
      const section = (sectionRaw || 'A').trim() || 'A';
      const key = `${className}::${section}`;
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          className,
          section,
          studentCount: 0,
          subjectCount: 0,
        };
        map.set(key, row);
      }
      return row;
    };

    for (const st of data.students) {
      if (st.status === 'Active') {
        ensureRow(st.className, st.section).studentCount += 1;
      }
    }
    for (const sub of data.academics) {
      ensureRow(sub.className, sub.section).subjectCount += 1;
    }
    for (const rt of data.routines) {
      ensureRow(rt.className, rt.section);
    }
    for (const stAssign of data.sectionTeachers) {
      const row = ensureRow(stAssign.className, stAssign.section);
      row.assignment = stAssign;
    }

    return Array.from(map.values()).sort((a, b) => {
      const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
      if (clsCmp !== 0) return clsCmp;
      return a.section.localeCompare(b.section);
    });
  }, [data.students, data.academics, data.routines, data.sectionTeachers]);

  const filteredSections = useMemo(
    () => sectionRows.filter((row) => selectedClass === 'All' || row.className === selectedClass),
    [sectionRows, selectedClass]
  );

  const sectionStats = useMemo(() => {
    const total = sectionRows.length;
    const assigned = sectionRows.filter((r) => Boolean(r.assignment)).length;
    return { total, assigned, unassigned: total - assigned };
  }, [sectionRows]);

  const filteredSubjects = data.academics.filter(
    (s) => selectedClass === 'All' || s.className === selectedClass
  );
  const filteredRoutines = data.routines.filter(
    (r) => selectedClass === 'All' || r.className === selectedClass
  );

  const saveSectionTeacher = async (
    className: string,
    section: string,
    teacherId: string,
    roomNo?: string
  ) => {
    const rowKey = `${className}::${section}`;
    const existing = data.sectionTeachers.find(
      (st) => st.className === className && st.section === section
    );

    setSavingKey(rowKey);
    try {
      if (!teacherId) {
        if (existing) {
          await deleteRecord('section_teachers', existing.id);
          await logAudit(
            'SECTION_TEACHER_REMOVED',
            'Academics',
            `Removed class teacher assignment for ${className} (${section})`
          );
          pushToast({
            title:
              language === 'bn'
                ? `${CLASS_BN[className] || className} (${section}) শ্রেণি শিক্ষক অপসারণ করা হয়েছে`
                : `Cleared class teacher for ${className} (${section})`,
            type: 'info',
          });
        }
        return;
      }

      const teacher = data.staff.find((s) => s.id === teacherId);
      if (!teacher) return;

      const resolvedRoom = (roomNo ?? existing?.roomNo ?? '').trim().slice(0, 40);
      const academicYear = (data.school?.academicYear || '2026').slice(0, 20);

      if (existing) {
        await updateRecord('section_teachers', existing.id, {
          teacherId: teacher.id,
          teacherCode: teacher.employeeCode.slice(0, 40),
          teacherNameBn: teacher.nameBn.slice(0, 120),
          teacherNameEn: teacher.nameEn.slice(0, 120),
          roomNo: resolvedRoom,
          academicYear,
        });
      } else {
        const docId = makeSectionDocId(className, section);
        await createRecord(
          'section_teachers',
          {
            className: className.slice(0, 50),
            section: section.slice(0, 30),
            teacherId: teacher.id,
            teacherCode: teacher.employeeCode.slice(0, 40),
            teacherNameBn: teacher.nameBn.slice(0, 120),
            teacherNameEn: teacher.nameEn.slice(0, 120),
            roomNo: resolvedRoom,
            academicYear,
          },
          docId
        );
      }

      await logAudit(
        'SECTION_TEACHER_ASSIGNED',
        'Academics',
        `Assigned ${teacher.nameEn} (${teacher.employeeCode}) as Class Teacher for ${className} - Section ${section}`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${CLASS_BN[className] || className} (${section}) — শ্রেণি শিক্ষক সংরক্ষিত`
            : `Class teacher saved for ${className} (${section})`,
        message: language === 'bn' ? teacher.nameBn : teacher.nameEn,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সংরক্ষণ ব্যর্থ হয়েছে' : 'Assignment Failed',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleUpdateRoom = async (row: SectionRow, nextRoom: string) => {
    const trimmed = nextRoom.trim().slice(0, 40);
    if (!row.assignment || trimmed === (row.assignment.roomNo || '')) return;
    setSavingKey(row.key);
    try {
      await updateRecord('section_teachers', row.assignment.id, { roomNo: trimmed });
      pushToast({
        title:
          language === 'bn'
            ? `${CLASS_BN[row.className] || row.className} (${row.section}) কক্ষ হালনাগাদ হয়েছে`
            : `Updated homeroom for ${row.className} (${row.section})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleAutoAssignUnassigned = async () => {
    if (!canAssignClassTeacher || eligibleTeachers.length === 0) return;
    const unassigned = sectionRows.filter((r) => !r.assignment);
    if (unassigned.length === 0) return;

    const teachingPool = eligibleTeachers.filter(
      (s) => s.role === 'teacher' || s.role === 'principal' || s.role === 'vice_principal'
    );
    const pool = teachingPool.length > 0 ? teachingPool : eligibleTeachers;

    setAutoAssigning(true);
    try {
      for (let idx = 0; idx < unassigned.length; idx += 1) {
        const row = unassigned[idx];
        const teacher = pool[idx % pool.length];
        const roomNo = `Room ${101 + idx}`;
        const docId = makeSectionDocId(row.className, row.section);
        await createRecord(
          'section_teachers',
          {
            className: row.className.slice(0, 50),
            section: row.section.slice(0, 30),
            teacherId: teacher.id,
            teacherCode: teacher.employeeCode.slice(0, 40),
            teacherNameBn: teacher.nameBn.slice(0, 120),
            teacherNameEn: teacher.nameEn.slice(0, 120),
            roomNo,
            academicYear: (data.school?.academicYear || '2026').slice(0, 20),
          },
          docId
        );
      }
      await logAudit(
        'SECTION_TEACHERS_AUTO_ASSIGNED',
        'Academics',
        `Auto-assigned class teachers to ${unassigned.length} unassigned section(s)`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${formatNumber(unassigned.length, 'bn')}টি শাখায় শ্রেণি শিক্ষক নিয়োগ সম্পন্ন`
            : `Assigned class teachers to ${unassigned.length} section(s)`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setAutoAssigning(false);
    }
  };

  const handleAssignModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignForm.teacherId) return;
    await saveSectionTeacher(
      assignForm.className,
      assignForm.section,
      assignForm.teacherId,
      assignForm.roomNo
    );
    setAssignModal(false);
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('academics', {
        ...subForm,
        fullMarks: Math.round(Number(subForm.fullMarks) || 100),
        passMarks: Math.round(Number(subForm.passMarks) || 33),
        syllabusProgress: Math.min(100, Math.max(0, Math.round(Number(subForm.syllabusProgress) || 0))),
      });
      pushToast({ title: language === 'bn' ? 'নতুন বিষয় যুক্ত হয়েছে' : 'Subject added', type: 'success' });
      setSubModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleProgressBump = async (id: string, current: number) => {
    const next = Math.min(100, current + 10);
    try {
      await updateRecord('academics', id, { syllabusProgress: next });
      pushToast({ title: `${language === 'bn' ? 'সিলেবাস অগ্রগতি:' : 'Syllabus progress:'} ${next}%`, type: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleAddRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('routines', routineForm);
      pushToast({ title: language === 'bn' ? 'ক্লাস রুটিন স্লট সংরক্ষিত হয়েছে' : 'Routine slot saved', type: 'success' });
      setRoutineModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const teacherWorkload = useMemo(() => {
    const map = new Map<string, { name: string; code: string; sections: string[] }>();
    for (const st of data.sectionTeachers) {
      const entry = map.get(st.teacherId) || {
        name: language === 'bn' ? st.teacherNameBn : st.teacherNameEn,
        code: st.teacherCode || '',
        sections: [],
      };
      const clsLabel = language === 'bn' ? CLASS_BN[st.className] || st.className : st.className;
      entry.sections.push(`${clsLabel} (${st.section})`);
      map.set(st.teacherId, entry);
    }
    return Array.from(map.values());
  }, [data.sectionTeachers, language]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'একাডেমিক, শ্রেণি শিক্ষক ও রুটিন' : 'Academics, Class Teachers & Routine'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? `শিক্ষাবর্ষ ${data.school?.academicYear || '2026'} · প্রতিটি শাখার শ্রেণি শিক্ষক, এনসিটিবি সিলেবাস ও রুটিন`
              : `Academic Year ${data.school?.academicYear || '2026'} · Section class teachers, NCTB curriculum & timetables`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 gap-0.5">
            {[
              { id: 'teachers', label: language === 'bn' ? 'শ্রেণি শিক্ষক' : 'Class Teachers', icon: UserCheck },
              { id: 'substitutions', label: language === 'bn' ? 'বদলি শিক্ষক' : 'Substitute', icon: UserX },
              { id: 'diary', label: language === 'bn' ? 'ডায়েরি ও আচরণ' : 'Diary & Conduct', icon: BookMarked },
              { id: 'subjects', label: language === 'bn' ? 'বিষয় ও সিলেবাস' : 'Subjects', icon: BookOpen },
              { id: 'routine', label: language === 'bn' ? 'ক্লাস রুটিন' : 'Routine', icon: Clock },
              { id: 'calendar', label: language === 'bn' ? 'ক্যালেন্ডার' : 'Calendar', icon: CalendarDays },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <item.icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            ))}
          </div>
          {onOpenAi && canEdit && (
            <button
              type="button"
              onClick={onOpenAi}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {language === 'bn' ? 'এআই রুটিন জেনারেটর' : 'AI Routine Generator'}
            </button>
          )}
        </div>
      </div>

      {tab !== 'calendar' && tab !== 'substitutions' && tab !== 'diary' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
            {CLASSES_LIST.map((c) => (
              <option key={c} value={c}>{language === 'bn' ? CLASS_BN[c] : c}</option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'teachers' && canAssignClassTeacher && sectionStats.unassigned > 0 && (
              <button
                type="button"
                disabled={autoAssigning || eligibleTeachers.length === 0}
                onClick={() => void handleAutoAssignUnassigned()}
                className="inline-flex items-center gap-1.5 rounded-lg glass-control px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {autoAssigning
                  ? language === 'bn'
                    ? 'নিয়োগ হচ্ছে...'
                    : 'Assigning...'
                  : language === 'bn'
                  ? `অনির্ধারিত ${formatNumber(sectionStats.unassigned, 'bn')}টি শাখায় স্বয়ংক্রিয় নিয়োগ`
                  : `Auto-Assign ${sectionStats.unassigned} Unassigned`}
              </button>
            )}

            {tab === 'teachers' && canAssignClassTeacher && (
              <button
                type="button"
                onClick={() => {
                  setAssignForm({
                    className: selectedClass !== 'All' ? selectedClass : 'Class 9',
                    section: 'A',
                    teacherId: eligibleTeachers[0]?.id || '',
                    roomNo: 'Room 201',
                  });
                  setAssignModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {language === 'bn' ? 'নতুন শাখায় শিক্ষক নিয়োগ' : 'Assign Section Teacher'}
              </button>
            )}

            {tab !== 'teachers' && canEdit && (
              <button
                type="button"
                onClick={() => (tab === 'subjects' ? setSubModal(true) : setRoutineModal(true))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tab === 'subjects'
                  ? language === 'bn' ? 'নতুন বিষয় যোগ' : 'Add Subject'
                  : language === 'bn' ? 'রুটিন স্লট যোগ' : 'Add Routine Slot'}
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'teachers' && (
        <div className="space-y-6">
          {/* Summary Bar */}
          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'মোট সক্রিয় শাখা' : 'Total Active Sections'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-950 dark:text-white">
                {formatNumber(sectionStats.total, language)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'শ্রেণি শিক্ষক নিয়োজিত' : 'Sections Assigned'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatNumber(sectionStats.assigned, language)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'শ্রেণি শিক্ষক অনির্ধারিত' : 'Pending Assignment'}
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-amber-600 dark:text-amber-400">
                {formatNumber(sectionStats.unassigned, language)}
              </p>
            </div>
          </div>

          {/* Section Class Teacher Assignment Table */}
          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{language === 'bn' ? 'শ্রেণি ও শাখা' : 'Class & Section'}</th>
                    <th className="px-4 py-3 text-right">{language === 'bn' ? 'শিক্ষার্থী' : 'Students'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'কক্ষ নম্বর' : 'Homeroom'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'নির্ধারিত শ্রেণি শিক্ষক' : 'Assigned Class Teacher'}</th>
                    <th className="px-4 py-3">{language === 'bn' ? 'অবস্থা' : 'Status'}</th>
                    {canAssignClassTeacher && (
                      <th className="px-4 py-3 text-right">{language === 'bn' ? 'কার্যক্রম' : 'Action'}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSections.map((row) => {
                    const isSaving = savingKey === row.key;
                    const assigned = row.assignment;
                    return (
                      <tr key={row.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {language === 'bn' ? CLASS_BN[row.className] || row.className : row.className}
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span>
                              {language === 'bn' ? `শাখা ${row.section}` : `Section ${row.section}`}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {formatNumber(row.subjectCount, language)}{' '}
                            {language === 'bn' ? 'টি বিষয়' : 'subjects'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {formatNumber(row.studentCount, language)}
                        </td>
                        <td className="px-4 py-3">
                          {canAssignClassTeacher && assigned ? (
                            <input
                              type="text"
                              defaultValue={assigned.roomNo || ''}
                              key={`${assigned.id}-${assigned.roomNo || ''}`}
                              onBlur={(e) => void handleUpdateRoom(row, e.target.value)}
                              placeholder="Room 201"
                              className="w-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/70 px-2.5 py-1 text-xs font-mono text-slate-800 dark:text-slate-100"
                            />
                          ) : (
                            <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                              {assigned?.roomNo || '—'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {canAssignClassTeacher ? (
                            <select
                              value={assigned?.teacherId || ''}
                              disabled={isSaving}
                              onChange={(e) =>
                                void saveSectionTeacher(row.className, row.section, e.target.value)
                              }
                              aria-label={`Class teacher for ${row.className} Section ${row.section}`}
                              className="w-full max-w-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 disabled:opacity-50"
                            >
                              <option value="">
                                {language === 'bn' ? '— শ্রেণি শিক্ষক নির্বাচন করুন —' : '— Select Class Teacher —'}
                              </option>
                              {eligibleTeachers.map((teacher) => (
                                <option key={teacher.id} value={teacher.id}>
                                  {language === 'bn' ? teacher.nameBn : teacher.nameEn} ({teacher.employeeCode})
                                </option>
                              ))}
                            </select>
                          ) : assigned ? (
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-white text-xs">
                                {language === 'bn' ? assigned.teacherNameBn : assigned.teacherNameEn}
                              </p>
                              {assigned.teacherCode && (
                                <p className="text-[11px] font-mono text-slate-500">
                                  {assigned.teacherCode}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {language === 'bn' ? 'নির্ধারিত নয়' : 'Not assigned'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                          {isSaving ? (
                            <span className="text-blue-600 dark:text-blue-400">
                              {language === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'}
                            </span>
                          ) : assigned ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {language === 'bn' ? 'নিয়োজিত' : 'Assigned'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                              <AlertCircle className="w-3.5 h-3.5" />
                              {language === 'bn' ? 'অনির্ধারিত' : 'Unassigned'}
                            </span>
                          )}
                        </td>
                        {canAssignClassTeacher && (
                          <td className="px-4 py-3 text-right">
                            {assigned ? (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() =>
                                  void saveSectionTeacher(row.className, row.section, '')
                                }
                                title={language === 'bn' ? 'নিয়োগ বাতিল করুন' : 'Clear assignment'}
                                className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer disabled:opacity-40"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {filteredSections.length === 0 && (
                    <tr>
                      <td
                        colSpan={canAssignClassTeacher ? 6 : 5}
                        className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        {language === 'bn'
                          ? 'এই শ্রেণিতে এখনো কোনো শাখা পাওয়া যায়নি। উপরের বাটনে ক্লিক করে শাখা ও শ্রেণি শিক্ষক যোগ করুন।'
                          : 'No sections found for this class yet. Click "Assign Section Teacher" above to create one.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Teacher Responsibility Overview */}
          {teacherWorkload.length > 0 && (
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                {language === 'bn' ? 'শিক্ষকভিত্তিক দায়িত্বপ্রাপ্ত শাখা' : 'Sections by Class Teacher'}
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {teacherWorkload.map((item) => (
                  <div
                    key={`${item.name}-${item.code}`}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">{item.name}</span>
                      {item.code && (
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          · {item.code}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 font-medium">
                      {item.sections.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'substitutions' && <SubstituteTeacherPanel />}

      {tab === 'diary' && <StudentDiaryBehaviorPanel />}

      {tab === 'subjects' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSubjects.map((sub) => (
            <div key={sub.id} className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-mono text-blue-700 dark:text-blue-400">
                      {sub.subjectCode || 'NCTB'} · {language === 'bn' ? CLASS_BN[sub.className] || sub.className : sub.className} ({sub.section || 'A'})
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">{sub.subjectName}</h3>
                  </div>
                  {['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole) && (
                    <button type="button" onClick={() => void deleteRecord('academics', sub.id)} className="text-slate-400 hover:text-red-600 p-1">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                  {language === 'bn' ? 'শিক্ষক:' : 'Teacher:'} <span className="font-medium text-slate-800 dark:text-slate-200">{sub.teacherName}</span>
                </p>
                <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                  Full: {sub.fullMarks} · Pass: {sub.passMarks} · {sub.group || 'General'}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-500">{language === 'bn' ? 'সিলেবাস সমাপ্তি' : 'Syllabus Progress'}</span>
                  <span className="font-mono font-bold text-blue-700 dark:text-blue-400">{sub.syllabusProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${sub.syllabusProgress}%` }} />
                </div>
                {canEdit && sub.syllabusProgress < 100 && (
                  <button
                    type="button"
                    onClick={() => void handleProgressBump(sub.id, sub.syllabusProgress)}
                    className="mt-3 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    +10% {language === 'bn' ? 'অগ্রগতি হালনাগাদ করুন' : 'Update Progress'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'routine' && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3">{language === 'bn' ? 'বার' : 'Day'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'সময় (Period)' : 'Period'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'শ্রেণি' : 'Class'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'বিষয়' : 'Subject'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'শিক্ষক' : 'Teacher'}</th>
                  <th className="px-4 py-3">{language === 'bn' ? 'কক্ষ' : 'Room'}</th>
                  {['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole) && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRoutines.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      {language === 'bn' ? DAYS_BN[r.day] || r.day : r.day}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-blue-700 dark:text-blue-400">{r.period}</td>
                    <td className="px-4 py-3 text-xs">{language === 'bn' ? CLASS_BN[r.className] || r.className : r.className} ({r.section || 'A'})</td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{r.subjectName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{r.teacherName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.roomNo}</td>
                    {['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole) && (
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => void deleteRecord('routines', r.id)} className="text-slate-400 hover:text-red-600 p-1">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'calendar' && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">
            {language === 'bn' ? 'বাংলাদেশ সরকারি ও একাডেমিক ছুটির তালিকা ২০২৬' : 'Bangladesh Academic Holidays 2026'}
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {BD_HOLIDAYS_2026.map((h) => (
              <div key={h.date} className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{language === 'bn' ? h.nameBn : h.nameEn}</p>
                  <p className="text-xs text-slate-500">{language === 'bn' ? h.nameEn : h.nameBn}</p>
                </div>
                <span className="font-mono text-xs tabular-nums text-blue-700 dark:text-blue-400 font-semibold">{h.date}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assign Section Teacher Modal */}
      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl glass-elevated p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'শাখায় শ্রেণি শিক্ষক নিয়োগ' : 'Assign Section Class Teacher'}
              </h3>
              <button type="button" onClick={() => setAssignModal(false)} className="cursor-pointer">
                <X className="w-5 h-5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" />
              </button>
            </div>
            <form onSubmit={handleAssignModalSubmit} className="mt-4 space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'শ্রেণি' : 'Class'}
                  </label>
                  <select
                    value={assignForm.className}
                    onChange={(e) => setAssignForm({ ...assignForm, className: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    {CLASSES_LIST.map((c) => (
                      <option key={c} value={c}>
                        {language === 'bn' ? CLASS_BN[c] || c : c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {language === 'bn' ? 'শাখা' : 'Section'}
                  </label>
                  <select
                    value={assignForm.section}
                    onChange={(e) => setAssignForm({ ...assignForm, section: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    {SECTIONS_LIST.map((s) => (
                      <option key={s} value={s}>
                        {language === 'bn' ? `শাখা ${s}` : `Section ${s}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'শ্রেণি শিক্ষক নির্বাচন করুন' : 'Select Class Teacher'}
                </label>
                <select
                  required
                  value={assignForm.teacherId}
                  onChange={(e) => setAssignForm({ ...assignForm, teacherId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">
                    {language === 'bn' ? 'শিক্ষক নির্বাচন করুন...' : 'Choose a teacher...'}
                  </option>
                  {eligibleTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {language === 'bn' ? t.nameBn : t.nameEn} · {t.designation} ({t.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'হোমরুম / কক্ষ নম্বর' : 'Homeroom / Room No.'}
                </label>
                <input
                  type="text"
                  value={assignForm.roomNo}
                  onChange={(e) => setAssignForm({ ...assignForm, roomNo: e.target.value })}
                  placeholder="Room 201"
                  maxLength={40}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={!assignForm.teacherId}
                  className="rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'সংরক্ষণ করুন' : 'Save Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Subject Modal */}
      {subModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'নতুন এনসিটিবি বিষয় যোগ' : 'Add NCTB Subject'}</h3>
              <button type="button" onClick={() => setSubModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleAddSubject} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <select value={subForm.className} onChange={(e) => setSubForm({ ...subForm, className: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {CLASSES_LIST.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input placeholder="Code (e.g. BIO-138)" value={subForm.subjectCode} onChange={(e) => setSubForm({ ...subForm, subjectCode: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <input required placeholder={language === 'bn' ? 'বিষয়ের নাম (যেমন: জীববিজ্ঞান)' : 'Subject Name'} value={subForm.subjectName} onChange={(e) => setSubForm({ ...subForm, subjectName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder={language === 'bn' ? 'বিষয় শিক্ষকের নাম' : 'Assigned Teacher'} value={subForm.teacherName} onChange={(e) => setSubForm({ ...subForm, teacherName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min={10} max={200} value={subForm.fullMarks} onChange={(e) => setSubForm({ ...subForm, fullMarks: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" placeholder="Full Marks" />
                <input type="number" min={0} max={100} value={subForm.syllabusProgress} onChange={(e) => setSubForm({ ...subForm, syllabusProgress: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" placeholder="Progress %" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSubModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Routine Modal */}
      {routineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'ক্লাস রুটিন স্লট যোগ' : 'Add Class Routine Slot'}</h3>
              <button type="button" onClick={() => setRoutineModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleAddRoutine} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <select value={routineForm.day} onChange={(e) => setRoutineForm({ ...routineForm, day: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {DAYS_OF_WEEK.map((d) => <option key={d} value={d}>{language === 'bn' ? DAYS_BN[d] : d}</option>)}
                </select>
                <input required value={routineForm.period} onChange={(e) => setRoutineForm({ ...routineForm, period: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" placeholder="09:15 - 10:00" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={routineForm.className} onChange={(e) => setRoutineForm({ ...routineForm, className: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {CLASSES_LIST.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={routineForm.section} onChange={(e) => setRoutineForm({ ...routineForm, section: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {SECTIONS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <input required placeholder="Subject Name" value={routineForm.subjectName} onChange={(e) => setRoutineForm({ ...routineForm, subjectName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Teacher" value={routineForm.teacherName} onChange={(e) => setRoutineForm({ ...routineForm, teacherName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input required placeholder="Room No" value={routineForm.roomNo} onChange={(e) => setRoutineForm({ ...routineForm, roomNo: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRoutineModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-4 py-2 text-xs font-semibold">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
