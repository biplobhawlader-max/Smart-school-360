import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Building2,
  CheckSquare,
  Download,
  FileCheck2,
  Grid3X3,
  IdCard,
  LayoutGrid,
  Plus,
  Printer,
  Search,
  Shuffle,
  Square,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import { InstitutionLogo } from '../components/InstitutionLogo';
import { useSchool } from '../context/SchoolContext';
import { ASSETS } from '../lib/seedData';
import {
  CLASS_BN,
  CLASSES_LIST,
  exportToCSV,
  exportToExcel,
  formatBDDate,
  getTodayISO,
  SECTIONS_LIST,
  toBnDigits,
} from '../lib/utils';
import { StaffMember, Student } from '../types';

type StudioTab = 'id_cards' | 'admit_cards' | 'seat_plan';
type CardTheme = 'orange' | 'navy' | 'emerald';
type AllocationStrategy = 'interleaved' | 'sequential' | 'zigzag';
type SeatPlanViewMode = 'room_map' | 'summary' | 'desk_stickers';

interface ExamRoomConfig {
  id: string;
  name: string;
  building: string;
  columns: number;
  benchesPerCol: number;
  seatsPerBench: 1 | 2 | 3;
  invigilator: string;
}

interface SeatAssignment {
  roomId: string;
  roomName: string;
  building: string;
  invigilator: string;
  colIndex: number;
  benchIndex: number;
  benchCode: string;
  seatPosition: string;
  student: Student;
}

const DEFAULT_ROOMS: ExamRoomConfig[] = [
  {
    id: 'room_101',
    name: 'Room 101 (পদ্মা হল)',
    building: 'Academic Building A',
    columns: 3,
    benchesPerCol: 4,
    seatsPerBench: 2,
    invigilator: '',
  },
  {
    id: 'room_102',
    name: 'Room 102 (মেঘনা হল)',
    building: 'Academic Building A',
    columns: 3,
    benchesPerCol: 4,
    seatsPerBench: 2,
    invigilator: '',
  },
  {
    id: 'room_103',
    name: 'Room 103 (যমুনা হল)',
    building: 'Academic Building B',
    columns: 2,
    benchesPerCol: 5,
    seatsPerBench: 2,
    invigilator: '',
  },
];

const ROOMS_STORAGE_KEY = 'ss360_exam_seat_rooms_v1';

const CARD_THEME_STYLES: Record<
  CardTheme,
  {
    header: string;
    accentText: string;
    border: string;
    softBg: string;
    labelBn: string;
    labelEn: string;
  }
> = {
  orange: {
    header: 'bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 text-white',
    accentText: 'text-orange-700',
    border: 'border-orange-300',
    softBg: 'bg-orange-50',
    labelBn: 'অরেঞ্জ থিম',
    labelEn: 'Orange 3D',
  },
  navy: {
    header: 'bg-gradient-to-r from-slate-900 via-blue-900 to-indigo-800 text-white',
    accentText: 'text-blue-800',
    border: 'border-blue-300',
    softBg: 'bg-blue-50',
    labelBn: 'নেভি ব্লু',
    labelEn: 'Classic Navy',
  },
  emerald: {
    header: 'bg-gradient-to-r from-emerald-800 via-teal-700 to-emerald-600 text-white',
    accentText: 'text-emerald-800',
    border: 'border-emerald-300',
    softBg: 'bg-emerald-50',
    labelBn: 'পান্না সবুজ',
    labelEn: 'Emerald',
  },
};

const CLASS_BADGE_COLORS = [
  'bg-orange-100 text-orange-900 border-orange-300',
  'bg-sky-100 text-sky-900 border-sky-300',
  'bg-emerald-100 text-emerald-900 border-emerald-300',
  'bg-violet-100 text-violet-900 border-violet-300',
  'bg-amber-100 text-amber-900 border-amber-300',
  'bg-rose-100 text-rose-900 border-rose-300',
  'bg-teal-100 text-teal-900 border-teal-300',
];

function getSeatPositionLabel(idx: number, total: number, lang: 'bn' | 'en'): string {
  if (total === 1) return lang === 'bn' ? 'একক' : 'Single';
  if (total === 2) return idx === 0 ? (lang === 'bn' ? 'বাম' : 'Left') : lang === 'bn' ? 'ডান' : 'Right';
  if (idx === 0) return lang === 'bn' ? 'বাম' : 'Left';
  if (idx === 1) return lang === 'bn' ? 'মাঝ' : 'Mid';
  return lang === 'bn' ? 'ডান' : 'Right';
}

export const CardsAndSeatPlanModule: React.FC = () => {
  const { data, language, effectiveRole, pushToast, logAudit } = useSchool();

  const [activeTab, setActiveTab] = useState<StudioTab>('id_cards');

  // --- Shared Filters ---
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');

  // --- Tab 1: ID Card Studio State ---
  const [idTargetType, setIdTargetType] = useState<'student' | 'staff'>('student');
  const [cardTheme, setCardTheme] = useState<CardTheme>('orange');
  const [cardLayout, setCardLayout] = useState<'portrait' | 'landscape'>('portrait');
  const [showBackSide, setShowBackSide] = useState(false);
  const [validUntil, setValidUntil] = useState('31 Dec 2026');
  const [selectedIdKeys, setSelectedIdKeys] = useState<string[]>([]);

  // --- Tab 2: Admit Card Studio State ---
  const [selectedExamId, setSelectedExamId] = useState<string>(data.exams[0]?.id || 'custom');
  const [customExamTitle, setCustomExamTitle] = useState('');
  const [examCenter, setExamCenter] = useState(
    data.school?.nameBn || data.school?.nameEn || "Dreamer's School & College Campus"
  );
  const [reportingTime, setReportingTime] = useState('09:30 AM');
  const [admitPerPage, setAdmitPerPage] = useState<'2' | '1'>('2');
  const [includeRoutine, setIncludeRoutine] = useState(true);
  const [includeInstructions, setIncludeInstructions] = useState(true);
  const [customScheduleDates, setCustomScheduleDates] = useState<Record<string, { date: string; time: string }>>({});
  const [selectedAdmitStudentIds, setSelectedAdmitStudentIds] = useState<string[]>([]);

  // --- Tab 3: Seat Plan Studio State ---
  const [seatExamId, setSeatExamId] = useState<string>(data.exams[0]?.id || 'custom');
  const [seatSelectedClasses, setSeatSelectedClasses] = useState<string[]>(() => {
    const unique = Array.from(new Set(data.students.map((s) => s.className)));
    return unique.length > 0 ? unique.slice(0, 4) : ['Class 9', 'Class 10'];
  });
  const [allocationStrategy, setAllocationStrategy] = useState<AllocationStrategy>('interleaved');
  const [seatViewMode, setSeatViewMode] = useState<SeatPlanViewMode>('room_map');
  const [rooms, setRooms] = useState<ExamRoomConfig[]>(() => {
    try {
      const saved = localStorage.getItem(ROOMS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ExamRoomConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_ROOMS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(rooms));
    } catch {
      // Ignore quota errors
    }
  }, [rooms]);

  // Sync default selected exam when exams load
  useEffect(() => {
    if (data.exams.length > 0) {
      if (selectedExamId === 'custom' && !customExamTitle) {
        setSelectedExamId(data.exams[0].id);
      }
      if (seatExamId === 'custom') {
        setSeatExamId(data.exams[0].id);
      }
    }
  }, [data.exams, selectedExamId, customExamTitle, seatExamId]);

  // Sync seat classes when students load
  useEffect(() => {
    const available = Array.from(new Set(data.students.map((s) => s.className)));
    if (available.length > 0 && seatSelectedClasses.every((c) => !available.includes(c))) {
      setSeatSelectedClasses(available.slice(0, 4));
    }
  }, [data.students, seatSelectedClasses]);

  const schoolNameBn = data.school?.nameBn || 'ড্রিমার্স স্কুল অ্যান্ড কলেজ';
  const schoolNameEn = data.school?.nameEn || "Dreamer's School & College";
  const schoolEiin = data.school?.eiin || 'EIIN-161971';
  const schoolAddress = data.school?.address || 'ধানমন্ডি, ঢাকা-১২০৯';
  const schoolPhone = data.school?.phone || '+880 1711-004582';
  const academicYear = data.school?.academicYear || '2026';

  const canManageSeatPlan = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher'].includes(
    effectiveRole
  );

  // Filtered Students
  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.students]
      .filter((s) => {
        if (classFilter !== 'All' && s.className !== classFilter) return false;
        if (sectionFilter !== 'All' && s.section !== sectionFilter) return false;
        if (!q) return true;
        return (
          s.nameBn.toLowerCase().includes(q) ||
          s.nameEn.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          String(s.roll).includes(q)
        );
      })
      .sort((a, b) => {
        if (a.className !== b.className) return a.className.localeCompare(b.className);
        if (a.section !== b.section) return a.section.localeCompare(b.section);
        return a.roll - b.roll;
      });
  }, [data.students, classFilter, sectionFilter, search]);

  // Filtered Staff
  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.staff]
      .filter((emp) => {
        if (!q) return true;
        return (
          emp.nameBn.toLowerCase().includes(q) ||
          emp.nameEn.toLowerCase().includes(q) ||
          emp.employeeCode.toLowerCase().includes(q) ||
          emp.designation.toLowerCase().includes(q) ||
          emp.department.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode));
  }, [data.staff, search]);

  // Active ID Card items (either selected subset, or all filtered if none manually checked)
  const idCardStudents = useMemo(() => {
    if (selectedIdKeys.length === 0) return filteredStudents;
    return filteredStudents.filter((s) => selectedIdKeys.includes(s.id));
  }, [filteredStudents, selectedIdKeys]);

  const idCardStaff = useMemo(() => {
    if (selectedIdKeys.length === 0) return filteredStaff;
    return filteredStaff.filter((emp) => selectedIdKeys.includes(emp.id));
  }, [filteredStaff, selectedIdKeys]);

  const toggleIdKey = (id: string) => {
    setSelectedIdKeys((prev) => (prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]));
  };

  // --- Exam Selection ---
  const activeAdmitExam = useMemo(
    () => data.exams.find((e) => e.id === selectedExamId) || null,
    [data.exams, selectedExamId]
  );

  const resolvedAdmitExamTitle =
    customExamTitle.trim() ||
    activeAdmitExam?.title ||
    (language === 'bn' ? `বার্ষিক পরীক্ষা ${toBnDigits(academicYear)}` : `Annual Examination ${academicYear}`);

  const admitStudents = useMemo(() => {
    if (selectedAdmitStudentIds.length === 0) return filteredStudents;
    return filteredStudents.filter((s) => selectedAdmitStudentIds.includes(s.id));
  }, [filteredStudents, selectedAdmitStudentIds]);

  const toggleAdmitStudent = (id: string) => {
    setSelectedAdmitStudentIds((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]
    );
  };

  // Subject schedule helper for Admit Cards
  const classSubjectsMap = useMemo(() => {
    const map = new Map<string, Array<{ code: string; name: string; defaultDate: string; defaultTime: string }>>();
    const baseStart = activeAdmitExam?.startDate || getTodayISO();
    const startMs = Date.parse(baseStart) || Date.now();

    for (const sub of data.academics) {
      const list = map.get(sub.className) || [];
      const dayOffset = list.length * 2;
      const d = new Date(startMs + dayOffset * 86400000);
      const iso = d.toISOString().slice(0, 10);
      list.push({
        code: sub.subjectCode || `SUB-${101 + list.length}`,
        name: sub.subjectName,
        defaultDate: iso,
        defaultTime: '10:00 AM - 01:00 PM',
      });
      map.set(sub.className, list);
    }
    return map;
  }, [data.academics, activeAdmitExam?.startDate]);

  // All distinct subjects shown for quick routine editor
  const editableRoutineSubjects = useMemo(() => {
    const seen = new Map<string, { key: string; className: string; code: string; name: string; date: string; time: string }>();
    for (const st of admitStudents) {
      const subs = classSubjectsMap.get(st.className) || [];
      for (const s of subs) {
        const key = `${st.className}__${s.name}`;
        if (!seen.has(key)) {
          const override = customScheduleDates[key];
          seen.set(key, {
            key,
            className: st.className,
            code: s.code,
            name: s.name,
            date: override?.date || s.defaultDate,
            time: override?.time || s.defaultTime,
          });
        }
      }
    }
    return Array.from(seen.values());
  }, [admitStudents, classSubjectsMap, customScheduleDates]);

  // --- Seat Plan Computation Engine ---
  const activeSeatExam = useMemo(
    () => data.exams.find((e) => e.id === seatExamId) || null,
    [data.exams, seatExamId]
  );

  const seatPoolStudents = useMemo(() => {
    return data.students
      .filter((s) => s.status === 'Active' && seatSelectedClasses.includes(s.className))
      .sort((a, b) => {
        if (a.className !== b.className) return a.className.localeCompare(b.className);
        if (a.section !== b.section) return a.section.localeCompare(b.section);
        return a.roll - b.roll;
      });
  }, [data.students, seatSelectedClasses]);

  const totalSeatCapacity = useMemo(
    () => rooms.reduce((sum, r) => sum + r.columns * r.benchesPerCol * r.seatsPerBench, 0),
    [rooms]
  );

  const classColorMap = useMemo(() => {
    const map = new Map<string, string>();
    CLASSES_LIST.forEach((cls, idx) => {
      map.set(cls, CLASS_BADGE_COLORS[idx % CLASS_BADGE_COLORS.length]);
    });
    return map;
  }, []);

  const seatPlanResult = useMemo(() => {
    // Prepare ordered student queue based on selected strategy
    let ordered: Student[] = [];

    if (allocationStrategy === 'sequential') {
      ordered = [...seatPoolStudents];
    } else {
      // Group by class for anti-cheating interleaving or zigzag
      const byClass = new Map<string, Student[]>();
      for (const st of seatPoolStudents) {
        const arr = byClass.get(st.className) || [];
        arr.push(st);
        byClass.set(st.className, arr);
      }
      const queues = Array.from(byClass.values());
      if (allocationStrategy === 'zigzag') {
        // Reverse every alternate class queue for extra separation
        queues.forEach((q, idx) => {
          if (idx % 2 === 1) q.reverse();
        });
      }
      let remaining = true;
      while (remaining) {
        remaining = false;
        for (const q of queues) {
          const next = q.shift();
          if (next) {
            ordered.push(next);
            remaining = true;
          }
        }
      }
    }

    const assignments: SeatAssignment[] = [];
    const assignmentByStudentId = new Map<string, SeatAssignment>();
    let cursor = 0;

    for (const room of rooms) {
      let benchCounter = 1;
      for (let col = 0; col < room.columns; col++) {
        for (let row = 0; row < room.benchesPerCol; row++) {
          const benchCode = `C${col + 1}-B${row + 1}`;
          for (let sIdx = 0; sIdx < room.seatsPerBench; sIdx++) {
            if (cursor >= ordered.length) break;
            const st = ordered[cursor++];
            const seatPos = getSeatPositionLabel(sIdx, room.seatsPerBench, language);
            const record: SeatAssignment = {
              roomId: room.id,
              roomName: room.name,
              building: room.building,
              invigilator: room.invigilator,
              colIndex: col,
              benchIndex: row,
              benchCode: `${benchCode} (#${benchCounter})`,
              seatPosition: seatPos,
              student: st,
            };
            assignments.push(record);
            assignmentByStudentId.set(st.id, record);
          }
          benchCounter++;
        }
      }
    }

    const unseated = ordered.slice(cursor);
    return { assignments, assignmentByStudentId, unseated };
  }, [seatPoolStudents, rooms, allocationStrategy, language]);

  const roomSummaries = useMemo(() => {
    return rooms.map((room) => {
      const roomSeats = seatPlanResult.assignments.filter((a) => a.roomId === room.id);
      const capacity = room.columns * room.benchesPerCol * room.seatsPerBench;
      const byClass = new Map<string, number[]>();
      for (const s of roomSeats) {
        const rolls = byClass.get(s.student.className) || [];
        rolls.push(s.student.roll);
        byClass.set(s.student.className, rolls);
      }
      const classBreakdown = Array.from(byClass.entries()).map(([cls, rolls]) => {
        const sorted = [...rolls].sort((a, b) => a - b);
        return {
          className: cls,
          count: sorted.length,
          minRoll: sorted[0],
          maxRoll: sorted[sorted.length - 1],
        };
      });
      return {
        room,
        capacity,
        seatedCount: roomSeats.length,
        seats: roomSeats,
        classBreakdown,
      };
    });
  }, [rooms, seatPlanResult.assignments]);

  const addExamRoom = () => {
    const nextNum = 101 + rooms.length;
    setRooms((prev) => [
      ...prev,
      {
        id: `room_${Date.now()}`,
        name: `Room ${nextNum}`,
        building: 'Academic Building A',
        columns: 3,
        benchesPerCol: 4,
        seatsPerBench: 2,
        invigilator: '',
      },
    ]);
  };

  const updateRoom = (id: string, patch: Partial<ExamRoomConfig>) => {
    setRooms((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRoom = (id: string) => {
    if (rooms.length <= 1) return;
    setRooms((prev) => prev.filter((r) => r.id !== id));
  };

  const handlePrint = async (label: string) => {
    try {
      await logAudit('PRINT_DOCUMENT', 'Cards & Seat Plan', `Printed ${label}`);
    } catch {
      // Non-blocking audit log
    }
    window.print();
  };

  const handleExportSeatPlan = (format: 'csv' | 'excel') => {
    const headers = [
      'Room',
      'Building',
      'Invigilator',
      'Bench',
      'Seat',
      'Student ID',
      'Student Name (BN)',
      'Student Name (EN)',
      'Class',
      'Section',
      'Roll',
    ];
    const rows = seatPlanResult.assignments.map((a) => [
      a.roomName,
      a.building,
      a.invigilator || 'TBA',
      a.benchCode,
      a.seatPosition,
      a.student.studentCode,
      a.student.nameBn,
      a.student.nameEn,
      a.student.className,
      a.student.section,
      a.student.roll,
    ]);
    if (format === 'excel') {
      exportToExcel('exam-seat-plan.xls', `${schoolNameEn} - Exam Seat Plan`, headers, rows);
    } else {
      exportToCSV('exam-seat-plan.csv', headers, rows);
    }
    pushToast({
      title: language === 'bn' ? 'সিটপ্ল্যান ডাউনলোড সম্পন্ন হয়েছে' : 'Seat plan exported',
      type: 'success',
    });
  };

  const theme = CARD_THEME_STYLES[cardTheme];

  return (
    <div className="space-y-6">
      {/* Top Studio Header + Tab Bar (Hidden on Print) */}
      <div className="no-print flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn'
              ? 'আইডি কার্ড, এডমিট কার্ড ও সিটপ্ল্যান জেনারেটর'
              : 'ID Card, Admit Card & Seat Plan Studio'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'শিক্ষার্থী ও শিক্ষকদের ব্যাচ আইডি কার্ড, পরীক্ষার প্রবেশপত্র এবং অ্যান্টি-চিটিং হল সিটপ্ল্যান তৈরি ও প্রিন্ট করুন।'
              : 'Generate print-ready batch ID cards, official exam admit cards with routine, and anti-cheating exam hall seat plans.'}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center p-1 rounded-xl glass-control gap-1 self-start">
          {[
            {
              id: 'id_cards' as const,
              icon: IdCard,
              label: language === 'bn' ? 'আইডি কার্ড' : 'ID Cards',
            },
            {
              id: 'admit_cards' as const,
              icon: FileCheck2,
              label: language === 'bn' ? 'এডমিট কার্ড' : 'Admit Cards',
            },
            ...(canManageSeatPlan
              ? [
                  {
                    id: 'seat_plan' as const,
                    icon: Grid3X3,
                    label: language === 'bn' ? 'সিটপ্ল্যান' : 'Seat Plan',
                  },
                ]
              : []),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === item.id
                  ? 'btn-3d-orange'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: ID CARD GENERATOR (STUDENTS + TEACHERS/STAFF)                  */}
      {/* ===================================================================== */}
      {activeTab === 'id_cards' && (
        <div className="space-y-5">
          {/* Controls Panel */}
          <div className="no-print glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIdTargetType('student');
                    setSelectedIdKeys([]);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    idTargetType === 'student'
                      ? 'btn-3d-orange'
                      : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {language === 'bn'
                    ? `শিক্ষার্থী আইডি কার্ড (${data.students.length})`
                    : `Student ID Cards (${data.students.length})`}
                </button>
                {canManageSeatPlan && (
                  <button
                    type="button"
                    onClick={() => {
                      setIdTargetType('staff');
                      setSelectedIdKeys([]);
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      idTargetType === 'staff'
                        ? 'btn-3d-orange'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {language === 'bn'
                      ? `শিক্ষক ও কর্মী আইডি কার্ড (${data.staff.length})`
                      : `Teacher & Staff ID Cards (${data.staff.length})`}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePrint(`ID Cards (${idTargetType})`)}
                  className="btn-3d-orange inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  {language === 'bn'
                    ? `প্রিন্ট / PDF (${idTargetType === 'student' ? idCardStudents.length : idCardStaff.length}টি)`
                    : `Print / Save PDF (${idTargetType === 'student' ? idCardStudents.length : idCardStaff.length})`}
                </button>
              </div>
            </div>

            {/* Filter + Design Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={language === 'bn' ? 'নাম, আইডি বা রোল খুঁজুন...' : 'Search name, ID, roll...'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>

              {idTargetType === 'student' && (
                <>
                  <select
                    value={classFilter}
                    onChange={(e) => {
                      setClassFilter(e.target.value);
                      setSelectedIdKeys([]);
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100"
                  >
                    <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                    {CLASSES_LIST.map((c) => (
                      <option key={c} value={c}>
                        {language === 'bn' ? CLASS_BN[c] || c : c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sectionFilter}
                    onChange={(e) => {
                      setSectionFilter(e.target.value);
                      setSelectedIdKeys([]);
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100"
                  >
                    <option value="All">{language === 'bn' ? 'সকল শাখা' : 'All Sections'}</option>
                    {SECTIONS_LIST.map((sec) => (
                      <option key={sec} value={sec}>
                        {language === 'bn' ? `শাখা ${sec}` : `Section ${sec}`}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <select
                value={cardTheme}
                onChange={(e) => setCardTheme(e.target.value as CardTheme)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100"
              >
                {(['orange', 'navy', 'emerald'] as CardTheme[]).map((k) => (
                  <option key={k} value={k}>
                    {language === 'bn' ? CARD_THEME_STYLES[k].labelBn : CARD_THEME_STYLES[k].labelEn}
                  </option>
                ))}
              </select>

              <select
                value={cardLayout}
                onChange={(e) => setCardLayout(e.target.value as 'portrait' | 'landscape')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100"
              >
                <option value="portrait">{language === 'bn' ? 'ভার্টিক্যাল কার্ড' : 'Portrait Layout'}</option>
                <option value="landscape">{language === 'bn' ? 'ল্যান্ডস্কেপ কার্ড' : 'Landscape Layout'}</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={showBackSide}
                    onChange={(e) => setShowBackSide(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-orange-600"
                  />
                  {language === 'bn' ? 'পেছনের অংশ (Back Side) যুক্ত করুন' : 'Include Back Side'}
                </label>

                <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <span>{language === 'bn' ? 'মেয়াদ:' : 'Valid Thru:'}</span>
                  <input
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-28 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {selectedIdKeys.length > 0
                    ? language === 'bn'
                      ? `${selectedIdKeys.length} জন নির্বাচিত`
                      : `${selectedIdKeys.length} selected`
                    : language === 'bn'
                    ? 'সকল ফিল্টারকৃত প্রদর্শিত হচ্ছে (নির্দিষ্ট করতে কার্ডে ক্লিক করুন)'
                    : 'Showing all filtered (click cards to pick specific ones)'}
                </span>
                {selectedIdKeys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIdKeys([])}
                    className="text-orange-700 dark:text-orange-400 font-semibold hover:underline cursor-pointer"
                  >
                    {language === 'bn' ? 'রিসেট' : 'Reset'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Printable ID Cards Grid */}
          {idTargetType === 'student' ? (
            idCardStudents.length === 0 ? (
              <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-500">
                {language === 'bn' ? 'কোনো শিক্ষার্থী পাওয়া যায়নি।' : 'No matching students found.'}
              </div>
            ) : (
              <div
                className={`grid gap-5 ${
                  cardLayout === 'portrait'
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3'
                    : 'grid-cols-1 md:grid-cols-2 print:grid-cols-2'
                }`}
              >
                {idCardStudents.map((st) => (
                  <React.Fragment key={st.id}>
                    <StudentIdCardItem
                      student={st}
                      schoolNameBn={schoolNameBn}
                      schoolNameEn={schoolNameEn}
                      schoolEiin={schoolEiin}
                      schoolAddress={schoolAddress}
                      schoolPhone={schoolPhone}
                      academicYear={academicYear}
                      validUntil={validUntil}
                      logoDataUrl={data.school?.branding?.logoDataUrl}
                      theme={theme}
                      layout={cardLayout}
                      selected={selectedIdKeys.includes(st.id)}
                      onToggle={() => toggleIdKey(st.id)}
                      language={language}
                    />
                    {showBackSide && (
                      <IdCardBackItem
                        code={st.studentCode}
                        holderName={st.nameEn}
                        emergencyContact={`${st.guardianName} (${st.guardianPhone})`}
                        schoolNameBn={schoolNameBn}
                        schoolNameEn={schoolNameEn}
                        schoolAddress={schoolAddress}
                        schoolPhone={schoolPhone}
                        validUntil={validUntil}
                        theme={theme}
                        layout={cardLayout}
                        language={language}
                      />
                    )}
                  </React.Fragment>
                ))}
              </div>
            )
          ) : idCardStaff.length === 0 ? (
            <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-500">
              {language === 'bn' ? 'কোনো শিক্ষক বা কর্মী পাওয়া যায়নি।' : 'No matching staff found.'}
            </div>
          ) : (
            <div
              className={`grid gap-5 ${
                cardLayout === 'portrait'
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3'
                  : 'grid-cols-1 md:grid-cols-2 print:grid-cols-2'
              }`}
            >
              {idCardStaff.map((emp) => (
                <React.Fragment key={emp.id}>
                  <StaffIdCardItem
                    staff={emp}
                    schoolNameBn={schoolNameBn}
                    schoolNameEn={schoolNameEn}
                    schoolEiin={schoolEiin}
                    academicYear={academicYear}
                    validUntil={validUntil}
                    logoDataUrl={data.school?.branding?.logoDataUrl}
                    theme={theme}
                    layout={cardLayout}
                    selected={selectedIdKeys.includes(emp.id)}
                    onToggle={() => toggleIdKey(emp.id)}
                    language={language}
                  />
                  {showBackSide && (
                    <IdCardBackItem
                      code={emp.employeeCode}
                      holderName={emp.nameEn}
                      emergencyContact={emp.phone || schoolPhone}
                      schoolNameBn={schoolNameBn}
                      schoolNameEn={schoolNameEn}
                      schoolAddress={schoolAddress}
                      schoolPhone={schoolPhone}
                      validUntil={validUntil}
                      theme={theme}
                      layout={cardLayout}
                      language={language}
                    />
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: EXAM ADMIT CARD GENERATOR                                      */}
      {/* ===================================================================== */}
      {activeTab === 'admit_cards' && (
        <div className="space-y-5">
          {/* Controls Panel */}
          <div className="no-print glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  {language === 'bn' ? 'পরীক্ষার প্রবেশপত্র (Admit Card) কনফিগারেশন' : 'Exam Admit Card Configuration'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {language === 'bn'
                    ? 'সিটপ্ল্যান তৈরি করা থাকলে প্রতিটি প্রবেশপত্রে শিক্ষার্থীর রুম ও সিট নম্বর স্বয়ংক্রিয়ভাবে যুক্ত হবে।'
                    : 'Assigned exam hall room & seat numbers from the Seat Plan automatically appear on each admit card.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePrint(`Admit Cards - ${resolvedAdmitExamTitle}`)}
                className="btn-3d-orange inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer self-start lg:self-center"
              >
                <Printer className="w-4 h-4" />
                {language === 'bn'
                  ? `এডমিট কার্ড প্রিন্ট / PDF (${admitStudents.length} জন)`
                  : `Print / PDF Admit Cards (${admitStudents.length})`}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'পরীক্ষা নির্বাচন করুন' : 'Select Examination'}
                </label>
                <select
                  value={selectedExamId}
                  onChange={(e) => setSelectedExamId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {data.exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.className})
                    </option>
                  ))}
                  <option value="custom">{language === 'bn' ? 'কাস্টম পরীক্ষার নাম লিখুন' : 'Custom Exam Title'}</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'কাস্টম শিরোনাম (ঐচ্ছিক)' : 'Custom Exam Title (Optional)'}
                </label>
                <input
                  value={customExamTitle}
                  onChange={(e) => setCustomExamTitle(e.target.value)}
                  placeholder={language === 'bn' ? 'যেমন: অর্ধবার্ষিক পরীক্ষা ২০২৬' : 'e.g. Half-Yearly Exam 2026'}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'পরীক্ষা কেন্দ্র (Exam Center)' : 'Exam Center'}
                </label>
                <input
                  value={examCenter}
                  onChange={(e) => setExamCenter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {language === 'bn' ? 'রিপোর্টিং সময়' : 'Reporting Time'}
                </label>
                <input
                  value={reportingTime}
                  onChange={(e) => setReportingTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={language === 'bn' ? 'শিক্ষার্থীর নাম, রোল বা আইডি...' : 'Search student name, roll, ID...'}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setSelectedAdmitStudentIds([]);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল শ্রেণি' : 'All Classes'}</option>
                {CLASSES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {language === 'bn' ? CLASS_BN[c] || c : c}
                  </option>
                ))}
              </select>
              <select
                value={sectionFilter}
                onChange={(e) => {
                  setSectionFilter(e.target.value);
                  setSelectedAdmitStudentIds([]);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100"
              >
                <option value="All">{language === 'bn' ? 'সকল শাখা' : 'All Sections'}</option>
                {SECTIONS_LIST.map((sec) => (
                  <option key={sec} value={sec}>
                    {language === 'bn' ? `শাখা ${sec}` : `Section ${sec}`}
                  </option>
                ))}
              </select>
              <select
                value={admitPerPage}
                onChange={(e) => setAdmitPerPage(e.target.value as '1' | '2')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100"
              >
                <option value="2">{language === 'bn' ? 'প্রতি পৃষ্ঠায় ২টি (কম্প্যাক্ট)' : '2 per A4 Page (Compact)'}</option>
                <option value="1">{language === 'bn' ? 'প্রতি পৃষ্ঠায় ১টি (বিস্তারিত)' : '1 per A4 Page (Full)'}</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={includeRoutine}
                    onChange={(e) => setIncludeRoutine(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-orange-600"
                  />
                  {language === 'bn' ? 'পরীক্ষার রুটিন টেবিল দেখান' : 'Show Exam Routine Table'}
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={includeInstructions}
                    onChange={(e) => setIncludeInstructions(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-orange-600"
                  />
                  {language === 'bn' ? 'পরীক্ষার্থীদের নির্দেশাবলি' : 'Examinee Instructions'}
                </label>
              </div>

              {selectedAdmitStudentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedAdmitStudentIds([])}
                  className="text-orange-700 dark:text-orange-400 font-semibold hover:underline cursor-pointer"
                >
                  {language === 'bn'
                    ? `নির্বাচন রিসেট (${selectedAdmitStudentIds.length} জন)`
                    : `Reset Selection (${selectedAdmitStudentIds.length})`}
                </button>
              )}
            </div>

            {/* Optional Quick Routine Date/Time Editor */}
            {includeRoutine && editableRoutineSubjects.length > 0 && (
              <details className="rounded-xl border border-orange-200/70 dark:border-slate-800 bg-orange-50/35 dark:bg-slate-950/50 p-3 text-xs">
                <summary className="font-semibold text-orange-800 dark:text-orange-300 cursor-pointer select-none">
                  {language === 'bn'
                    ? `বিষয়ভিত্তিক পরীক্ষার তারিখ ও সময় কাস্টমাইজ করুন (${editableRoutineSubjects.length}টি বিষয়)`
                    : `Customize Subject Exam Dates & Times (${editableRoutineSubjects.length} subjects)`}
                </summary>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                  {editableRoutineSubjects.map((item) => (
                    <div
                      key={item.key}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2"
                    >
                      <div className="flex-1 min-w-[140px]">
                        <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{item.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {language === 'bn' ? CLASS_BN[item.className] || item.className : item.className} · {item.code}
                        </p>
                      </div>
                      <input
                        type="date"
                        value={item.date}
                        onChange={(e) =>
                          setCustomScheduleDates((prev) => ({
                            ...prev,
                            [item.key]: { date: e.target.value, time: item.time },
                          }))
                        }
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-mono"
                      />
                      <input
                        value={item.time}
                        onChange={(e) =>
                          setCustomScheduleDates((prev) => ({
                            ...prev,
                            [item.key]: { date: item.date, time: e.target.value },
                          }))
                        }
                        className="w-36 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-mono"
                      />
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>

          {/* Printable Admit Cards */}
          {admitStudents.length === 0 ? (
            <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-500">
              {language === 'bn' ? 'প্রবেশপত্র তৈরির জন্য কোনো শিক্ষার্থী পাওয়া যায়নি।' : 'No matching students for admit cards.'}
            </div>
          ) : (
            <div className="space-y-6">
              {admitStudents.map((st, index) => {
                const seat = seatPlanResult.assignmentByStudentId.get(st.id);
                const rawSubs = classSubjectsMap.get(st.className) || [];
                const schedule = rawSubs.map((s) => {
                  const key = `${st.className}__${s.name}`;
                  const ov = customScheduleDates[key];
                  return {
                    ...s,
                    date: ov?.date || s.defaultDate,
                    time: ov?.time || s.defaultTime,
                  };
                });
                const isSelected = selectedAdmitStudentIds.includes(st.id);

                return (
                  <article
                    key={st.id}
                    className={`print-surface print-avoid-break rounded-2xl border-2 bg-white text-slate-900 overflow-hidden shadow-md ${
                      isSelected ? 'border-orange-500 ring-2 ring-orange-400/40' : 'border-slate-300'
                    } ${admitPerPage === '1' && index > 0 ? 'print-page-break' : ''}`}
                  >
                    {/* Top Official Masthead */}
                    <div className="bg-gradient-to-r from-orange-700 via-orange-600 to-amber-600 text-white px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <InstitutionLogo
                          src={data.school?.branding?.logoDataUrl}
                          alt={schoolNameEn}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] opacity-90 font-mono truncate">
                            {schoolEiin} · {language === 'bn' ? `শিক্ষাবর্ষ ${toBnDigits(academicYear)}` : `Session ${academicYear}`}
                          </p>
                          <h3 className="font-display text-lg font-bold leading-tight truncate">{schoolNameBn}</h3>
                          <p className="text-xs opacity-95 truncate">{schoolNameEn} · {schoolAddress}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="inline-block rounded-lg border border-white/60 bg-white/15 px-3 py-1">
                          <p className="text-xs font-extrabold tracking-wider uppercase">
                            {language === 'bn' ? 'প্রবেশপত্র / ADMIT CARD' : 'ADMIT CARD'}
                          </p>
                        </div>
                        <p className="text-xs font-semibold mt-1">{resolvedAdmitExamTitle}</p>
                      </div>
                    </div>

                    {/* Selection Toolbar (No Print) */}
                    <div className="no-print bg-orange-50/70 border-b border-orange-200/70 px-5 py-1.5 flex items-center justify-between text-[11px]">
                      <button
                        type="button"
                        onClick={() => toggleAdmitStudent(st.id)}
                        className="inline-flex items-center gap-1.5 font-semibold text-orange-800 hover:text-orange-950 cursor-pointer"
                      >
                        {isSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                        {isSelected
                          ? language === 'bn'
                            ? 'প্রিন্ট ব্যাচে নির্বাচিত'
                            : 'Selected for Print Batch'
                          : language === 'bn'
                          ? 'শুধু এই শিক্ষার্থী নির্বাচন করুন'
                          : 'Select Only This Student'}
                      </button>
                      <span className="font-mono text-slate-600">
                        {st.studentCode} · Roll {st.roll}
                      </span>
                    </div>

                    {/* Body */}
                    <div className="p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row gap-4 items-start">
                        <img
                          src={st.photoUrl || ASSETS.studentAvatar}
                          alt={st.nameEn}
                          referrerPolicy="no-referrer"
                          className="w-24 h-28 rounded-xl object-cover border-2 border-orange-200 shrink-0"
                        />

                        <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
                          <div className="col-span-2 sm:col-span-2">
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'পরীক্ষার্থীর নাম (Student Name)' : 'Examinee Name'}
                            </span>
                            <span className="font-bold text-sm text-slate-950">
                              {st.nameBn} <span className="font-medium text-slate-600">({st.nameEn})</span>
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'রোল নম্বর (Roll No)' : 'Exam Roll'}
                            </span>
                            <span className="font-mono font-extrabold text-base text-orange-700">
                              {String(st.roll).padStart(3, '0')}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'শিক্ষার্থী আইডি' : 'Student ID'}
                            </span>
                            <span className="font-mono font-semibold text-slate-900">{st.studentCode}</span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'শ্রেণি ও শাখা' : 'Class & Section'}
                            </span>
                            <span className="font-semibold text-slate-900">
                              {language === 'bn' ? CLASS_BN[st.className] || st.className : st.className} ({st.section})
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'বিভাগ (Group)' : 'Group'}
                            </span>
                            <span className="font-semibold text-slate-900">{st.group}</span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'অভিভাবকের নাম' : 'Guardian'}
                            </span>
                            <span className="font-medium text-slate-800">{st.guardianName}</span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'পরীক্ষা কেন্দ্র ও সময়' : 'Center & Reporting'}
                            </span>
                            <span className="font-medium text-slate-800">
                              {examCenter} · {reportingTime}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                              {language === 'bn' ? 'হল ও আসন (Room & Seat)' : 'Hall Room & Seat'}
                            </span>
                            <span className="font-mono font-bold text-slate-900">
                              {seat ? `${seat.roomName} · ${seat.benchCode} (${seat.seatPosition})` : language === 'bn' ? 'সিটপ্ল্যান অনুযায়ী' : 'As per Seat Plan'}
                            </span>
                          </div>
                        </div>

                        <div className="p-1.5 rounded-lg border border-slate-200 bg-white shrink-0 self-center sm:self-start">
                          <QRCodeSVG
                            value={`ADMIT|${resolvedAdmitExamTitle}|${st.studentCode}|ROLL:${st.roll}`}
                            size={68}
                          />
                        </div>
                      </div>

                      {/* Subject Routine Table */}
                      {includeRoutine && schedule.length > 0 && (
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <table className="w-full text-[11px] border-collapse">
                            <thead className="bg-slate-100 text-slate-700 font-semibold">
                              <tr>
                                <th className="px-3 py-1.5 text-left border-b border-slate-200">
                                  {language === 'bn' ? 'বিষয় কোড' : 'Code'}
                                </th>
                                <th className="px-3 py-1.5 text-left border-b border-slate-200">
                                  {language === 'bn' ? 'বিষয়ের নাম' : 'Subject'}
                                </th>
                                <th className="px-3 py-1.5 text-left border-b border-slate-200">
                                  {language === 'bn' ? 'তারিখ' : 'Exam Date'}
                                </th>
                                <th className="px-3 py-1.5 text-right border-b border-slate-200">
                                  {language === 'bn' ? 'সময়' : 'Time'}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {schedule.map((sub) => (
                                <tr key={`${st.id}_${sub.name}`}>
                                  <td className="px-3 py-1.5 font-mono text-slate-600">{sub.code}</td>
                                  <td className="px-3 py-1.5 font-semibold text-slate-900">{sub.name}</td>
                                  <td className="px-3 py-1.5 font-mono text-slate-700">
                                    {formatBDDate(sub.date, language)}
                                  </td>
                                  <td className="px-3 py-1.5 text-right font-mono text-slate-700">{sub.time}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Instructions + Signatures */}
                      {includeInstructions && (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2 text-[11px] text-slate-700">
                          <span className="font-bold text-slate-900">
                            {language === 'bn' ? 'নির্দেশাবলি: ' : 'Instructions: '}
                          </span>
                          {language === 'bn'
                            ? '১) পরীক্ষা শুরুর অন্তত ৩০ মিনিট পূর্বে প্রবেশপত্র ও স্কুল আইডি কার্ডসহ আসন গ্রহণ করতে হবে। ২) মোবাইল ফোন বা কোনো ইলেকট্রনিক ডিভাইস কক্ষে আনা সম্পূর্ণ নিষিদ্ধ।'
                            : '1) Bring this Admit Card and School ID at least 30 minutes before exam start. 2) Mobile phones and unauthorized electronic devices are strictly prohibited inside the exam hall.'}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-6 pt-5 text-center text-[11px] text-slate-700">
                        <div>
                          <div className="border-t border-slate-400 pt-1 font-semibold">
                            {language === 'bn' ? 'শ্রেণি শিক্ষক' : 'Class Teacher'}
                          </div>
                        </div>
                        <div>
                          <div className="border-t border-slate-400 pt-1 font-semibold">
                            {language === 'bn' ? 'পরীক্ষা নিয়ন্ত্রক' : 'Controller of Exams'}
                          </div>
                        </div>
                        <div>
                          <div className="border-t border-slate-400 pt-1 font-semibold">
                            {language === 'bn' ? 'প্রধান শিক্ষক / অধ্যক্ষ' : 'Principal / Head Teacher'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: EXAM HALL SEAT PLAN GENERATOR                                  */}
      {/* ===================================================================== */}
      {activeTab === 'seat_plan' && canManageSeatPlan && (
        <div className="space-y-5">
          {/* Seat Plan Builder Controls */}
          <div className="no-print glass-panel rounded-2xl p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Grid3X3 className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  {language === 'bn'
                    ? 'স্মার্ট পরীক্ষার হল সিটপ্ল্যান জেনারেটর'
                    : 'Smart Exam Hall Seat Plan Generator'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {language === 'bn'
                    ? 'একাধিক শ্রেণি নির্বাচন করুন, রুম ও বেঞ্চ সাজান — অ্যান্টি-চিটিং অ্যালগরিদম স্বয়ংক্রিয়ভাবে সিট বণ্টন করবে।'
                    : 'Select participating classes, configure rooms & benches, and auto-allocate seats with anti-cheating interleaving.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportSeatPlan('csv')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSeatPlan('excel')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Excel
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrint(`Seat Plan (${seatViewMode})`)}
                  className="btn-3d-orange inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  {language === 'bn' ? 'সিটপ্ল্যান প্রিন্ট / PDF' : 'Print / PDF Seat Plan'}
                </button>
              </div>
            </div>

            {/* Capacity & Strategy Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-orange-200/60 dark:border-slate-800 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'মোট পরীক্ষার্থী' : 'Total Examinees'}
                </p>
                <p className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                  {seatPoolStudents.length}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'মোট আসন সক্ষমতা' : 'Total Hall Capacity'}
                </p>
                <p className="mt-1 font-mono tabular-nums text-lg font-bold text-orange-600 dark:text-orange-400">
                  {totalSeatCapacity}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'বরাদ্দকৃত আসন' : 'Allocated Seats'}
                </p>
                <p className="mt-1 font-mono tabular-nums text-lg font-bold text-emerald-700 dark:text-emerald-400">
                  {seatPlanResult.assignments.length}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">
                  {language === 'bn' ? 'অবশিষ্ট / আসনবিহীন' : 'Unseated'}
                </p>
                <p
                  className={`mt-1 font-mono tabular-nums text-lg font-bold ${
                    seatPlanResult.unseated.length > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {seatPlanResult.unseated.length}
                </p>
              </div>
            </div>

            {seatPlanResult.unseated.length > 0 && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 p-3 flex items-center gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {language === 'bn'
                    ? `${seatPlanResult.unseated.length} জন শিক্ষার্থীর জন্য পর্যাপ্ত আসন নেই। নিচে নতুন রুম যোগ করুন অথবা প্রতি বেঞ্চে আসন বাড়ান।`
                    : `${seatPlanResult.unseated.length} student(s) could not be seated. Add another room or increase bench capacity below.`}
                </span>
              </div>
            )}

            {/* Exam + Strategy + Participating Classes */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'পরীক্ষা নির্বাচন' : 'Examination'}
                </label>
                <select
                  value={seatExamId}
                  onChange={(e) => setSeatExamId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  {data.exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.className})
                    </option>
                  ))}
                  <option value="custom">{language === 'bn' ? 'সমন্বিত সেশন পরীক্ষা' : 'Combined Exam Session'}</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Shuffle className="w-3.5 h-3.5 text-orange-600" />
                  {language === 'bn' ? 'আসন বণ্টন পদ্ধতি' : 'Allocation Strategy'}
                </label>
                <select
                  value={allocationStrategy}
                  onChange={(e) => setAllocationStrategy(e.target.value as AllocationStrategy)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="interleaved">
                    {language === 'bn' ? 'অ্যান্টি-চিটিং (ভিন্ন শ্রেণি পাশাপাশি)' : 'Anti-Cheating (Interleaved Classes)'}
                  </option>
                  <option value="zigzag">
                    {language === 'bn' ? 'জিগজ্যাগ রিভার্স (অতিরিক্ত নিরাপত্তা)' : 'Zigzag Reverse (High Security)'}
                  </option>
                  <option value="sequential">
                    {language === 'bn' ? 'ক্রমানুসারে (শ্রেণি ও রোল অনুযায়ী)' : 'Sequential (By Class & Roll)'}
                  </option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'প্রিন্ট ভিউ মোড' : 'Output View Mode'}
                </label>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'room_map' as const, icon: LayoutGrid, bn: 'হল ম্যাপ', en: 'Hall Map' },
                    { id: 'summary' as const, icon: Building2, bn: 'দরজার চার্ট', en: 'Door Chart' },
                    { id: 'desk_stickers' as const, icon: Tag, bn: 'সিট স্টিকার', en: 'Desk Tags' },
                  ].map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSeatViewMode(v.id)}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold cursor-pointer transition-colors ${
                        seatViewMode === v.id
                          ? 'btn-3d-orange'
                          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <v.icon className="w-3.5 h-3.5" />
                      {language === 'bn' ? v.bn : v.en}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Participating Classes Checkboxes */}
            <div className="space-y-2 text-xs">
              <p className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-orange-600" />
                {language === 'bn' ? 'অংশগ্রহণকারী শ্রেণিসমূহ নির্বাচন করুন:' : 'Select Participating Classes:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {CLASSES_LIST.map((cls) => {
                  const count = data.students.filter((s) => s.status === 'Active' && s.className === cls).length;
                  const checked = seatSelectedClasses.includes(cls);
                  return (
                    <label
                      key={cls}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 cursor-pointer transition-colors ${
                        checked
                          ? 'border-orange-400 dark:border-orange-600 bg-orange-50/70 dark:bg-orange-950/40 text-slate-900 dark:text-white font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSeatSelectedClasses((prev) =>
                            prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
                          )
                        }
                        className="w-3.5 h-3.5 rounded accent-orange-600"
                      />
                      <span>{language === 'bn' ? CLASS_BN[cls] || cls : cls}</span>
                      <span className="font-mono text-[11px] opacity-75">({count})</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Room Configuration Rows */}
            <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {language === 'bn' ? `পরীক্ষার কক্ষ ও বেঞ্চ বিন্যাস (${rooms.length}টি কক্ষ)` : `Exam Rooms & Bench Layout (${rooms.length} rooms)`}
                </span>
                <button
                  type="button"
                  onClick={addExamRoom}
                  className="inline-flex items-center gap-1 rounded-lg border border-orange-300 dark:border-orange-800 bg-orange-50/70 dark:bg-orange-950/40 px-3 py-1.5 text-xs font-semibold text-orange-800 dark:text-orange-300 hover:bg-orange-100 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {language === 'bn' ? 'নতুন রুম যোগ করুন' : 'Add Room'}
                </button>
              </div>

              <div className="space-y-2">
                {rooms.map((rm) => {
                  const cap = rm.columns * rm.benchesPerCol * rm.seatsPerBench;
                  return (
                    <div
                      key={rm.id}
                      className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 p-2.5"
                    >
                      <input
                        value={rm.name}
                        onChange={(e) => updateRoom(rm.id, { name: e.target.value })}
                        placeholder="Room Name"
                        className="lg:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-semibold"
                      />
                      <select
                        value={rm.invigilator}
                        onChange={(e) => updateRoom(rm.id, { invigilator: e.target.value })}
                        className="lg:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                      >
                        <option value="">{language === 'bn' ? 'কক্ষ পরিদর্শক (ঐচ্ছিক)' : 'Invigilator (Optional)'}</option>
                        {data.staff.map((emp) => (
                          <option key={emp.id} value={language === 'bn' ? emp.nameBn : emp.nameEn}>
                            {language === 'bn' ? emp.nameBn : emp.nameEn}
                          </option>
                        ))}
                      </select>
                      <label className="lg:col-span-2 flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {language === 'bn' ? 'সারি:' : 'Cols:'}
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={rm.columns}
                          onChange={(e) => updateRoom(rm.id, { columns: Math.max(1, Math.min(6, Number(e.target.value) || 1)) })}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                        />
                      </label>
                      <label className="lg:col-span-2 flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {language === 'bn' ? 'বেঞ্চ:' : 'Rows:'}
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={15}
                          value={rm.benchesPerCol}
                          onChange={(e) =>
                            updateRoom(rm.id, { benchesPerCol: Math.max(1, Math.min(15, Number(e.target.value) || 1)) })
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                        />
                      </label>
                      <div className="lg:col-span-2 flex items-center justify-between gap-1.5">
                        <select
                          value={rm.seatsPerBench}
                          onChange={(e) => updateRoom(rm.id, { seatsPerBench: Number(e.target.value) as 1 | 2 | 3 })}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                        >
                          <option value={1}>1/{language === 'bn' ? 'বেঞ্চ' : 'bench'}</option>
                          <option value={2}>2/{language === 'bn' ? 'বেঞ্চ' : 'bench'}</option>
                          <option value={3}>3/{language === 'bn' ? 'বেঞ্চ' : 'bench'}</option>
                        </select>
                        <span className="font-mono font-bold text-orange-700 dark:text-orange-400 text-[11px] shrink-0">
                          ={cap}
                        </span>
                        <button
                          type="button"
                          disabled={rooms.length <= 1}
                          onClick={() => removeRoom(rm.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          title={language === 'bn' ? 'রুম মুছুন' : 'Remove Room'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* VIEW 1: ROOM-BY-ROOM VISUAL BENCH MAP */}
          {seatViewMode === 'room_map' && (
            <div className="space-y-6">
              {roomSummaries.map(({ room, capacity, seatedCount, seats, classBreakdown }, rIdx) => (
                <div
                  key={room.id}
                  className={`print-surface rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 ${
                    rIdx > 0 ? 'print-page-break' : ''
                  }`}
                >
                  {/* Room Print Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                        {schoolNameBn} · {activeSeatExam?.title || (language === 'bn' ? 'পরীক্ষার সিটপ্ল্যান' : 'Exam Seat Plan')}
                      </p>
                      <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                        {room.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {language === 'bn' ? 'কক্ষ পরিদর্শক:' : 'Invigilator:'}{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {room.invigilator || (language === 'bn' ? 'নির্ধারিত নয়' : 'TBA')}
                        </span>
                        {' · '}
                        {language === 'bn'
                          ? `আসন: ${seatedCount}/${capacity}`
                          : `Seated: ${seatedCount}/${capacity}`}
                      </p>
                    </div>
                    <div className="text-xs text-right space-y-0.5">
                      {classBreakdown.map((cb) => (
                        <div key={cb.className} className="font-mono text-slate-700 dark:text-slate-300">
                          <span className="font-sans font-semibold">
                            {language === 'bn' ? CLASS_BN[cb.className] || cb.className : cb.className}:
                          </span>{' '}
                          Roll {cb.minRoll}–{cb.maxRoll} ({cb.count})
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Whiteboard / Invigilator Desk Banner */}
                  <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 py-1.5 text-center text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? '▲ হোয়াইটবোর্ড ও কক্ষ পরিদর্শকের টেবিল (কক্ষের সম্মুখভাগ) ▲'
                      : '▲ Whiteboard & Invigilator Desk (Front of Hall) ▲'}
                  </div>

                  {/* Columns x Benches Grid */}
                  <div
                    className="grid gap-4"
                    style={{ gridTemplateColumns: `repeat(${Math.min(room.columns, 4)}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: room.columns }).map((_, colIdx) => (
                      <div key={colIdx} className="space-y-2.5">
                        <div className="text-center text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                          {language === 'bn' ? `সারি ${toBnDigits(colIdx + 1)}` : `Column ${colIdx + 1}`}
                        </div>
                        {Array.from({ length: room.benchesPerCol }).map((__, rowIdx) => {
                          const benchSeats = seats.filter(
                            (s) => s.colIndex === colIdx && s.benchIndex === rowIdx
                          );
                          return (
                            <div
                              key={rowIdx}
                              className="print-avoid-break rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 p-2 space-y-1.5"
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                                <span>
                                  {language === 'bn'
                                    ? `বেঞ্চ C${colIdx + 1}-B${rowIdx + 1}`
                                    : `Bench C${colIdx + 1}-B${rowIdx + 1}`}
                                </span>
                                <span>{benchSeats.length}/{room.seatsPerBench}</span>
                              </div>
                              <div
                                className="grid gap-1.5"
                                style={{ gridTemplateColumns: `repeat(${room.seatsPerBench}, minmax(0, 1fr))` }}
                              >
                                {Array.from({ length: room.seatsPerBench }).map((___, sIdx) => {
                                  const slot = benchSeats[sIdx];
                                  if (!slot) {
                                    return (
                                      <div
                                        key={sIdx}
                                        className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-2 text-center text-[10px] text-slate-400"
                                      >
                                        {language === 'bn' ? 'ফাঁকা' : 'Empty'}
                                      </div>
                                    );
                                  }
                                  const colorCls =
                                    classColorMap.get(slot.student.className) ||
                                    'bg-slate-100 text-slate-900 border-slate-300';
                                  return (
                                    <div
                                      key={sIdx}
                                      className={`rounded-lg border p-2 text-[11px] leading-tight ${colorCls}`}
                                    >
                                      <div className="flex items-center justify-between gap-1 font-mono font-bold text-[10px]">
                                        <span>R-{slot.student.roll}</span>
                                        <span className="opacity-75">{slot.seatPosition}</span>
                                      </div>
                                      <p className="font-bold truncate mt-0.5">
                                        {language === 'bn' ? slot.student.nameBn : slot.student.nameEn}
                                      </p>
                                      <p className="text-[10px] opacity-85 truncate">
                                        {slot.student.className} ({slot.student.section})
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* VIEW 2: DOOR NOTICE & MASTER ROOM SUMMARY */}
          {seatViewMode === 'summary' && (
            <div className="print-surface rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="text-center border-b border-slate-200 dark:border-slate-800 pb-4">
                <InstitutionLogo
                  src={data.school?.branding?.logoDataUrl}
                  alt={schoolNameEn}
                  size="md"
                  className="mx-auto mb-2"
                />
                <h3 className="font-display text-xl font-bold text-slate-950 dark:text-white">{schoolNameBn}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">{schoolNameEn} · {schoolEiin}</p>
                <p className="mt-2 text-sm font-bold text-orange-700 dark:text-orange-400">
                  {activeSeatExam?.title || (language === 'bn' ? 'পরীক্ষার হল আসন বিন্যাস সারসংক্ষেপ' : 'Examination Hall Seat Plan Master Summary')}
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-slate-300 dark:border-slate-700 text-left text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3">{language === 'bn' ? 'কক্ষ নম্বর / নাম' : 'Room'}</th>
                      <th className="py-2.5 px-3">{language === 'bn' ? 'কক্ষ পরিদর্শক' : 'Invigilator'}</th>
                      <th className="py-2.5 px-3">{language === 'bn' ? 'শ্রেণি ও রোল সীমা' : 'Classes & Roll Ranges'}</th>
                      <th className="py-2.5 px-3 text-right">{language === 'bn' ? 'মোট পরীক্ষার্থী' : 'Seated / Cap'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {roomSummaries.map(({ room, capacity, seatedCount, classBreakdown }) => (
                      <tr key={room.id}>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">{room.name}</td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                          {room.invigilator || (language === 'bn' ? 'নির্ধারিত নয়' : 'TBA')}
                        </td>
                        <td className="py-3 px-3 space-y-1">
                          {classBreakdown.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            classBreakdown.map((cb) => (
                              <div key={cb.className} className="text-slate-800 dark:text-slate-200">
                                <span className="font-semibold">
                                  {language === 'bn' ? CLASS_BN[cb.className] || cb.className : cb.className}:
                                </span>{' '}
                                <span className="font-mono">
                                  Roll {cb.minRoll} – {cb.maxRoll} ({cb.count}{' '}
                                  {language === 'bn' ? 'জন' : 'students'})
                                </span>
                              </div>
                            ))
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {seatedCount} / {capacity}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 3: PRINTABLE DESK SEAT STICKERS */}
          {seatViewMode === 'desk_stickers' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 gap-3">
              {seatPlanResult.assignments.map((slot) => (
                <div
                  key={`${slot.roomId}_${slot.student.id}`}
                  className="print-surface print-avoid-break rounded-xl border-2 border-dashed border-orange-300 bg-white text-slate-900 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold text-orange-700 border-b border-orange-100 pb-1">
                    <span className="truncate">{slot.roomName}</span>
                    <span className="font-mono shrink-0">{slot.benchCode} · {slot.seatPosition}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-950 truncate">{slot.student.nameBn}</p>
                      <p className="text-[11px] text-slate-600 truncate">{slot.student.nameEn}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] text-slate-500 uppercase">Roll</p>
                      <p className="font-mono text-lg font-extrabold text-orange-700 leading-none">
                        {String(slot.student.roll).padStart(2, '0')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 pt-1 border-t border-slate-100">
                    <span>{slot.student.className} ({slot.student.section})</span>
                    <span>{slot.student.studentCode}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// SUB-COMPONENTS: STUDENT ID CARD, STAFF ID CARD, AND BACK SIDE
// ============================================================================

const StudentIdCardItem: React.FC<{
  student: Student;
  schoolNameBn: string;
  schoolNameEn: string;
  schoolEiin: string;
  schoolAddress: string;
  schoolPhone: string;
  academicYear: string;
  validUntil: string;
  logoDataUrl?: string;
  theme: (typeof CARD_THEME_STYLES)[CardTheme];
  layout: 'portrait' | 'landscape';
  selected: boolean;
  onToggle: () => void;
  language: 'bn' | 'en';
}> = ({
  student,
  schoolNameBn,
  schoolNameEn,
  schoolEiin,
  academicYear,
  validUntil,
  logoDataUrl,
  theme,
  layout,
  selected,
  onToggle,
  language,
}) => {
  if (layout === 'landscape') {
    return (
      <div
        onClick={onToggle}
        className={`print-surface print-avoid-break rounded-2xl overflow-hidden border-2 bg-white text-slate-900 shadow-sm cursor-pointer transition-all ${
          selected ? 'border-orange-500 ring-2 ring-orange-400/40' : theme.border
        }`}
      >
        <div className={`${theme.header} px-4 py-2.5 flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <InstitutionLogo src={logoDataUrl} alt={schoolNameEn} size="sm" />
            <div className="min-w-0">
              <h4 className="font-display text-sm font-bold truncate">{schoolNameBn}</h4>
              <p className="text-[10px] opacity-90 truncate">{schoolNameEn} · {schoolEiin}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider border border-white/50 rounded px-2 py-0.5 shrink-0">
            STUDENT ID
          </span>
        </div>
        <div className="p-4 flex items-center gap-3.5">
          <img
            src={student.photoUrl || ASSETS.studentAvatar}
            alt={student.nameEn}
            referrerPolicy="no-referrer"
            className="w-20 h-24 rounded-xl object-cover border-2 border-slate-200 shrink-0"
          />
          <div className="flex-1 min-w-0 text-[11px] space-y-0.5">
            <p className="text-sm font-bold text-slate-950 truncate">{student.nameBn}</p>
            <p className="text-xs font-medium text-slate-600 truncate">{student.nameEn}</p>
            <p className={`font-mono font-bold pt-0.5 ${theme.accentText}`}>ID: {student.studentCode}</p>
            <p>
              {language === 'bn' ? CLASS_BN[student.className] || student.className : student.className} ({student.section}) · Roll {student.roll}
            </p>
            <p>Blood: <strong>{student.bloodGroup || 'O+'}</strong> · Session {academicYear}</p>
            <p className="truncate text-slate-600">Guardian: {student.guardianPhone}</p>
          </div>
          <div className="flex flex-col items-center gap-1 shrink-0">
            <div className="p-1 bg-white rounded border border-slate-200">
              <QRCodeSVG value={student.studentCode} size={58} />
            </div>
            <span className="text-[9px] font-mono text-slate-500">Valid: {validUntil}</span>
          </div>
        </div>
      </div>
    );
  }

  // Vertical Portrait CR80 Style
  return (
    <div
      onClick={onToggle}
      className={`print-surface print-avoid-break rounded-2xl overflow-hidden border-2 bg-white text-slate-900 shadow-sm cursor-pointer transition-all flex flex-col ${
        selected ? 'border-orange-500 ring-2 ring-orange-400/40' : theme.border
      }`}
    >
      <div className={`${theme.header} px-4 py-3 flex items-center gap-2.5 text-left`}>
        <InstitutionLogo src={logoDataUrl} alt={schoolNameEn} size="sm" />
        <div className="min-w-0">
          <p className="text-[10px] opacity-90 font-mono truncate">{schoolEiin} · Session {academicYear}</p>
          <h4 className="font-display text-sm font-bold leading-snug mt-0.5 truncate">{schoolNameBn}</h4>
          <p className="text-[10px] opacity-90 truncate">{schoolNameEn}</p>
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col items-center text-center">
        <div className={`text-[10px] font-bold uppercase tracking-widest ${theme.accentText} mb-2`}>
          {language === 'bn' ? 'শিক্ষার্থী পরিচয়পত্র · STUDENT ID' : 'STUDENT IDENTITY CARD'}
        </div>
        <img
          src={student.photoUrl || ASSETS.studentAvatar}
          alt={student.nameEn}
          referrerPolicy="no-referrer"
          className="w-24 h-24 rounded-2xl object-cover border-2 border-slate-200 shadow-sm"
        />
        <h5 className="mt-2.5 font-display text-base font-bold text-slate-950 leading-tight">{student.nameBn}</h5>
        <p className="text-xs font-medium text-slate-600">{student.nameEn}</p>
        <p className={`mt-1 font-mono text-xs font-bold ${theme.accentText}`}>{student.studentCode}</p>

        <div className="mt-3 w-full rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-left text-[11px] space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-500">{language === 'bn' ? 'শ্রেণি ও শাখা:' : 'Class:'}</span>
            <span className="font-semibold text-slate-900">{student.className} ({student.section})</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">{language === 'bn' ? 'রোল ও বিভাগ:' : 'Roll / Group:'}</span>
            <span className="font-mono font-semibold text-slate-900">#{student.roll} · {student.group}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">{language === 'bn' ? 'রক্তের গ্রুপ:' : 'Blood Group:'}</span>
            <span className="font-bold text-rose-700">{student.bloodGroup || 'O+'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">{language === 'bn' ? 'অভিভাবক:' : 'Guardian:'}</span>
            <span className="font-mono text-slate-800">{student.guardianPhone}</span>
          </div>
        </div>
      </div>

      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
        <div className="text-left text-[10px] text-slate-600">
          <p className="font-mono">Valid: {validUntil}</p>
          <p className="mt-2 border-t border-slate-400 pt-0.5 font-semibold text-slate-800">
            {language === 'bn' ? 'অধ্যক্ষের স্বাক্ষর' : 'Principal Signature'}
          </p>
        </div>
        <div className="p-1 bg-white rounded border border-slate-200 shrink-0">
          <QRCodeSVG value={student.studentCode} size={46} />
        </div>
      </div>
    </div>
  );
};

const StaffIdCardItem: React.FC<{
  staff: StaffMember;
  schoolNameBn: string;
  schoolNameEn: string;
  schoolEiin: string;
  academicYear: string;
  validUntil: string;
  logoDataUrl?: string;
  theme: (typeof CARD_THEME_STYLES)[CardTheme];
  layout: 'portrait' | 'landscape';
  selected: boolean;
  onToggle: () => void;
  language: 'bn' | 'en';
}> = ({
  staff,
  schoolNameBn,
  schoolNameEn,
  schoolEiin,
  academicYear,
  validUntil,
  logoDataUrl,
  theme,
  layout,
  selected,
  onToggle,
  language,
}) => {
  if (layout === 'landscape') {
    return (
      <div
        onClick={onToggle}
        className={`print-surface print-avoid-break rounded-2xl overflow-hidden border-2 bg-white text-slate-900 shadow-sm cursor-pointer transition-all ${
          selected ? 'border-orange-500 ring-2 ring-orange-400/40' : theme.border
        }`}
      >
        <div className={`${theme.header} px-4 py-2.5 flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <InstitutionLogo src={logoDataUrl} alt={schoolNameEn} size="sm" />
            <div className="min-w-0">
              <h4 className="font-display text-sm font-bold truncate">{schoolNameBn}</h4>
              <p className="text-[10px] opacity-90 truncate">{schoolNameEn} · {schoolEiin}</p>
            </div>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider border border-white/50 rounded px-2 py-0.5 shrink-0">
            STAFF ID
          </span>
        </div>
        <div className="p-4 flex items-center gap-3.5">
          <img
            src={staff.photoUrl || ASSETS.teacherAvatar}
            alt={staff.nameEn}
            referrerPolicy="no-referrer"
            className="w-20 h-24 rounded-xl object-cover border-2 border-slate-200 shrink-0"
          />
          <div className="flex-1 min-w-0 text-[11px] space-y-0.5">
            <p className="text-sm font-bold text-slate-950 truncate">{staff.nameBn}</p>
            <p className="text-xs font-medium text-slate-600 truncate">{staff.nameEn}</p>
            <p className={`font-mono font-bold pt-0.5 ${theme.accentText}`}>{staff.employeeCode}</p>
            <p className="font-semibold text-slate-800 truncate">{staff.designation}</p>
            <p className="text-slate-600 truncate">{staff.department} · {staff.phone || '—'}</p>
          </div>
          <div className="flex flex-col items-center gap-1 shrink-0">
            <div className="p-1 bg-white rounded border border-slate-200">
              <QRCodeSVG value={staff.employeeCode} size={58} />
            </div>
            <span className="text-[9px] font-mono text-slate-500">Valid: {validUntil}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onToggle}
      className={`print-surface print-avoid-break rounded-2xl overflow-hidden border-2 bg-white text-slate-900 shadow-sm cursor-pointer transition-all flex flex-col ${
        selected ? 'border-orange-500 ring-2 ring-orange-400/40' : theme.border
      }`}
    >
      <div className={`${theme.header} px-4 py-3 flex items-center gap-2.5 text-left`}>
        <InstitutionLogo src={logoDataUrl} alt={schoolNameEn} size="sm" />
        <div className="min-w-0">
          <p className="text-[10px] opacity-90 font-mono truncate">{schoolEiin} · {academicYear}</p>
          <h4 className="font-display text-sm font-bold leading-snug mt-0.5 truncate">{schoolNameBn}</h4>
          <p className="text-[10px] opacity-90 truncate">{schoolNameEn}</p>
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col items-center text-center">
        <div className={`text-[10px] font-bold uppercase tracking-widest ${theme.accentText} mb-2`}>
          {language === 'bn' ? 'শিক্ষক / কর্মী পরিচয়পত্র · STAFF ID' : 'FACULTY & STAFF ID CARD'}
        </div>
        <img
          src={staff.photoUrl || ASSETS.teacherAvatar}
          alt={staff.nameEn}
          referrerPolicy="no-referrer"
          className="w-24 h-24 rounded-2xl object-cover border-2 border-slate-200 shadow-sm"
        />
        <h5 className="mt-2.5 font-display text-base font-bold text-slate-950 leading-tight">{staff.nameBn}</h5>
        <p className="text-xs font-medium text-slate-600">{staff.nameEn}</p>
        <p className={`mt-1 font-mono text-xs font-bold ${theme.accentText}`}>{staff.employeeCode}</p>

        <div className="mt-3 w-full rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-left text-[11px] space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{language === 'bn' ? 'পদবি:' : 'Designation:'}</span>
            <span className="font-semibold text-slate-900 truncate">{staff.designation}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{language === 'bn' ? 'বিভাগ:' : 'Department:'}</span>
            <span className="font-semibold text-slate-900 truncate">{staff.department}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{language === 'bn' ? 'ফোন:' : 'Phone:'}</span>
            <span className="font-mono text-slate-800">{staff.phone || '—'}</span>
          </div>
        </div>
      </div>

      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
        <div className="text-left text-[10px] text-slate-600">
          <p className="font-mono">Valid: {validUntil}</p>
          <p className="mt-2 border-t border-slate-400 pt-0.5 font-semibold text-slate-800">
            {language === 'bn' ? 'অধ্যক্ষের স্বাক্ষর' : 'Principal Signature'}
          </p>
        </div>
        <div className="p-1 bg-white rounded border border-slate-200 shrink-0">
          <QRCodeSVG value={staff.employeeCode} size={46} />
        </div>
      </div>
    </div>
  );
};

const IdCardBackItem: React.FC<{
  code: string;
  holderName: string;
  emergencyContact: string;
  schoolNameBn: string;
  schoolNameEn: string;
  schoolAddress: string;
  schoolPhone: string;
  validUntil: string;
  theme: (typeof CARD_THEME_STYLES)[CardTheme];
  layout: 'portrait' | 'landscape';
  language: 'bn' | 'en';
}> = ({
  code,
  holderName,
  emergencyContact,
  schoolNameBn,
  schoolNameEn,
  schoolAddress,
  schoolPhone,
  validUntil,
  theme,
  language,
}) => (
  <div className={`print-surface print-avoid-break rounded-2xl overflow-hidden border-2 ${theme.border} bg-white text-slate-900 shadow-sm flex flex-col justify-between p-4 text-[11px]`}>
    <div className="space-y-2">
      <div className={`text-center pb-2 border-b border-slate-200 font-bold uppercase tracking-wider ${theme.accentText}`}>
        {language === 'bn' ? 'কার্ডের পেছনের অংশ · EMERGENCY INFO' : 'ID CARD BACK · EMERGENCY INFO'}
      </div>
      <p className="text-slate-700 leading-relaxed">
        {language === 'bn'
          ? 'এই পরিচয়পত্রটি প্রতিষ্ঠানের সম্পত্তি। ক্যাম্পাসে অবস্থানকালে এটি সর্বদা সাথে রাখা বাধ্যতামূলক। হারিয়ে গেলে অনুগ্রহ করে নিচের ঠিকানায় জমা দিন।'
          : 'This card is the property of the institution and must be carried on campus at all times. If found, please return it to the school office below.'}
      </p>
      <div className={`rounded-xl ${theme.softBg} border ${theme.border} p-2.5 space-y-1`}>
        <p className="font-bold text-slate-900">{schoolNameBn}</p>
        <p className="text-slate-700">{schoolNameEn}</p>
        <p className="text-slate-600">{schoolAddress}</p>
        <p className="font-mono text-slate-800">Office: {schoolPhone}</p>
      </div>
      <div className="text-slate-700">
        <span className="font-semibold">{language === 'bn' ? 'জরুরি যোগাযোগ:' : 'Emergency:'}</span>{' '}
        <span className="font-mono">{emergencyContact}</span>
      </div>
    </div>

    <div className="pt-3 mt-3 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500 font-mono">
      <span>{holderName} · {code}</span>
      <span>Exp: {validUntil}</span>
    </div>
  </div>
);
