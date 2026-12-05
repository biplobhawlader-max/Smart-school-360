import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Fingerprint,
  HardDrive,
  Laptop,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { formatBDDate } from '../lib/utils';
import { AttendanceRecord, BiometricDevice, StaffMember, Student } from '../types';

interface BiometricPunchEvent {
  punchId: string;
  schoolId: string;
  serialNumber: string;
  pin: string;
  timestamp: string;
  date: string;
  time24: string;
  timeDisplay: string;
  verifyMode: 'Fingerprint' | 'Face' | 'RFID' | 'Password' | 'Biometric';
  punchState: 'check_in' | 'check_out' | 'auto';
  source: 'adms' | 'webhook' | 'test';
  receivedAt: string;
}

interface BiometricConfigResponse {
  secretConfigured: boolean;
  secretHint: string | null;
  previewPairingKey: string | null;
  bufferedCount: number;
  heartbeats: Array<{ serialNumber: string; schoolId: string; lastSeenAt: string }>;
}

interface ParsedUsbRow {
  rowId: string;
  pin: string;
  date: string;
  time24: string;
  timeDisplay: string;
  verifyMode: 'Fingerprint' | 'Face' | 'RFID' | 'Biometric';
  punchState: 'check_in' | 'check_out' | 'auto';
  matchedTarget:
    | { type: 'student'; item: Student }
    | { type: 'staff'; item: StaffMember }
    | null;
}

interface BiometricAttendancePanelProps {
  selectedDate: string;
  attendanceMap: Map<string, AttendanceRecord>;
}

function formatTimeDisplayFrom24(hh: string, mm: string): string {
  const hNum = Number(hh);
  const period = hNum >= 12 ? 'PM' : 'AM';
  const h12 = hNum % 12 === 0 ? 12 : hNum % 12;
  return `${String(h12).padStart(2, '0')}:${mm} ${period}`;
}

function parseUsbTimestamp(raw: string): { date: string; time24: string; timeDisplay: string } | null {
  const clean = raw.trim().replace(/^["']|["']$/g, '');
  // YYYY-MM-DD HH:mm(:ss) or YYYY/MM/DD HH:mm(:ss)
  const isoMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?/i);
  if (isoMatch) {
    const [, y, m, d, hRaw, min, , ampm] = isoMatch;
    let hNum = Number(hRaw);
    if (ampm) {
      if (ampm.toUpperCase() === 'PM' && hNum < 12) hNum += 12;
      if (ampm.toUpperCase() === 'AM' && hNum === 12) hNum = 0;
    }
    const hh = String(hNum).padStart(2, '0');
    const mm = min.padStart(2, '0');
    return {
      date: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
      time24: `${hh}:${mm}`,
      timeDisplay: formatTimeDisplayFrom24(hh, mm),
    };
  }
  // DD/MM/YYYY HH:mm(:ss) (common in BD BioTime / ZKTime CSV exports)
  const dmyMatch = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?/i);
  if (dmyMatch) {
    const [, d, m, y, hRaw, min, , ampm] = dmyMatch;
    let hNum = Number(hRaw);
    if (ampm) {
      if (ampm.toUpperCase() === 'PM' && hNum < 12) hNum += 12;
      if (ampm.toUpperCase() === 'AM' && hNum === 12) hNum = 0;
    }
    const hh = String(hNum).padStart(2, '0');
    const mm = min.padStart(2, '0');
    return {
      date: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
      time24: `${hh}:${mm}`,
      timeDisplay: formatTimeDisplayFrom24(hh, mm),
    };
  }
  return null;
}

export const BiometricAttendancePanel: React.FC<BiometricAttendancePanelProps> = ({
  selectedDate,
}) => {
  const {
    data,
    schoolId,
    firebaseUser,
    language,
    createRecord,
    updateRecord,
    deleteRecord,
    logAudit,
    pushToast,
    effectiveRole,
  } = useSchool();

  const [subTab, setSubTab] = useState<'devices' | 'usb' | 'bridge' | 'pins'>('devices');
  const [config, setConfig] = useState<BiometricConfigResponse | null>(null);
  const [punches, setPunches] = useState<BiometricPunchEvent[]>([]);
  const [loadingBuffer, setLoadingBuffer] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [defaultCutoff, setDefaultCutoff] = useState('08:30');

  // Device registration modal/form
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [savingDevice, setSavingDevice] = useState(false);
  const [deviceForm, setDeviceForm] = useState({
    serialNumber: '',
    deviceName: '',
    model: 'ZKTeco K40 / F18',
    location: 'Main Academic Gate',
    connectionMode: 'ADMS_PUSH' as BiometricDevice['connectionMode'],
    localIp: '192.168.1.201',
    port: 4370,
    lateCutoffTime: '08:30',
  });

  // Admin test punch state
  const [testTargetKey, setTestTargetKey] = useState('');
  const [testPunchState, setTestPunchState] = useState<'check_in' | 'check_out'>('check_in');
  const [sendingTest, setSendingTest] = useState(false);

  // USB / BioTime file import state
  const [usbRows, setUsbRows] = useState<ParsedUsbRow[]>([]);
  const [usbFileName, setUsbFileName] = useState('');
  const [committingUsb, setCommittingUsb] = useState(false);

  // PIN Mapper state
  const [pinSearch, setPinSearch] = useState('');
  const [pinFilterType, setPinFilterType] = useState<'all' | 'students' | 'staff'>('all');
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [savingPinId, setSavingPinId] = useState<string | null>(null);

  const canManageDevices = ['super_admin', 'principal', 'vice_principal', 'admin', 'hr_manager'].includes(
    effectiveRole
  );
  const canSyncPunches = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'hr_manager'].includes(
    effectiveRole
  );

  // Build PIN & Code lookup index across active students and staff
  const pinMatcher = useMemo(() => {
    const map = new Map<string, { type: 'student'; item: Student } | { type: 'staff'; item: StaffMember }>();
    for (const st of data.students) {
      if (st.status !== 'Active') continue;
      if (st.biometricPin?.trim()) {
        map.set(st.biometricPin.trim().toLowerCase(), { type: 'student', item: st });
      }
      map.set(st.studentCode.trim().toLowerCase(), { type: 'student', item: st });
    }
    for (const emp of data.staff) {
      if (emp.status !== 'Active') continue;
      if (emp.biometricPin?.trim()) {
        map.set(emp.biometricPin.trim().toLowerCase(), { type: 'staff', item: emp });
      }
      map.set(emp.employeeCode.trim().toLowerCase(), { type: 'staff', item: emp });
    }
    return map;
  }, [data.students, data.staff]);

  const matchPin = useCallback(
    (rawPin: string) => {
      const clean = rawPin.trim().toLowerCase();
      if (!clean) return null;
      return pinMatcher.get(clean) || null;
    },
    [pinMatcher]
  );

  const getToken = useCallback(async () => {
    if (!firebaseUser) return null;
    return firebaseUser.getIdToken();
  }, [firebaseUser]);

  const loadConfigAndPunches = useCallback(async () => {
    const token = await getToken();
    if (!token || !schoolId) return;
    setLoadingBuffer(true);
    try {
      const [cfgRes, punchRes] = await Promise.all([
        fetch(`/api/attendance/biometric-config?schoolId=${encodeURIComponent(schoolId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`/api/attendance/biometric-punches?schoolId=${encodeURIComponent(schoolId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (cfgRes.ok) {
        setConfig((await cfgRes.json()) as BiometricConfigResponse);
      }
      if (punchRes.ok) {
        const json = (await punchRes.json()) as { punches?: BiometricPunchEvent[] };
        setPunches(Array.isArray(json.punches) ? json.punches : []);
      }
    } catch {
      // Non-blocking background poll
    } finally {
      setLoadingBuffer(false);
    }
  }, [getToken, schoolId]);

  // Register device serial numbers with backend router whenever Firestore device list updates
  useEffect(() => {
    let active = true;
    const syncRegistry = async () => {
      const token = await getToken();
      if (!token || !schoolId || data.biometricDevices.length === 0) return;
      const serialNumbers = data.biometricDevices
        .filter((d) => d.status === 'Active')
        .map((d) => d.serialNumber)
        .filter(Boolean);
      if (serialNumbers.length === 0) return;
      await fetch('/api/attendance/biometric-registry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ schoolId, serialNumbers }),
      }).catch(() => {});
    };
    if (active) {
      void syncRegistry();
    }
    return () => {
      active = false;
    };
  }, [getToken, schoolId, data.biometricDevices]);

  // Initial load + optional 8s polling when panel is open
  useEffect(() => {
    void loadConfigAndPunches();
    if (!autoSync) return;
    const timer = window.setInterval(() => {
      void loadConfigAndPunches();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadConfigAndPunches, autoSync]);

  // Commit a batch of punch rows (from ADMS/Webhook buffer or USB file) to Cloud Firestore
  const commitPunchesToFirestore = useCallback(
    async (
      items: Array<{
        pin: string;
        date: string;
        time24: string;
        timeDisplay: string;
        verifyMode: 'Fingerprint' | 'Face' | 'RFID' | 'Password' | 'Biometric';
        punchState: 'check_in' | 'check_out' | 'auto';
        serialNumber: string;
        punchId?: string;
      }>,
      sourceLabel: string
    ) => {
      // Build mutable working copy of existing attendance docs by date+target
      const existingByDocId = new Map<string, AttendanceRecord>();
      for (const rec of data.attendance) {
        const docId = `att_${rec.date}_${rec.targetId}`.replace(/[^a-zA-Z0-9_-]/g, '');
        existingByDocId.set(docId, rec);
      }

      const deviceCutoffMap = new Map<string, string>();
      for (const dev of data.biometricDevices) {
        deviceCutoffMap.set(dev.serialNumber, dev.lateCutoffTime || defaultCutoff);
      }

      let createdCount = 0;
      let updatedCount = 0;
      let unmatchedCount = 0;
      const ackPunchIds: string[] = [];

      for (const row of items) {
        const matched = matchPin(row.pin);
        if (!matched) {
          unmatchedCount += 1;
          continue;
        }

        const targetId = matched.item.id;
        const targetType = matched.type;
        const targetCode =
          matched.type === 'student' ? matched.item.studentCode : matched.item.employeeCode;
        const targetName = matched.item.nameBn;
        const className =
          matched.type === 'student' ? matched.item.className : matched.item.department;
        const section = matched.type === 'student' ? matched.item.section : 'Staff';
        const docId = `att_${row.date}_${targetId}`.replace(/[^a-zA-Z0-9_-]/g, '');
        const existing = existingByDocId.get(docId);
        const cutoff = deviceCutoffMap.get(row.serialNumber) || defaultCutoff;
        const method: AttendanceRecord['method'] =
          row.verifyMode === 'Fingerprint'
            ? 'Fingerprint'
            : row.verifyMode === 'RFID'
            ? 'RFID'
            : 'Biometric';

        if (existing) {
          const patch: Record<string, unknown> = {
            method,
            deviceId: row.serialNumber.slice(0, 64),
          };
          if (row.punchState === 'check_out') {
            patch.checkOutTime = row.timeDisplay;
          } else if (row.punchState === 'check_in') {
            if (!existing.checkInTime) {
              patch.checkInTime = row.timeDisplay;
              patch.status = row.time24 > cutoff ? 'Late' : 'Present';
            }
          } else {
            // Auto check-in vs check-out
            if (!existing.checkInTime) {
              patch.checkInTime = row.timeDisplay;
              patch.status = row.time24 > cutoff ? 'Late' : 'Present';
            } else if (row.timeDisplay !== existing.checkInTime) {
              patch.checkOutTime = row.timeDisplay;
            }
          }
          await updateRecord('attendance', existing.id, patch);
          existingByDocId.set(docId, {
            ...existing,
            ...(patch as Partial<AttendanceRecord>),
          });
          updatedCount += 1;
        } else {
          const status: AttendanceRecord['status'] =
            row.punchState === 'check_out'
              ? 'Present'
              : row.time24 > cutoff
              ? 'Late'
              : 'Present';
          const payload: Record<string, unknown> = {
            date: row.date,
            targetType,
            targetId,
            targetCode,
            targetName,
            className,
            section,
            status,
            method,
            deviceId: row.serialNumber.slice(0, 64),
            remarks: `ZKTeco ${row.verifyMode} (${row.serialNumber})`,
          };
          if (row.punchState === 'check_out') {
            payload.checkOutTime = row.timeDisplay;
          } else {
            payload.checkInTime = row.timeDisplay;
          }
          await createRecord('attendance', payload, docId);
          existingByDocId.set(docId, {
            id: docId,
            schoolId,
            ownerUid: '',
            linkedUserUids: [],
            ...(payload as Omit<AttendanceRecord, 'id' | 'schoolId' | 'ownerUid' | 'linkedUserUids'>),
          });
          createdCount += 1;
        }

        if (row.punchId) {
          ackPunchIds.push(row.punchId);
        }
      }

      if (createdCount + updatedCount > 0) {
        await logAudit(
          'BIOMETRIC_SYNC',
          'Attendance',
          `${sourceLabel}: created ${createdCount}, updated ${updatedCount}, unmatched ${unmatchedCount}`
        );
      }

      return { createdCount, updatedCount, unmatchedCount, ackPunchIds };
    },
    [
      data.attendance,
      data.biometricDevices,
      defaultCutoff,
      matchPin,
      updateRecord,
      createRecord,
      schoolId,
      logAudit,
    ]
  );

  const handleSyncBufferedPunches = async () => {
    if (!canSyncPunches || punches.length === 0) return;
    setSyncing(true);
    try {
      const res = await commitPunchesToFirestore(punches, 'ZKTeco Cloud Buffer');
      if (res.ackPunchIds.length > 0) {
        const token = await getToken();
        if (token) {
          await fetch('/api/attendance/biometric-ack', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ schoolId, punchIds: res.ackPunchIds }),
          });
        }
      }
      // Update lastSyncAt on active devices
      const syncTs = new Date().toISOString();
      for (const dev of data.biometricDevices.filter((d) => d.status === 'Active')) {
        await updateRecord('biometric_devices', dev.id, { lastSyncAt: syncTs }).catch(() => {});
      }
      await loadConfigAndPunches();
      pushToast({
        title:
          language === 'bn'
            ? `ফিঙ্গারপ্রিন্ট হাজিরা সিঙ্ক সম্পন্ন (${res.createdCount + res.updatedCount}টি)`
            : `Biometric Sync Complete (${res.createdCount + res.updatedCount} saved)`,
        message:
          res.unmatchedCount > 0
            ? language === 'bn'
              ? `${res.unmatchedCount}টি PIN কোনো শিক্ষার্থী/কর্মীর সাথে মেলেনি (PIN ম্যাপিং চেক করুন)।`
              : `${res.unmatchedCount} unmatched PIN(s) left in buffer — map them in PIN Mapping.`
            : undefined,
        type: res.unmatchedCount > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      pushToast({
        title: language === 'bn' ? 'সিঙ্ক ত্রুটি' : 'Sync Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageDevices || !deviceForm.serialNumber.trim() || !deviceForm.deviceName.trim()) return;
    setSavingDevice(true);
    try {
      const sn = deviceForm.serialNumber.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      await createRecord('biometric_devices', {
        serialNumber: sn.slice(0, 64),
        deviceName: deviceForm.deviceName.trim().slice(0, 120),
        model: deviceForm.model.trim().slice(0, 80),
        location: deviceForm.location.trim().slice(0, 120),
        connectionMode: deviceForm.connectionMode,
        localIp: deviceForm.localIp.trim().slice(0, 64),
        port: Math.min(65535, Math.max(1, Math.round(Number(deviceForm.port) || 4370))),
        lateCutoffTime: deviceForm.lateCutoffTime || '08:30',
        status: 'Active',
      });
      await logAudit('REGISTER_BIOMETRIC_DEVICE', 'Attendance', `Registered ZKTeco terminal ${sn}`);
      pushToast({
        title: language === 'bn' ? 'ZKTeco ডিভাইস যুক্ত হয়েছে' : 'Biometric terminal registered',
        type: 'success',
      });
      setDeviceModalOpen(false);
      setDeviceForm({
        serialNumber: '',
        deviceName: '',
        model: 'ZKTeco K40 / F18',
        location: 'Main Academic Gate',
        connectionMode: 'ADMS_PUSH',
        localIp: '192.168.1.201',
        port: 4370,
        lateCutoffTime: '08:30',
      });
    } catch (err) {
      pushToast({
        title: 'Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingDevice(false);
    }
  };

  const handleSendTestPunch = async () => {
    if (!testTargetKey) return;
    const token = await getToken();
    if (!token) return;
    setSendingTest(true);
    try {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      const sn = data.biometricDevices[0]?.serialNumber || 'ZK-TERMINAL-01';
      const resp = await fetch('/api/attendance/biometric-push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          schoolId,
          serialNumber: sn,
          pin: testTargetKey,
          timestamp: `${selectedDate} ${hh}:${mm}:${ss}`,
          verifyMode: '1',
          punchState: testPunchState,
          source: 'test',
        }),
      });
      if (!resp.ok) {
        const errJson = (await resp.json()) as { error?: string };
        throw new Error(errJson.error || 'Test punch failed');
      }
      await loadConfigAndPunches();
      pushToast({
        title: language === 'bn' ? 'টেস্ট পাঞ্চ বাফারে এসেছে' : 'Test punch received in buffer',
        message:
          language === 'bn'
            ? 'এখন "ফায়ারস্টোরে সিঙ্ক করুন" বাটনে ক্লিক করে হাজিরা সংরক্ষণ করুন।'
            : 'Click "Sync to Firestore" to commit this punch.',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Test Punch Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSendingTest(false);
    }
  };

  const handleUsbFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUsbFileName(file.name);
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed: ParsedUsbRow[] = [];

    for (let i = 0; i < lines.length && parsed.length < 1500; i += 1) {
      const line = lines[i];
      // Support Tab (.dat), Comma (.csv), or Semicolon
      const cols = line.includes('\t')
        ? line.split('\t')
        : line.includes(';')
        ? line.split(';')
        : line.split(',');

      if (cols.length < 2) continue;
      const rawPin = cols[0].trim().replace(/^["']|["']$/g, '');
      // Skip header lines
      if (
        i === 0 &&
        /^(pin|ac-?no|user\s*id|enroll|id|emp)/i.test(rawPin)
      ) {
        continue;
      }
      const tsParsed = parseUsbTimestamp(cols[1] || '');
      if (!rawPin || !tsParsed) continue;

      const rawState = (cols[2] || '').trim().toLowerCase();
      const rawVerify = (cols[3] || '1').trim().toLowerCase();
      const punchState: ParsedUsbRow['punchState'] =
        rawState === '1' || rawState === '5' || rawState.includes('out')
          ? 'check_out'
          : rawState === '0' || rawState === '4' || rawState.includes('in')
          ? 'check_in'
          : 'auto';

      const verifyMode: ParsedUsbRow['verifyMode'] =
        rawVerify === '15' || rawVerify.includes('face')
          ? 'Face'
          : rawVerify === '4' || rawVerify.includes('rfid') || rawVerify.includes('card')
          ? 'RFID'
          : rawVerify === '1' || rawVerify.includes('fp') || rawVerify.includes('finger')
          ? 'Fingerprint'
          : 'Biometric';

      parsed.push({
        rowId: `usb_${i}_${rawPin}`,
        pin: rawPin,
        date: tsParsed.date,
        time24: tsParsed.time24,
        timeDisplay: tsParsed.timeDisplay,
        verifyMode,
        punchState,
        matchedTarget: matchPin(rawPin),
      });
    }

    setUsbRows(parsed);
    e.target.value = '';
    if (parsed.length === 0) {
      pushToast({
        title: language === 'bn' ? 'বৈধ কোনো পাঞ্চ পাওয়া যায়নি' : 'No valid attendance rows found',
        message:
          language === 'bn'
            ? 'ZKTeco attlog.dat (Tab-separated) অথবা PIN,DateTime ফরম্যাটের CSV ব্যবহার করুন।'
            : 'Expected ZKTeco attlog.dat (PIN\\tYYYY-MM-DD HH:MM:SS) or CSV (PIN,DateTime).',
        type: 'warning',
      });
    }
  };

  const handleCommitUsbRows = async () => {
    const matchedRows = usbRows.filter((r) => r.matchedTarget !== null);
    if (matchedRows.length === 0) return;
    setCommittingUsb(true);
    try {
      const res = await commitPunchesToFirestore(
        matchedRows.map((r) => ({
          pin: r.pin,
          date: r.date,
          time24: r.time24,
          timeDisplay: r.timeDisplay,
          verifyMode: r.verifyMode,
          punchState: r.punchState,
          serialNumber: `USB-${usbFileName.slice(0, 20) || 'IMPORT'}`,
        })),
        `ZKTeco USB Import (${usbFileName})`
      );
      pushToast({
        title:
          language === 'bn'
            ? `${res.createdCount + res.updatedCount}টি বায়োমেট্রিক লগ সেভ হয়েছে`
            : `Imported ${res.createdCount + res.updatedCount} biometric logs`,
        type: 'success',
      });
      setUsbRows([]);
      setUsbFileName('');
    } catch (err) {
      pushToast({
        title: 'Import Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setCommittingUsb(false);
    }
  };

  const handleSavePin = async (
    targetType: 'student' | 'staff',
    docId: string,
    nextPin: string
  ) => {
    setSavingPinId(docId);
    try {
      await updateRecord(targetType === 'student' ? 'students' : 'staff', docId, {
        biometricPin: nextPin.trim().slice(0, 40),
      });
      pushToast({
        title: language === 'bn' ? 'বায়োমেট্রিক PIN সংরক্ষিত' : 'Biometric PIN saved',
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Save Error',
        message: err instanceof Error ? err.message : String(err),
        type: 'error',
      });
    } finally {
      setSavingPinId(null);
    }
  };

  const appOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://your-school-app.run.app';
  const displayKey = config?.previewPairingKey || '<YOUR_ZKTECO_WEBHOOK_SECRET>';
  const admsServerPath = `${appOrigin}/api/zkteco/${displayKey}`;
  const webhookEndpoint = `${appOrigin}/api/attendance/biometric-push`;

  const bridgeScriptContent = useMemo(() => {
    const firstIp = data.biometricDevices.find((d) => d.localIp)?.localIp || '192.168.1.201';
    const firstPort = data.biometricDevices.find((d) => d.port)?.port || 4370;
    const firstSn = data.biometricDevices[0]?.serialNumber || 'ZK-MAIN-GATE';
    return `/**
 * Smart School 360 — Local LAN ZKTeco Bridge Agent
 * Run on any Windows/Linux reception PC on the same Wi-Fi/LAN as your ZKTeco terminal.
 *
 * Setup:
 *   npm init -y && npm install node-zklib
 *   node zkteco-bridge.mjs
 */
import ZKLib from 'node-zklib';

const DEVICE_IP = '${firstIp}';
const DEVICE_PORT = ${firstPort};
const DEVICE_SN = '${firstSn}';
const SCHOOL_ID = '${schoolId}';
const WEBHOOK_URL = '${webhookEndpoint}';
const BIOMETRIC_KEY = '${displayKey}';
const POLL_INTERVAL_MS = 15000;

const sentKeys = new Set();

async function syncOnce() {
  const zk = new ZKLib(DEVICE_IP, DEVICE_PORT, 10000, 4000);
  try {
    await zk.createSocket();
    const logs = await zk.getAttendances();
    const rows = Array.isArray(logs?.data) ? logs.data : [];
    const todayPrefix = new Date().toISOString().slice(0, 10);

    const pending = [];
    for (const row of rows) {
      const pin = String(row.deviceUserId || row.userSn || '').trim();
      const dt = new Date(row.recordTime);
      if (!pin || Number.isNaN(dt.getTime())) continue;
      const isoLocal =
        dt.getFullYear() + '-' +
        String(dt.getMonth() + 1).padStart(2, '0') + '-' +
        String(dt.getDate()).padStart(2, '0') + ' ' +
        String(dt.getHours()).padStart(2, '0') + ':' +
        String(dt.getMinutes()).padStart(2, '0') + ':' +
        String(dt.getSeconds()).padStart(2, '0');
      if (!isoLocal.startsWith(todayPrefix)) continue;
      const key = pin + '::' + isoLocal;
      if (sentKeys.has(key)) continue;
      pending.push({ pin, timestamp: isoLocal, verifyMode: '1', punchState: 'auto', key });
    }

    if (pending.length > 0) {
      const resp = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Biometric-Key': BIOMETRIC_KEY,
        },
        body: JSON.stringify({
          schoolId: SCHOOL_ID,
          serialNumber: DEVICE_SN,
          punches: pending.map(({ key: _k, ...p }) => p),
        }),
      });
      if (resp.ok) {
        pending.forEach((p) => sentKeys.add(p.key));
        console.log('[' + new Date().toLocaleTimeString() + '] Synced ' + pending.length + ' punches.');
      } else {
        console.error('Webhook rejected:', resp.status, await resp.text());
      }
    }
  } catch (err) {
    console.error('ZKTeco bridge poll error:', err.message || err);
  } finally {
    try { await zk.disconnect(); } catch {}
  }
}

console.log('Smart School 360 ZKTeco Bridge started for', DEVICE_IP + ':' + DEVICE_PORT);
void syncOnce();
setInterval(syncOnce, POLL_INTERVAL_MS);
`;
  }, [data.biometricDevices, schoolId, webhookEndpoint, displayKey]);

  const copyText = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    pushToast({
      title: language === 'bn' ? `${label} কপি হয়েছে` : `${label} copied`,
      type: 'success',
    });
  };

  const downloadBridgeScript = () => {
    const blob = new Blob([bridgeScriptContent], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zkteco-bridge.mjs';
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredPinDirectory = useMemo(() => {
    const q = pinSearch.trim().toLowerCase();
    const rows: Array<{
      id: string;
      type: 'student' | 'staff';
      code: string;
      nameBn: string;
      nameEn: string;
      meta: string;
      biometricPin: string;
    }> = [];

    if (pinFilterType === 'all' || pinFilterType === 'students') {
      for (const st of data.students) {
        if (st.status !== 'Active') continue;
        if (
          !q ||
          st.nameBn.toLowerCase().includes(q) ||
          st.nameEn.toLowerCase().includes(q) ||
          st.studentCode.toLowerCase().includes(q) ||
          (st.biometricPin || '').toLowerCase().includes(q)
        ) {
          rows.push({
            id: st.id,
            type: 'student',
            code: st.studentCode,
            nameBn: st.nameBn,
            nameEn: st.nameEn,
            meta: `${st.className} (${st.section}) · Roll ${st.roll}`,
            biometricPin: st.biometricPin || '',
          });
        }
      }
    }

    if (pinFilterType === 'all' || pinFilterType === 'staff') {
      for (const emp of data.staff) {
        if (emp.status !== 'Active') continue;
        if (
          !q ||
          emp.nameBn.toLowerCase().includes(q) ||
          emp.nameEn.toLowerCase().includes(q) ||
          emp.employeeCode.toLowerCase().includes(q) ||
          (emp.biometricPin || '').toLowerCase().includes(q)
        ) {
          rows.push({
            id: emp.id,
            type: 'staff',
            code: emp.employeeCode,
            nameBn: emp.nameBn,
            nameEn: emp.nameEn,
            meta: `${emp.designation} · ${emp.department}`,
            biometricPin: emp.biometricPin || '',
          });
        }
      }
    }

    return rows.slice(0, 60);
  }, [data.students, data.staff, pinSearch, pinFilterType]);

  const selectableTargets = useMemo(() => {
    const list: Array<{ pinValue: string; label: string }> = [];
    for (const st of data.students.slice(0, 25)) {
      if (st.status !== 'Active') continue;
      const pinValue = st.biometricPin?.trim() || st.studentCode;
      list.push({
        pinValue,
        label: `${st.nameBn} (${st.className} · PIN: ${pinValue})`,
      });
    }
    for (const emp of data.staff.slice(0, 15)) {
      if (emp.status !== 'Active') continue;
      const pinValue = emp.biometricPin?.trim() || emp.employeeCode;
      list.push({
        pinValue,
        label: `${emp.nameBn} (${emp.designation} · PIN: ${pinValue})`,
      });
    }
    return list;
  }, [data.students, data.staff]);

  useEffect(() => {
    if (!testTargetKey && selectableTargets.length > 0) {
      setTestTargetKey(selectableTargets[0].pinValue);
    }
  }, [selectableTargets, testTargetKey]);

  const matchedUsbCount = usbRows.filter((r) => r.matchedTarget !== null).length;

  return (
    <div className="space-y-6">
      {/* Top Status & Action Header */}
      <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center shadow-md shrink-0">
              <Fingerprint className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'ZKTeco ও ফিঙ্গারপ্রিন্ট বায়োমেট্রিক হাজিরা হাব'
                  : 'ZKTeco & Fingerprint Biometric Attendance Hub'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {language === 'bn'
                  ? 'ADMS ক্লাউড পুশ, লোকাল LAN ব্রিজ অথবা USB (.dat / .csv) ফাইল আপলোডের মাধ্যমে রিয়েল-টাইম ফিঙ্গারপ্রিন্ট ও RFID হাজিরা সংগ্রহ করুন।'
                  : 'Connect ZKTeco terminals via ADMS Cloud Push, Local LAN Bridge, or USB (.dat / .csv) log import with automatic Check-In / Check-Out and Late detection.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1.5 rounded-lg">
              <span>{language === 'bn' ? 'বিলম্ব সময়:' : 'Late After:'}</span>
              <input
                type="time"
                value={defaultCutoff}
                onChange={(e) => setDefaultCutoff(e.target.value)}
                className="bg-transparent font-mono text-xs focus:outline-none"
              />
            </label>

            <button
              type="button"
              onClick={() => setAutoSync((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                autoSync
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {autoSync ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {autoSync
                ? language === 'bn'
                  ? 'অটো-পোল চালু'
                  : 'Auto-Poll ON'
                : language === 'bn'
                ? 'অটো-পোল বন্ধ'
                : 'Auto-Poll OFF'}
            </button>

            <button
              type="button"
              onClick={() => void loadConfigAndPunches()}
              disabled={loadingBuffer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-control text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBuffer ? 'animate-spin' : ''}`} />
              {language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
            </button>

            {canSyncPunches && (
              <button
                type="button"
                disabled={syncing || punches.length === 0}
                onClick={() => void handleSyncBufferedPunches()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg btn-3d-orange disabled:opacity-50 text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {syncing
                  ? language === 'bn'
                    ? 'সিঙ্ক হচ্ছে...'
                    : 'Syncing...'
                  : language === 'bn'
                  ? `সিঙ্ক করুন (${punches.length})`
                  : `Sync to Firestore (${punches.length})`}
              </button>
            )}
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 gap-1">
            {[
              {
                id: 'devices',
                label: language === 'bn' ? '১. ডিভাইস ও ADMS লাইভ সিঙ্ক' : '1. Devices & ADMS Sync',
                icon: Server,
                badge: punches.length,
              },
              {
                id: 'usb',
                label: language === 'bn' ? '২. USB (.dat / .csv) ফাইল ইম্পোর্ট' : '2. USB File Import',
                icon: FileSpreadsheet,
                badge: usbRows.length,
              },
              {
                id: 'bridge',
                label: language === 'bn' ? '৩. লোকাল LAN ব্রিজ স্ক্রিপ্ট' : '3. Local LAN Bridge',
                icon: Laptop,
              },
              {
                id: 'pins',
                label: language === 'bn' ? '৪. শিক্ষার্থী/কর্মী PIN ম্যাপিং' : '4. Biometric PIN Mapping',
                icon: Fingerprint,
              },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id as typeof subTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  subTab === item.id
                    ? 'btn-3d-orange'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <item.icon className="w-3.5 h-3.5" />
                {item.label}
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      subTab === item.id
                        ? 'bg-white/25 text-white'
                        : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            {language === 'bn' ? 'নিবন্ধিত টার্মিনাল:' : 'Registered Terminals:'}{' '}
            <strong className="text-slate-800 dark:text-slate-200">{data.biometricDevices.length}</strong>
            {' · '}
            {language === 'bn' ? 'সক্রিয় হার্টবিট:' : 'Heartbeats:'}{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {config?.heartbeats.length ?? 0}
            </strong>
          </div>
        </div>
      </div>

      {/* TAB 1: Devices, ADMS Endpoints & Live Punch Buffer */}
      {subTab === 'devices' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Left 2 Columns: Registered Devices + Buffered Punches */}
          <div className="xl:col-span-2 space-y-6">
            {/* Registered Terminals */}
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {language === 'bn' ? 'নিবন্ধিত ZKTeco / বায়োমেট্রিক ডিভাইস' : 'Registered ZKTeco Terminals'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'প্রতিটি ডিভাইসের সিরিয়াল নম্বর (SN) যুক্ত করলে পাঞ্চ স্বয়ংক্রিয়ভাবে এই ক্যাম্পাসে রাউট হবে।'
                      : 'Register each terminal Serial Number (SN) so incoming ADMS punches route to this campus.'}
                  </p>
                </div>
                {canManageDevices && (
                  <button
                    type="button"
                    onClick={() => setDeviceModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg btn-3d-orange px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'ডিভাইস যোগ করুন' : 'Add Device'}
                  </button>
                )}
              </div>

              {data.biometricDevices.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'এখনো কোনো ZKTeco ডিভাইস নিবন্ধিত হয়নি। "ডিভাইস যোগ করুন" বাটনে ক্লিক করে আপনার মেশিনের সিরিয়াল নম্বর (SN) যুক্ত করুন।'
                    : 'No biometric terminals registered yet. Click "Add Device" to pair a ZKTeco terminal Serial Number.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.biometricDevices.map((dev) => {
                    const hb = config?.heartbeats.find((h) => h.serialNumber === dev.serialNumber);
                    return (
                      <div
                        key={dev.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{dev.deviceName}</p>
                            <p className="text-[11px] font-mono text-slate-500">
                              SN: {dev.serialNumber} · {dev.model || 'ZKTeco'}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              hb
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {hb
                              ? language === 'bn'
                                ? 'অনলাইন'
                                : 'Online'
                              : dev.connectionMode}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                          <span>{dev.location || 'Campus Gate'}</span>
                          {dev.localIp && <span className="font-mono">IP: {dev.localIp}:{dev.port || 4370}</span>}
                          <span className="font-mono">Cutoff: {dev.lateCutoffTime}</span>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                          <span className="text-slate-400 font-mono">
                            {hb
                              ? `Heartbeat: ${new Date(hb.lastSeenAt).toLocaleTimeString()}`
                              : dev.lastSyncAt
                              ? `Last Sync: ${new Date(dev.lastSyncAt).toLocaleTimeString()}`
                              : language === 'bn'
                              ? 'অপেক্ষমাণ'
                              : 'Awaiting push'}
                          </span>
                          {canManageDevices && (
                            <button
                              type="button"
                              onClick={() => void deleteRecord('biometric_devices', dev.id)}
                              className="text-red-600 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              {language === 'bn' ? 'মুছুন' : 'Remove'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Buffered Cloud Punches Waiting to Sync */}
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {language === 'bn' ? 'সার্ভার বাফারে প্রাপ্ত ফিঙ্গারপ্রিন্ট পাঞ্চ' : 'Incoming Biometric Punch Queue'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn'
                      ? 'ZKTeco মেশিন থেকে প্রাপ্ত পাঞ্চগুলো এখানে জমা হয় এবং সিঙ্ক করলে ক্লাউড ফায়ারস্টোরে সেভ হয়।'
                      : 'Punches pushed by ZKTeco ADMS or LAN Bridge wait here until committed to Cloud Firestore.'}
                  </p>
                </div>
                {punches.length > 0 && canSyncPunches && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleSyncBufferedPunches()}
                    className="inline-flex items-center gap-1.5 rounded-lg btn-3d-orange px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {language === 'bn' ? 'সবগুলো সিঙ্ক করুন' : 'Commit All to Firestore'}
                  </button>
                )}
              </div>

              {punches.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'বাফারে কোনো অপেক্ষমাণ পাঞ্চ নেই। মেশিন থেকে ফিঙ্গারপ্রিন্ট দিলে অথবা ডানদিকের টেস্ট পাঞ্চ পাঠালে এখানে দেখা যাবে।'
                    : 'No pending biometric punches in queue. Live ADMS/bridge punches or test punches will appear here.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 text-left">
                      <tr>
                        <th className="px-4 py-2.5">PIN</th>
                        <th className="px-4 py-2.5">{language === 'bn' ? 'শনাক্তকৃত ব্যক্তি' : 'Matched Person'}</th>
                        <th className="px-4 py-2.5">{language === 'bn' ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                        <th className="px-4 py-2.5">{language === 'bn' ? 'মোড / ডিভাইস' : 'Mode / Terminal'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {punches.map((p) => {
                        const matched = matchPin(p.pin);
                        return (
                          <tr key={p.punchId}>
                            <td className="px-4 py-2.5 font-mono font-semibold">{p.pin}</td>
                            <td className="px-4 py-2.5">
                              {matched ? (
                                <div>
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    {language === 'bn' ? matched.item.nameBn : matched.item.nameEn}
                                  </span>
                                  <span className="ml-2 text-[10px] text-slate-500">
                                    ({matched.type === 'student' ? matched.item.className : matched.item.designation})
                                  </span>
                                </div>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400 font-medium">
                                  {language === 'bn' ? 'অমিল PIN (ট্যাব ৪-এ ম্যাপ করুন)' : 'Unmatched PIN (Map in Tab 4)'}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 font-mono">
                              {formatBDDate(p.date, language)} · {p.timeDisplay}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-500">
                              {p.verifyMode} · {p.serialNumber}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: ADMS Setup Instructions + Authenticated Pipeline Verification */}
          <div className="space-y-6">
            <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-orange-600" />
                {language === 'bn' ? 'ZKTeco ADMS ক্লাউড সেটআপ গাইড' : 'ZKTeco ADMS Cloud Push Setup'}
              </h3>
              <ol className="text-xs text-slate-600 dark:text-slate-400 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  {language === 'bn'
                    ? 'ZKTeco মেশিনের Menu → Comm → Cloud Server (ADMS) সেটিংয়ে যান।'
                    : 'Open Menu → Comm → Cloud Server (ADMS) on your ZKTeco terminal.'}
                </li>
                <li>
                  {language === 'bn'
                    ? 'Domain Name / Server Address হিসেবে নিচের URL দিন (Enable Domain Name: ON):'
                    : 'Enable Domain Name and set the Server Address / Path below:'}
                </li>
              </ol>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-[11px] font-mono">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans font-semibold">ADMS Base Path:</span>
                  <button
                    type="button"
                    onClick={() => copyText(admsServerPath, 'ADMS Path')}
                    className="inline-flex items-center gap-1 text-orange-600 hover:underline cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                </div>
                <p className="break-all text-slate-800 dark:text-slate-200">{admsServerPath}</p>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans font-semibold">REST JSON Webhook:</span>
                  <button
                    type="button"
                    onClick={() => copyText(webhookEndpoint, 'Webhook URL')}
                    className="inline-flex items-center gap-1 text-orange-600 hover:underline cursor-pointer"
                  >
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                </div>
                <p className="break-all text-slate-800 dark:text-slate-200">{webhookEndpoint}</p>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-sans font-semibold">
                    {config?.secretConfigured ? 'ZKTECO_WEBHOOK_SECRET:' : 'Preview Pairing Key:'}
                  </span>
                  {config?.previewPairingKey && (
                    <button
                      type="button"
                      onClick={() => copyText(config.previewPairingKey || '', 'Pairing Key')}
                      className="inline-flex items-center gap-1 text-orange-600 hover:underline cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  )}
                </div>
                <p className="text-slate-800 dark:text-slate-200 break-all">
                  {config?.secretConfigured
                    ? `Configured (${config.secretHint})`
                    : config?.previewPairingKey || 'Loading...'}
                </p>
              </div>

              {!config?.secretConfigured && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg p-2.5">
                  {language === 'bn'
                    ? 'স্থায়ী প্রোডাকশন ব্যবহারের জন্য সার্ভার এনভায়রনমেন্টে ZKTECO_WEBHOOK_SECRET সেট করুন।'
                    : 'For permanent production hardware pairing, set ZKTECO_WEBHOOK_SECRET in your server environment secrets.'}
                </p>
              )}
            </div>

            {/* Admin Test Punch Tool */}
            {canSyncPunches && selectableTargets.length > 0 && (
              <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'পাইপলাইন টেস্ট পাঞ্চ (অ্যাডমিন)' : 'Verify Sync Pipeline (Test Punch)'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'হার্ডওয়্যার সংযোগের আগে নির্বাচিত শিক্ষার্থী/শিক্ষকের নামে একটি বাস্তব পাঞ্চ পাঠিয়ে সিঙ্ক পরীক্ষা করুন।'
                    : 'Send an authenticated test biometric punch for a real student/staff record to verify end-to-end sync.'}
                </p>
                <select
                  value={testTargetKey}
                  onChange={(e) => setTestTargetKey(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {selectableTargets.map((item) => (
                    <option key={item.pinValue} value={item.pinValue}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <select
                    value={testPunchState}
                    onChange={(e) => setTestPunchState(e.target.value as 'check_in' | 'check_out')}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="check_in">{language === 'bn' ? 'প্রবেশ (Check-In)' : 'Check-In'}</option>
                    <option value="check_out">{language === 'bn' ? 'প্রস্থান (Check-Out)' : 'Check-Out'}</option>
                  </select>
                  <button
                    type="button"
                    disabled={sendingTest || !testTargetKey}
                    onClick={() => void handleSendTestPunch()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg btn-3d-orange disabled:opacity-50 px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingTest
                      ? '...'
                      : language === 'bn'
                      ? 'টেস্ট পাঞ্চ পাঠান'
                      : 'Send Test Punch'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: USB / BioTime .dat & .csv File Import */}
      {subTab === 'usb' && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'ZKTeco USB ফাইল (.dat / .txt / .csv) থেকে হাজিরা ইম্পোর্ট'
                  : 'Import Attendance from ZKTeco USB (.dat / .txt / .csv)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {language === 'bn'
                  ? 'মেশিনে ইন্টারনেট না থাকলে পেনড্রাইভে 1_attlog.dat অথবা BioTime/ZKTime CSV এক্সপোর্ট করে এখানে আপলোড করুন।'
                  : 'Upload 1_attlog.dat directly from a ZKTeco USB flash drive or export CSV from ZKTime / BioTime.'}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-xl btn-3d-orange px-4 py-2.5 text-xs font-semibold cursor-pointer">
              <Upload className="w-4 h-4" />
              {language === 'bn' ? 'ফাইল নির্বাচন করুন (.dat / .csv)' : 'Choose Log File (.dat / .csv)'}
              <input
                type="file"
                accept=".dat,.txt,.csv"
                onChange={(e) => void handleUsbFileUpload(e)}
                className="hidden"
              />
            </label>
          </div>

          {usbRows.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold">{usbFileName}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span>
                    {language === 'bn' ? 'মোট সারি:' : 'Total rows:'} <strong>{usbRows.length}</strong>
                  </span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    {language === 'bn' ? 'ম্যাচ হয়েছে:' : 'Matched:'} {matchedUsbCount}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUsbRows([]);
                      setUsbFileName('');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    {language === 'bn' ? 'বাতিল' : 'Clear'}
                  </button>
                  <button
                    type="button"
                    disabled={committingUsb || matchedUsbCount === 0 || !canSyncPunches}
                    onClick={() => void handleCommitUsbRows()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg btn-3d-orange disabled:opacity-50 text-xs font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {committingUsb
                      ? '...'
                      : language === 'bn'
                      ? `${matchedUsbCount}টি হাজিরা সেভ করুন`
                      : `Save ${matchedUsbCount} Matched Logs`}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-96 border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 text-left sticky top-0">
                    <tr>
                      <th className="px-3 py-2">PIN</th>
                      <th className="px-3 py-2">{language === 'bn' ? 'ব্যক্তি' : 'Student / Staff'}</th>
                      <th className="px-3 py-2">{language === 'bn' ? 'তারিখ' : 'Date'}</th>
                      <th className="px-3 py-2">{language === 'bn' ? 'সময়' : 'Time'}</th>
                      <th className="px-3 py-2">{language === 'bn' ? 'মোড' : 'Verify'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {usbRows.slice(0, 200).map((row) => (
                      <tr key={row.rowId}>
                        <td className="px-3 py-2 font-mono">{row.pin}</td>
                        <td className="px-3 py-2">
                          {row.matchedTarget ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              {row.matchedTarget.item.nameBn} (
                              {row.matchedTarget.type === 'student'
                                ? row.matchedTarget.item.className
                                : row.matchedTarget.item.designation}
                              )
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              {language === 'bn' ? 'মেলেনি' : 'Unmatched'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono">{row.date}</td>
                        <td className="px-3 py-2 font-mono">{row.timeDisplay}</td>
                        <td className="px-3 py-2 font-mono">{row.verifyMode}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Local LAN Bridge Script Generator */}
      {subTab === 'bridge' && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'লোকাল নেটওয়ার্ক (LAN) ZKTeco ব্রিজ এজেন্ট'
                  : 'Local LAN ZKTeco Bridge Script (TCP Port 4370)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {language === 'bn'
                  ? 'পুরনো ZKTeco মেশিনে ক্লাউড ADMS না থাকলে স্কুলের যেকোনো পিসিতে এই স্ক্রিপ্টটি চালালে ১৫ সেকেন্ড পরপর হাজিরা সিঙ্ক হবে।'
                  : 'For non-ADMS ZKTeco devices on your school LAN (e.g. 192.168.1.201:4370), run this Node.js agent on any reception PC.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(bridgeScriptContent, 'Bridge Script')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg glass-control text-xs font-semibold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {language === 'bn' ? 'স্ক্রিপ্ট কপি' : 'Copy Script'}
              </button>
              <button
                type="button"
                onClick={downloadBridgeScript}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg btn-3d-orange text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {language === 'bn' ? 'zkteco-bridge.mjs ডাউনলোড' : 'Download zkteco-bridge.mjs'}
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs font-mono overflow-x-auto max-h-96">
            <pre className="whitespace-pre-wrap">{bridgeScriptContent}</pre>
          </div>
        </div>
      )}

      {/* TAB 4: Student & Staff Biometric PIN Mapping */}
      {subTab === 'pins' && (
        <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'bn'
                  ? 'শিক্ষার্থী ও কর্মীর ফিঙ্গারপ্রিন্ট / ZKTeco PIN ম্যাপিং'
                  : 'Student & Staff ZKTeco Enroll PIN Mapping'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'ZKTeco মেশিনে নিবন্ধিত User ID (PIN) এখানে লিখুন, অথবা মেশিনে সরাসরি Student/Employee Code ব্যবহার করুন।'
                  : 'Assign the numeric User PIN enrolled on your ZKTeco terminal, or enroll users directly with their Student/Employee Code.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={pinSearch}
                  onChange={(e) => setPinSearch(e.target.value)}
                  placeholder={language === 'bn' ? 'নাম বা কোড খুঁজুন...' : 'Search name or code...'}
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <select
                value={pinFilterType}
                onChange={(e) => setPinFilterType(e.target.value as typeof pinFilterType)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="all">{language === 'bn' ? 'সকল (শিক্ষার্থী ও কর্মী)' : 'All (Students & Staff)'}</option>
                <option value="students">{language === 'bn' ? 'শুধু শিক্ষার্থী' : 'Students Only'}</option>
                <option value="staff">{language === 'bn' ? 'শুধু শিক্ষক/কর্মী' : 'Staff Only'}</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-2.5">{language === 'bn' ? 'কোড' : 'Code'}</th>
                  <th className="px-4 py-2.5">{language === 'bn' ? 'নাম ও পরিচিতি' : 'Name & Details'}</th>
                  <th className="px-4 py-2.5">{language === 'bn' ? 'ZKTeco মেশিন PIN' : 'ZKTeco Machine PIN'}</th>
                  <th className="px-4 py-2.5 text-right">{language === 'bn' ? 'সংরক্ষণ' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPinDirectory.map((row) => {
                  const draftVal = pinDrafts[row.id] ?? row.biometricPin;
                  const dirty = draftVal !== row.biometricPin;
                  return (
                    <tr key={row.id}>
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">{row.code}</td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {language === 'bn' ? row.nameBn : row.nameEn}
                        </p>
                        <p className="text-[11px] text-slate-500">{row.meta}</p>
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          value={draftVal}
                          onChange={(e) =>
                            setPinDrafts((prev) => ({ ...prev, [row.id]: e.target.value }))
                          }
                          placeholder={row.code}
                          className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs font-mono"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={!dirty || savingPinId === row.id || !canSyncPunches}
                          onClick={() => void handleSavePin(row.type, row.id, draftVal)}
                          className="inline-flex items-center gap-1 rounded-lg btn-3d-orange disabled:opacity-40 px-3 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <Save className="w-3 h-3" />
                          {savingPinId === row.id ? '...' : language === 'bn' ? 'সেভ' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register Biometric Terminal Modal */}
      {deviceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {language === 'bn' ? 'নতুন ZKTeco ডিভাইস নিবন্ধন' : 'Register ZKTeco Biometric Terminal'}
              </h3>
              <button type="button" onClick={() => setDeviceModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleRegisterDevice} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'ডিভাইসের নাম' : 'Device Name'}
                </label>
                <input
                  required
                  value={deviceForm.deviceName}
                  onChange={(e) => setDeviceForm({ ...deviceForm, deviceName: e.target.value })}
                  placeholder="Main Gate ZKTeco K40"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'সিরিয়াল নম্বর (SN)' : 'Serial Number (SN)'}
                </label>
                <input
                  required
                  value={deviceForm.serialNumber}
                  onChange={(e) => setDeviceForm({ ...deviceForm, serialNumber: e.target.value })}
                  placeholder="CKP7211000123"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'সংযোগ পদ্ধতি' : 'Connection Mode'}
                </label>
                <select
                  value={deviceForm.connectionMode}
                  onChange={(e) =>
                    setDeviceForm({
                      ...deviceForm,
                      connectionMode: e.target.value as BiometricDevice['connectionMode'],
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="ADMS_PUSH">ADMS Cloud Push</option>
                  <option value="LAN_BRIDGE">Local LAN Bridge</option>
                  <option value="USB_CSV">USB / CSV Import</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'মডেল' : 'Model'}
                </label>
                <input
                  value={deviceForm.model}
                  onChange={(e) => setDeviceForm({ ...deviceForm, model: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'অবস্থান (Location)' : 'Location'}
                </label>
                <input
                  value={deviceForm.location}
                  onChange={(e) => setDeviceForm({ ...deviceForm, location: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'লোকাল IP (ঐচ্ছিক)' : 'Local LAN IP (Optional)'}
                </label>
                <input
                  value={deviceForm.localIp}
                  onChange={(e) => setDeviceForm({ ...deviceForm, localIp: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {language === 'bn' ? 'বিলম্ব সীমা (Late Cutoff)' : 'Late Cutoff Time'}
                </label>
                <input
                  type="time"
                  value={deviceForm.lateCutoffTime}
                  onChange={(e) => setDeviceForm({ ...deviceForm, lateCutoffTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDeviceModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingDevice}
                  className="rounded-lg btn-3d-orange disabled:opacity-50 px-5 py-2 font-semibold cursor-pointer"
                >
                  {savingDevice ? '...' : language === 'bn' ? 'সংরক্ষণ করুন' : 'Save Terminal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
