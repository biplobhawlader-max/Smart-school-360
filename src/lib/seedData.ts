import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, DEFAULT_SCHOOL_ID, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_NCTB_GRADING, getTodayISO } from './utils';

export const ASSETS = {
  institutionLogo: '/assets/aistudio/Gemini_Generated_Image_wkgr1fwkgr1fwkgr_dd23fcc3.jfif',
  campusHero: '/src/assets/images/school_campus_hero_1795196615572.jpg',
  principalAvatar: '/src/assets/images/avatar_principal_1795196615125.jpg',
  teacherAvatar: '/src/assets/images/avatar_teacher_1795196614456.jpg',
  studentAvatar: '/src/assets/images/avatar_student_1795196659210.jpg',
  campusHeroSlides: [
    {
      id: 'main_campus',
      src: '/src/assets/images/school_campus_hero_1795196615572.jpg',
      captionBn: 'মূল একাডেমিক ভবন ও ক্যাম্পাস',
      captionEn: 'Main Academic Building & Campus',
    },
    {
      id: 'smart_classroom',
      src: '/src/assets/images/campus_smart_classroom_1795772763931.jpg',
      captionBn: 'স্মার্ট ডিজিটাল শ্রেণিকক্ষ',
      captionEn: 'Interactive Smart Classrooms',
    },
    {
      id: 'science_lab',
      src: '/src/assets/images/campus_science_lab_1795772766843.jpg',
      captionBn: 'আধুনিক বিজ্ঞান ও রোবোটিক্স ল্যাব',
      captionEn: 'Modern Science & Robotics Lab',
    },
    {
      id: 'library_hall',
      src: '/src/assets/images/campus_library_hall_1795772767089.jpg',
      captionBn: 'সমৃদ্ধ কেন্দ্রীয় লাইব্রেরি',
      captionEn: 'Central Library & Reading Hall',
    },
    {
      id: 'sports_courtyard',
      src: '/src/assets/images/campus_sports_courtyard_1795772767943.jpg',
      captionBn: 'সবুজ ক্যাম্পাস চত্বর ও খেলার মাঠ',
      captionEn: 'Green Courtyard & Sports Field',
    },
  ],
};

export async function seedInitialSchoolData(uid: string, userEmail: string, userName: string, schoolId = DEFAULT_SCHOOL_ID) {
  const today = getTodayISO();
  const base = {
    schoolId,
    ownerUid: uid,
    linkedUserUids: [uid],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    // Step 0: Ensure school root & admin member exist FIRST before child subcollections
    const schoolRef = doc(db, 'schools', schoolId);
    const schoolSnap = await getDoc(schoolRef);
    if (!schoolSnap.exists()) {
      await setDoc(schoolRef, {
        ...base,
        nameBn: "Dreamer's School & College",
        nameEn: "Dreamer's School & College",
        eiin: 'EIIN-161971',
        address: 'বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা-১২০৯',
        phone: '+880 1711-004582',
        email: 'info@dreamersschool.edu.bd',
        academicYear: '2026',
        gradingScale: DEFAULT_NCTB_GRADING,
        branding: {
          logoDataUrl: ASSETS.institutionLogo,
          establishedYear: '2026',
        },
        integrations: {
          bkashStatus: 'sandbox_ready',
          nagadStatus: 'sandbox_ready',
          sslCommerzStatus: 'sandbox_ready',
          rfidStatus: 'webhook_ready',
          gpsStatus: 'api_ready',
          smsGateway: 'webhook_ready',
        },
      });
    }

    const memberRef = doc(db, 'schools', schoolId, 'members', uid);
    const memberSnap = await getDoc(memberRef);
    if (!memberSnap.exists()) {
      await setDoc(memberRef, {
        ...base,
        uid,
        name: (userName || 'School Administrator').slice(0, 120),
        email: (userEmail || 'admin@dreamersschool.edu.bd').slice(0, 200),
        role: 'super_admin',
        status: 'active',
      });
    }

    // Batch 1: Students & Staff (skip if already seeded to preserve immutable createdAt)
    const batch1Check = await getDoc(doc(db, 'schools', schoolId, 'students', 'st_001'));
    const batch1 = writeBatch(db);

    const students = [
      {
        id: 'st_001',
        studentCode: 'SS360-2026-0901',
        nameBn: 'আরিফুর রহমান তানভীর',
        nameEn: 'Arifur Rahman Tanvir',
        className: 'Class 9',
        section: 'A',
        group: 'Science',
        roll: 1,
        gender: 'Male',
        dob: '2011-04-12',
        bloodGroup: 'B+',
        guardianName: 'মোঃ শফিকুর রহমান',
        guardianPhone: '01712-445511',
        guardianRelation: 'Father',
        address: 'ধানমন্ডি, ঢাকা',
        previousSchool: 'কলাবাগান সরকারি প্রাথমিক বিদ্যালয়',
        photoUrl: ASSETS.studentAvatar,
        status: 'Active',
        admissionDate: '2023-01-10',
      },
      {
        id: 'st_002',
        studentCode: 'SS360-2026-0902',
        nameBn: 'তাসনিম জাহান নুসরাত',
        nameEn: 'Tasnim Jahan Nusrat',
        className: 'Class 9',
        section: 'A',
        group: 'Science',
        roll: 2,
        gender: 'Female',
        dob: '2011-08-22',
        bloodGroup: 'O+',
        guardianName: 'ডাঃ কামরুল হাসান',
        guardianPhone: '01819-772233',
        guardianRelation: 'Father',
        address: 'লালমাটিয়া, ঢাকা',
        previousSchool: 'মোহাম্মদপুর প্রিপারেটরি স্কুল',
        photoUrl: '',
        status: 'Active',
        admissionDate: '2023-01-11',
      },
      {
        id: 'st_003',
        studentCode: 'SS360-2026-0903',
        nameBn: 'মাহমুদুল হাসান সিয়াম',
        nameEn: 'Mahmudul Hasan Siam',
        className: 'Class 9',
        section: 'B',
        group: 'Business Studies',
        roll: 3,
        gender: 'Male',
        dob: '2011-02-15',
        bloodGroup: 'A+',
        guardianName: 'সালমা আক্তার',
        guardianPhone: '01911-334455',
        guardianRelation: 'Mother',
        address: 'জিগাতলা, ঢাকা',
        previousSchool: 'ধানমন্ডি বয়েজ স্কুল',
        photoUrl: '',
        status: 'Active',
        admissionDate: '2024-01-08',
      },
      {
        id: 'st_004',
        studentCode: 'SS360-2026-1001',
        nameBn: 'ফারহানা ইয়াসমিন মীম',
        nameEn: 'Farhana Yasmin Mim',
        className: 'Class 10',
        section: 'A',
        group: 'Science',
        roll: 1,
        gender: 'Female',
        dob: '2010-11-05',
        bloodGroup: 'AB+',
        guardianName: 'মোঃ জহিরুল ইসলাম',
        guardianPhone: '01715-889900',
        guardianRelation: 'Father',
        address: 'মিরপুর-১০, ঢাকা',
        previousSchool: 'মনিপুর উচ্চ বিদ্যালয়',
        photoUrl: '',
        status: 'Active',
        admissionDate: '2022-01-15',
      },
      {
        id: 'st_005',
        studentCode: 'SS360-2026-1002',
        nameBn: 'নাফিস আহমেদ রাহাত',
        nameEn: 'Nafis Ahmed Rahat',
        className: 'Class 10',
        section: 'A',
        group: 'Science',
        roll: 2,
        gender: 'Male',
        dob: '2010-06-19',
        bloodGroup: 'O-',
        guardianName: 'নাসরিন সুলতানা',
        guardianPhone: '01674-552211',
        guardianRelation: 'Mother',
        address: 'উত্তরা সেক্টর ৭, ঢাকা',
        previousSchool: 'উত্তরা হাই স্কুল',
        photoUrl: '',
        status: 'Active',
        admissionDate: '2022-01-16',
      },
      {
        id: 'st_006',
        studentCode: 'SS360-2026-0801',
        nameBn: 'সাদিয়া আফরিন রাইসা',
        nameEn: 'Sadia Afrin Raisa',
        className: 'Class 8',
        section: 'A',
        group: 'General',
        roll: 1,
        gender: 'Female',
        dob: '2012-09-28',
        bloodGroup: 'B+',
        guardianName: 'আবদুল করিম মিয়া',
        guardianPhone: '01755-667788',
        guardianRelation: 'Father',
        address: 'মোহাম্মদপুর, ঢাকা',
        previousSchool: 'সেন্ট জোসেফ প্রাইমারি',
        photoUrl: '',
        status: 'Active',
        admissionDate: '2024-01-05',
      },
    ];

    for (const s of students) {
      const { id, ...rest } = s;
      batch1.set(doc(db, 'schools', schoolId, 'students', id), { ...base, ...rest });
    }

    const staff = [
      {
        id: 'emp_001',
        employeeCode: 'EMP-2026-001',
        nameBn: 'অধ্যাপক ড. রফিকুল ইসলাম',
        nameEn: 'Prof. Dr. Rafiqul Islam',
        role: 'principal',
        department: 'Administration',
        designation: 'Principal / Head Teacher',
        qualification: 'PhD in Education, M.Ed (DU)',
        experienceYears: 22,
        phone: '01711-112233',
        email: 'principal@dhakaacademy.edu.bd',
        baseSalary: 72000,
        dob: '1972-11-27',
        joiningDate: '2016-01-01',
        assignedClasses: ['Class 10'],
        performanceScore: 98,
        status: 'Active',
      },
      {
        id: 'emp_006',
        employeeCode: 'EMP-2026-006',
        nameBn: 'উপাধ্যক্ষ ড. শামীমা নাসরিন',
        nameEn: 'Dr. Shamima Nasrin',
        role: 'vice_principal',
        department: 'Administration',
        designation: 'Vice Principal',
        qualification: 'PhD in Bangla Literature, M.Ed (DU)',
        experienceYears: 17,
        phone: '01712-223344',
        email: 'viceprincipal@dhakaacademy.edu.bd',
        baseSalary: 62000,
        dob: '1978-05-14',
        joiningDate: '2017-02-01',
        assignedClasses: ['Class 9', 'Class 10'],
        performanceScore: 97,
        status: 'Active',
      },
      {
        id: 'emp_002',
        employeeCode: 'EMP-2026-002',
        nameBn: 'ফারজানা আক্তার চৌধুরী',
        nameEn: 'Farzana Akter Chowdhury',
        role: 'teacher',
        department: 'Science',
        designation: 'Senior Physics & Math Teacher',
        qualification: 'M.Sc in Physics (DU)',
        experienceYears: 11,
        phone: '01713-445566',
        email: 'farzana@dhakaacademy.edu.bd',
        baseSalary: 42000,
        dob: '1986-12-03',
        joiningDate: '2019-03-01',
        assignedClasses: ['Class 9', 'Class 10'],
        performanceScore: 95,
        status: 'Active',
      },
      {
        id: 'emp_003',
        employeeCode: 'EMP-2026-003',
        nameBn: 'মোঃ তানভীর আহমেদ',
        nameEn: 'Md. Tanvir Ahmed',
        role: 'teacher',
        department: 'English & ICT',
        designation: 'Assistant Teacher (ICT)',
        qualification: 'B.Sc in CSE (BUET)',
        experienceYears: 6,
        phone: '01817-889911',
        email: 'tanvir.ict@dhakaacademy.edu.bd',
        baseSalary: 38000,
        dob: '1991-03-19',
        joiningDate: '2021-07-01',
        assignedClasses: ['Class 8', 'Class 9', 'Class 10'],
        performanceScore: 93,
        status: 'Active',
      },
      {
        id: 'emp_004',
        employeeCode: 'EMP-2026-004',
        nameBn: 'নাজমুল হুদা খান',
        nameEn: 'Nazmul Huda Khan',
        role: 'accountant',
        department: 'Accounts & Finance',
        designation: 'Senior Accountant',
        qualification: 'MBA in Finance & Accounting',
        experienceYears: 9,
        phone: '01912-667799',
        email: 'accounts@dhakaacademy.edu.bd',
        baseSalary: 36000,
        dob: '1988-11-30',
        joiningDate: '2020-02-01',
        assignedClasses: [],
        performanceScore: 94,
        status: 'Active',
      },
      {
        id: 'emp_005',
        employeeCode: 'EMP-2026-005',
        nameBn: 'শিরিন সুলতানা',
        nameEn: 'Shirin Sultana',
        role: 'librarian',
        department: 'Library',
        designation: 'Head Librarian',
        qualification: 'MA in Information Science',
        experienceYears: 8,
        phone: '01718-334499',
        email: 'library@dhakaacademy.edu.bd',
        baseSalary: 28000,
        dob: '1990-08-11',
        joiningDate: '2020-09-01',
        assignedClasses: [],
        performanceScore: 92,
        status: 'Active',
      },
    ];

    for (const emp of staff) {
      const { id, ...rest } = emp;
      batch1.set(doc(db, 'schools', schoolId, 'staff', id), { ...base, ...rest });
    }

    if (!batch1Check.exists()) {
      await batch1.commit();
    }

    // Batch 2: Academics, Routines, Attendance, Exams, Marks
    const batch2Check = await getDoc(doc(db, 'schools', schoolId, 'academics', 'sub_001'));
    const batch2 = writeBatch(db);

    const academics = [
      { id: 'sub_001', className: 'Class 9', section: 'A', group: 'Science', subjectCode: 'PHY-136', subjectName: 'পদার্থবিজ্ঞান (Physics)', teacherName: 'ফারজানা আক্তার চৌধুরী', fullMarks: 100, passMarks: 33, syllabusProgress: 78, nctbAligned: true },
      { id: 'sub_002', className: 'Class 9', section: 'A', group: 'Science', subjectCode: 'MAT-109', subjectName: 'সাধারণ গণিত (Mathematics)', teacherName: 'ফারজানা আক্তার চৌধুরী', fullMarks: 100, passMarks: 33, syllabusProgress: 84, nctbAligned: true },
      { id: 'sub_003', className: 'Class 9', section: 'A', group: 'Science', subjectCode: 'ICT-154', subjectName: 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)', teacherName: 'মোঃ তানভীর আহমেদ', fullMarks: 50, passMarks: 17, syllabusProgress: 90, nctbAligned: true },
      { id: 'sub_004', className: 'Class 10', section: 'A', group: 'Science', subjectCode: 'ENG-107', subjectName: 'ইংরেজি ১ম পত্র (English 1st)', teacherName: 'মোঃ তানভীর আহমেদ', fullMarks: 100, passMarks: 33, syllabusProgress: 88, nctbAligned: true },
      { id: 'sub_005', className: 'Class 10', section: 'A', group: 'Science', subjectCode: 'BAN-101', subjectName: 'বাংলা ১ম পত্র (Bangla 1st)', teacherName: 'অধ্যাপক ড. রফিকুল ইসলাম', fullMarks: 100, passMarks: 33, syllabusProgress: 92, nctbAligned: true },
    ];
    for (const item of academics) {
      const { id, ...rest } = item;
      batch2.set(doc(db, 'schools', schoolId, 'academics', id), { ...base, ...rest });
    }

    const routines = [
      { id: 'rt_001', day: 'Sunday', period: '08:30 - 09:15', className: 'Class 9', section: 'A', subjectName: 'সাধারণ গণিত (Mathematics)', teacherName: 'ফারজানা আক্তার চৌধুরী', roomNo: 'Room 201' },
      { id: 'rt_002', day: 'Sunday', period: '09:15 - 10:00', className: 'Class 9', section: 'A', subjectName: 'পদার্থবিজ্ঞান (Physics)', teacherName: 'ফারজানা আক্তার চৌধুরী', roomNo: 'Physics Lab' },
      { id: 'rt_003', day: 'Monday', period: '08:30 - 09:15', className: 'Class 9', section: 'A', subjectName: 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)', teacherName: 'মোঃ তানভীর আহমেদ', roomNo: 'ICT Lab 1' },
      { id: 'rt_004', day: 'Tuesday', period: '10:15 - 11:00', className: 'Class 10', section: 'A', subjectName: 'বাংলা ১ম পত্র (Bangla 1st)', teacherName: 'অধ্যাপক ড. রফিকুল ইসলাম', roomNo: 'Room 301' },
      { id: 'rt_005', day: 'Wednesday', period: '09:15 - 10:00', className: 'Class 10', section: 'A', subjectName: 'ইংরেজি ১ম পত্র (English 1st)', teacherName: 'মোঃ তানভীর আহমেদ', roomNo: 'Room 301' },
    ];
    for (const item of routines) {
      const { id, ...rest } = item;
      batch2.set(doc(db, 'schools', schoolId, 'routines', id), { ...base, ...rest });
    }

    const sectionTeachers = [
      { id: 'sec_Class_8_A', className: 'Class 8', section: 'A', teacherId: 'emp_003', teacherCode: 'EMP-2026-003', teacherNameBn: 'মোঃ তানভীর আহমেদ', teacherNameEn: 'Md. Tanvir Ahmed', roomNo: 'Room 104', academicYear: '2026' },
      { id: 'sec_Class_9_A', className: 'Class 9', section: 'A', teacherId: 'emp_002', teacherCode: 'EMP-2026-002', teacherNameBn: 'ফারজানা আক্তার চৌধুরী', teacherNameEn: 'Farzana Akter Chowdhury', roomNo: 'Room 201', academicYear: '2026' },
      { id: 'sec_Class_9_B', className: 'Class 9', section: 'B', teacherId: 'emp_003', teacherCode: 'EMP-2026-003', teacherNameBn: 'মোঃ তানভীর আহমেদ', teacherNameEn: 'Md. Tanvir Ahmed', roomNo: 'Room 202', academicYear: '2026' },
      { id: 'sec_Class_10_A', className: 'Class 10', section: 'A', teacherId: 'emp_001', teacherCode: 'EMP-2026-001', teacherNameBn: 'অধ্যাপক ড. রফিকুল ইসলাম', teacherNameEn: 'Prof. Dr. Rafiqul Islam', roomNo: 'Room 301', academicYear: '2026' },
    ];
    for (const item of sectionTeachers) {
      const { id, ...rest } = item;
      batch2.set(doc(db, 'schools', schoolId, 'section_teachers', id), { ...base, ...rest });
    }

    const attendance = [
      { id: `att_${today}_st_001`, date: today, targetType: 'student', targetId: 'st_001', targetCode: 'SS360-2026-0901', targetName: 'আরিফুর রহমান তানভীর', className: 'Class 9', section: 'A', status: 'Present', method: 'QR', remarks: 'সময়মতো উপস্থিত' },
      { id: `att_${today}_st_002`, date: today, targetType: 'student', targetId: 'st_002', targetCode: 'SS360-2026-0902', targetName: 'তাসনিম জাহান নুসরাত', className: 'Class 9', section: 'A', status: 'Present', method: 'QR', remarks: '' },
      { id: `att_${today}_st_003`, date: today, targetType: 'student', targetId: 'st_003', targetCode: 'SS360-2026-0903', targetName: 'মাহমুদুল হাসান সিয়াম', className: 'Class 9', section: 'B', status: 'Absent', method: 'Manual', remarks: 'জ্বরের কারণে অনুপস্থিত' },
      { id: `att_${today}_st_004`, date: today, targetType: 'student', targetId: 'st_004', targetCode: 'SS360-2026-1001', targetName: 'ফারহানা ইয়াসমিন মীম', className: 'Class 10', section: 'A', status: 'Present', method: 'Manual', remarks: '' },
      { id: `att_${today}_st_005`, date: today, targetType: 'student', targetId: 'st_005', targetCode: 'SS360-2026-1002', targetName: 'নাফিস আহমেদ রাহাত', className: 'Class 10', section: 'A', status: 'Late', method: 'QR', remarks: '১৫ মিনিট বিলম্ব' },
      { id: `att_${today}_st_006`, date: today, targetType: 'student', targetId: 'st_006', targetCode: 'SS360-2026-0801', targetName: 'সাদিয়া আফরিন রাইসা', className: 'Class 8', section: 'A', status: 'Present', method: 'Manual', remarks: '' },
      { id: `att_${today}_emp_002`, date: today, targetType: 'staff', targetId: 'emp_002', targetCode: 'EMP-2026-002', targetName: 'ফারজানা আক্তার চৌধুরী', className: 'Science', section: 'Staff', status: 'Present', method: 'Manual', remarks: '' },
    ];
    for (const item of attendance) {
      const { id, ...rest } = item;
      batch2.set(doc(db, 'schools', schoolId, 'attendance', id), { ...base, ...rest });
    }

    const exams = [
      { id: 'ex_001', title: 'অর্ধবার্ষিক পরীক্ষা ২০২৬ (Half-Yearly Exam)', term: 'Half-Yearly', className: 'Class 9', startDate: '2026-06-15', endDate: '2026-06-30', status: 'Published' },
      { id: 'ex_002', title: 'বার্ষিক পরীক্ষা ২০২৬ (Annual Final Exam)', term: 'Annual', className: 'Class 10', startDate: '2026-11-28', endDate: '2026-12-12', status: 'Upcoming' },
    ];
    for (const item of exams) {
      const { id, ...rest } = item;
      batch2.set(doc(db, 'schools', schoolId, 'exams', id), { ...base, ...rest });
    }

    const marks = [
      { id: 'mk_001', examId: 'ex_001', examTitle: 'অর্ধবার্ষিক পরীক্ষা ২০২৬', studentId: 'st_001', studentName: 'আরিফুর রহমান তানভীর', studentCode: 'SS360-2026-0901', className: 'Class 9', section: 'A', roll: 1, subjectName: 'পদার্থবিজ্ঞান (Physics)', theoryMarks: 68, practicalMarks: 22, totalMarks: 90, fullMarks: 100, grade: 'A+', gpa: 5.0, passed: true },
      { id: 'mk_002', examId: 'ex_001', examTitle: 'অর্ধবার্ষিক পরীক্ষা ২০২৬', studentId: 'st_001', studentName: 'আরিফুর রহমান তানভীর', studentCode: 'SS360-2026-0901', className: 'Class 9', section: 'A', roll: 1, subjectName: 'সাধারণ গণিত (Mathematics)', theoryMarks: 86, practicalMarks: 0, totalMarks: 86, fullMarks: 100, grade: 'A+', gpa: 5.0, passed: true },
      { id: 'mk_003', examId: 'ex_001', examTitle: 'অর্ধবার্ষিক পরীক্ষা ২০২৬', studentId: 'st_002', studentName: 'তাসনিম জাহান নুসরাত', studentCode: 'SS360-2026-0902', className: 'Class 9', section: 'A', roll: 2, subjectName: 'পদার্থবিজ্ঞান (Physics)', theoryMarks: 60, practicalMarks: 21, totalMarks: 81, fullMarks: 100, grade: 'A+', gpa: 5.0, passed: true },
      { id: 'mk_004', examId: 'ex_001', examTitle: 'অর্ধবার্ষিক পরীক্ষা ২০২৬', studentId: 'st_002', studentName: 'তাসনিম জাহান নুসরাত', studentCode: 'SS360-2026-0902', className: 'Class 9', section: 'A', roll: 2, subjectName: 'সাধারণ গণিত (Mathematics)', theoryMarks: 74, practicalMarks: 0, totalMarks: 74, fullMarks: 100, grade: 'A', gpa: 4.0, passed: true },
      { id: 'mk_005', examId: 'ex_001', examTitle: 'অর্ধবার্ষিক পরীক্ষা ২০২৬', studentId: 'st_003', studentName: 'মাহমুদুল হাসান সিয়াম', studentCode: 'SS360-2026-0903', className: 'Class 9', section: 'B', roll: 3, subjectName: 'সাধারণ গণিত (Mathematics)', theoryMarks: 28, practicalMarks: 0, totalMarks: 28, fullMarks: 100, grade: 'F', gpa: 0.0, passed: false },
    ];
    for (const item of marks) {
      const { id, ...rest } = item;
      batch2.set(doc(db, 'schools', schoolId, 'marks', id), { ...base, ...rest });
    }

    if (!batch2Check.exists()) {
      await batch2.commit();
    }

    // Batch 3: Fees, Expenses, Notices, Messages, LMS, Library, Transport, Inventory, Payroll, Leaves, Audit Log
    const batch3Check = await getDoc(doc(db, 'schools', schoolId, 'fees', 'fee_001'));
    const batch3 = writeBatch(db);

    const fees = [
      { id: 'fee_001', invoiceNo: 'INV-2026-1001', studentId: 'st_001', studentName: 'আরিফুর রহমান তানভীর', studentCode: 'SS360-2026-0901', className: 'Class 9', category: 'Tuition', month: 'November 2026', amount: 3500, paidAmount: 3500, dueDate: '2026-11-10', paidDate: '2026-11-06', paymentMethod: 'Bank', status: 'Paid' },
      { id: 'fee_002', invoiceNo: 'INV-2026-1002', studentId: 'st_002', studentName: 'তাসনিম জাহান নুসরাত', studentCode: 'SS360-2026-0902', className: 'Class 9', category: 'Tuition', month: 'November 2026', amount: 3500, paidAmount: 2000, dueDate: '2026-11-10', paidDate: '2026-11-09', paymentMethod: 'Cash', status: 'Partial' },
      { id: 'fee_003', invoiceNo: 'INV-2026-1003', studentId: 'st_003', studentName: 'মাহমুদুল হাসান সিয়াম', studentCode: 'SS360-2026-0903', className: 'Class 9', category: 'Examination', month: 'November 2026', amount: 1800, paidAmount: 0, dueDate: '2026-11-15', paidDate: '', paymentMethod: 'Unpaid', status: 'Overdue' },
      { id: 'fee_004', invoiceNo: 'INV-2026-1004', studentId: 'st_004', studentName: 'ফারহানা ইয়াসমিন মীম', studentCode: 'SS360-2026-1001', className: 'Class 10', category: 'Tuition', month: 'November 2026', amount: 4000, paidAmount: 4000, dueDate: '2026-11-10', paidDate: '2026-11-05', paymentMethod: 'Cash', status: 'Paid' },
      { id: 'fee_005', invoiceNo: 'INV-2026-1005', studentId: 'st_005', studentName: 'নাফিস আহমেদ রাহাত', studentCode: 'SS360-2026-1002', className: 'Class 10', category: 'Transport', month: 'November 2026', amount: 2200, paidAmount: 0, dueDate: '2026-11-25', paidDate: '', paymentMethod: 'Unpaid', status: 'Unpaid' },
    ];
    for (const item of fees) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'fees', id), { ...base, ...rest });
    }

    const expenses = [
      { id: 'exp_001', type: 'Income', category: 'Tuition Collection', title: 'অক্টোবর মাসের বেতন আদায়', amount: 485000, date: '2026-10-30', referenceNo: 'INC-2610' },
      { id: 'exp_002', type: 'Expense', category: 'Salary & Payroll', title: 'অক্টোবর মাসের শিক্ষক ও কর্মী বেতন', amount: 312000, date: '2026-10-31', referenceNo: 'PAY-2610' },
      { id: 'exp_003', type: 'Expense', category: 'Utilities & Internet', title: 'বিদ্যুৎ, পানি ও হাই-স্পিড ব্রডব্যান্ড বিল', amount: 42500, date: '2026-11-05', referenceNo: 'UTL-2611' },
      { id: 'exp_004', type: 'Expense', category: 'Science Lab Supplies', title: 'রসায়ন ও পদার্থবিজ্ঞান ল্যাব যন্ত্রপাতি ক্রয়', amount: 28000, date: '2026-11-12', referenceNo: 'LAB-2611' },
    ];
    for (const item of expenses) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'expenses', id), { ...base, ...rest });
    }

    const notices = [
      { id: 'nt_001', title: 'বার্ষিক পরীক্ষা ২০২৬-এর সময়সূচি প্রকাশ', content: 'আগামী ২৮ নভেম্বর ২০২৬ থেকে ১০ম শ্রেণির বার্ষিক পরীক্ষা শুরু হবে। সকল শিক্ষার্থীকে ২০ নভেম্বরের মধ্যে বকেয়া ফি পরিশোধ করে প্রবেশপত্র সংগ্রহ করার নির্দেশ দেওয়া হলো।', category: 'Exam', audience: 'All Students & Parents', authorName: 'অধ্যাপক ড. রফিকুল ইসলাম', date: today, isRead: false },
      { id: 'nt_002', title: 'অভিভাবক সমাবেশ ও ফলাফল পর্যালোচনা', content: 'আগামী শনিবার সকাল ১০:০০ টায় অডিটোরিয়ামে ৯ম ও ১০ম শ্রেণির অভিভাবক সমাবেশ অনুষ্ঠিত হবে। সকল অভিভাবকের উপস্থিতি একান্তভাবে কাম্য।', category: 'Event', audience: 'Parents', authorName: 'প্রশাসনিক কার্যালয়', date: today, isRead: false },
      { id: 'nt_003', title: 'অনুপস্থিতি সতর্কবার্তা — মাহমুদুল হাসান সিয়াম', content: '৯ম শ্রেণির শিক্ষার্থী মাহমুদুল হাসান সিয়াম (রোল ০৩) আজ বিদ্যালয়ে অনুপস্থিত রয়েছে। অনুগ্রহ করে শ্রেণি শিক্ষকের সাথে যোগাযোগ করুন।', category: 'Attendance', audience: 'Class 9 Parents', authorName: 'স্মার্ট উপস্থিতি সিস্টেম', date: today, isRead: false },
    ];
    for (const item of notices) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'notices', id), { ...base, ...rest });
    }

    const messages = [
      { id: 'msg_001', senderName: 'মোঃ শফিকুর রহমান (অভিভাবক)', senderRole: 'parent', recipientName: 'ফারজানা আক্তার চৌধুরী', studentName: 'আরিফুর রহমান তানভীর', body: 'আসসালামু আলাইকুম ম্যাম, তানভীরের পদার্থবিজ্ঞান প্র্যাকটিক্যাল খাতা জমা দেওয়ার শেষ তারিখ কবে?', sentDate: today },
      { id: 'msg_002', senderName: 'ফারজানা আক্তার চৌধুরী', senderRole: 'teacher', recipientName: 'মোঃ শফিকুর রহমান (অভিভাবক)', studentName: 'আরিফুর রহমান তানভীর', body: 'ওয়ালাইকুম আসসালাম। আগামী বুধবার ল্যাব ক্লাসে প্র্যাকটিক্যাল খাতা জমা দিতে হবে। তানভীরের প্রস্তুতি খুব ভালো।', sentDate: today },
    ];
    for (const item of messages) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'messages', id), { ...base, ...rest });
    }

    const lmsResources = [
      {
        id: 'lms_001',
        title: 'অধ্যায় ৪: কাজ, ক্ষমতা ও শক্তি — সৃজনশীল নোটস',
        resourceType: 'Note',
        className: 'Class 9',
        subjectName: 'পদার্থবিজ্ঞান (Physics)',
        teacherName: 'ফারজানা আক্তার চৌধুরী',
        description: 'এনসিটিবি পাঠ্যবই অনুযায়ী গাণিতিক সমস্যা ও বোর্ড প্রশ্ন সমাধানের পূর্ণাঙ্গ ডিজিটাল নোটস।',
        dueDate: '',
        submissionStatus: 'Open',
      },
      {
        id: 'lms_002',
        title: 'অ্যাসাইনমেন্ট: ত্রিকোণমিতি অনুশীলনী ৯.১',
        resourceType: 'Assignment',
        className: 'Class 9',
        subjectName: 'সাধারণ গণিত (Mathematics)',
        teacherName: 'ফারজানা আক্তার চৌধুরী',
        description: 'অনুশীলনী ৯.১ এর ১ থেকে ১৫ নম্বর গাণিতিক সমস্যা সমাধান করে জমা দাও।',
        dueDate: '2026-11-26',
        submissionStatus: 'Open',
      },
      {
        id: 'lms_003',
        title: 'আইসিটি অনলাইন কুইজ: ডিজিটাল ডিভাইস ও লজিক গেট',
        resourceType: 'Quiz',
        className: 'Class 9',
        subjectName: 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)',
        teacherName: 'মোঃ তানভীর আহমেদ',
        description: 'মৌলিক ও সার্বজনীন লজিক গেট বিষয়ক বহুনির্বাচনি মূল্যায়ন।',
        dueDate: '2026-11-28',
        submissionStatus: 'Open',
        quizQuestions: [
          {
            question: 'নিচের কোনটি সার্বজনীন (Universal) লজিক গেট?',
            options: ['AND গেট', 'OR গেট', 'NAND গেট', 'XOR গেট'],
            correctIndex: 2,
            explanation: 'NAND এবং NOR গেটকে সার্বজনীন গেট বলা হয়।',
          },
          {
            question: 'বাইনারি সংখ্যা পদ্ধতিতে মোট কয়টি অঙ্ক ব্যবহৃত হয়?',
            options: ['২টি (০ এবং ১)', '৮টি', '১০টি', '১৬টি'],
            correctIndex: 0,
            explanation: 'বাইনারি পদ্ধতির ভিত্তি ২, তাই ০ এবং ১ ব্যবহৃত হয়।',
          },
        ],
      },
    ];
    for (const item of lmsResources) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'lms_resources', id), { ...base, ...rest });
    }

    const books = [
      { id: 'bk_001', isbn: '978-984-01-2341', title: 'উচ্চতর পদার্থবিজ্ঞান (১ম খণ্ড)', author: 'ড. শাহজাহান তপন', category: 'Science', totalCopies: 25, availableCopies: 21, shelfLocation: 'Rack A-2' },
      { id: 'bk_002', isbn: '978-984-02-8842', title: 'সঞ্চিতা — কাজী নজরুল ইসলাম', author: 'কাজী নজরুল ইসলাম', category: 'Literature', totalCopies: 15, availableCopies: 14, shelfLocation: 'Rack B-1' },
      { id: 'bk_003', isbn: '978-984-03-5521', title: 'কম্পিউটার প্রোগ্রামিং (১ম খণ্ড)', author: 'তামিম শাহরিয়ার সুবিন', category: 'ICT', totalCopies: 18, availableCopies: 15, shelfLocation: 'Rack C-4' },
    ];
    for (const item of books) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'library_books', id), { ...base, ...rest });
    }

    batch3.set(doc(db, 'schools', schoolId, 'book_transactions', 'btx_001'), {
      ...base,
      bookId: 'bk_003',
      bookTitle: 'কম্পিউটার প্রোগ্রামিং (১ম খণ্ড)',
      borrowerName: 'আরিফুর রহমান তানভীর',
      borrowerType: 'Student',
      issueDate: '2026-11-05',
      dueDate: '2026-11-18',
      returnDate: '',
      fineAmount: 10,
      status: 'Overdue',
    });

    const routes = [
      { id: 'tr_001', busNumber: 'ঢাকা মেট্রো-স-১১-২৪৮২', routeName: 'ধানমন্ডি — মিরপুর ১০ রুট', driverName: 'মোঃ কামাল হোসেন', driverPhone: '01722-334411', assistantName: 'সোহেল রানা', pickupPoints: 'মিরপুর ১০ · কাজীপাড়া · আসাদগেট · ধানমন্ডি', monthlyFee: 2200, allocatedStudents: 34, capacity: 42, gpsStatus: 'API Ready' },
      { id: 'tr_002', busNumber: 'ঢাকা মেট্রো-স-১১-৫৮৯১', routeName: 'উত্তরা — বনানী — ধানমন্ডি রুট', driverName: 'মোঃ জসিম উদ্দিন', driverPhone: '01824-556677', assistantName: 'রবিউল ইসলাম', pickupPoints: 'উত্তরা সেক্টর ৭ · এয়ারপোর্ট · বনানী · ফার্মগেট', monthlyFee: 2500, allocatedStudents: 29, capacity: 42, gpsStatus: 'Hardware Not Connected' },
    ];
    for (const item of routes) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'transport', id), { ...base, ...rest });
    }

    const inventory = [
      { id: 'inv_001', assetCode: 'AST-IT-01', name: 'ডেল কোর আই-৭ কম্পিউটার সেট (ICT Lab)', category: 'IT & Computer', quantity: 30, minStock: 25, unitCost: 62000, supplier: 'Star Tech BD', condition: 'Good' },
      { id: 'inv_002', assetCode: 'AST-LAB-04', name: 'ডিজিটাল মাইক্রোস্কোপ (Biology Lab)', category: 'Laboratory', quantity: 8, minStock: 10, unitCost: 14500, supplier: 'Dhaka Scientific Co.', condition: 'Maintenance Needed' },
      { id: 'inv_003', assetCode: 'AST-FUR-12', name: 'স্টিল ফ্রেম শিক্ষার্থী বেঞ্চ (২ সিট)', category: 'Furniture', quantity: 180, minStock: 150, unitCost: 4800, supplier: 'Hatil Institutional', condition: 'Good' },
    ];
    for (const item of inventory) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'inventory', id), { ...base, ...rest });
    }

    const payroll = [
      { id: 'pay_001', staffId: 'emp_001', staffName: 'অধ্যাপক ড. রফিকুল ইসলাম', designation: 'Principal', month: 'November 2026', baseSalary: 72000, allowances: 14000, deductions: 3500, netSalary: 82500, status: 'Paid', paidDate: '2026-11-02' },
      { id: 'pay_002', staffId: 'emp_002', staffName: 'ফারজানা আক্তার চৌধুরী', designation: 'Senior Teacher', month: 'November 2026', baseSalary: 42000, allowances: 8500, deductions: 1500, netSalary: 49000, status: 'Pending', paidDate: '' },
      { id: 'pay_003', staffId: 'emp_003', staffName: 'মোঃ তানভীর আহমেদ', designation: 'Assistant Teacher', month: 'November 2026', baseSalary: 38000, allowances: 7000, deductions: 1200, netSalary: 43800, status: 'Pending', paidDate: '' },
    ];
    for (const item of payroll) {
      const { id, ...rest } = item;
      batch3.set(doc(db, 'schools', schoolId, 'payroll', id), { ...base, ...rest });
    }

    batch3.set(doc(db, 'schools', schoolId, 'leaves', 'lv_001'), {
      ...base,
      staffName: 'মোঃ তানভীর আহমেদ',
      leaveType: 'Casual',
      fromDate: '2026-11-24',
      toDate: '2026-11-25',
      reason: 'পারিবারিক জরুরি কাজের জন্য ২ দিনের নৈমিত্তিক ছুটি আবেদন।',
      status: 'Pending',
    });

    batch3.set(doc(db, 'schools', schoolId, 'audit_logs', 'log_init_01'), {
      schoolId,
      ownerUid: uid,
      linkedUserUids: [uid],
      actorName: userName || 'System Admin',
      actorRole: 'super_admin',
      action: 'INITIALIZE_TENANT',
      module: 'Settings',
      details: "Dreamer's School & College (EIIN-161971) এর ক্লাউড ডাটাবেস প্রস্তুত করা হয়েছে।",
      createdAt: serverTimestamp(),
    });

    if (!batch3Check.exists()) {
      await batch3.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `schools/${schoolId}`);
  }
}
