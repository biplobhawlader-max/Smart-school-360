import React, { useState } from 'react';
import { Bell, BellRing, MessageSquare, Plus, Send, Trash2, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { formatBDDate, getTodayISO } from '../lib/utils';
import { Notice } from '../types';

export const NoticesModule: React.FC = () => {
  const {
    data,
    language,
    createRecord,
    updateRecord,
    deleteRecord,
    pushToast,
    effectiveRole,
    firebaseUser,
    pushPermission,
    requestPushPermission,
  } = useSchool();

  const [tab, setTab] = useState<'notices' | 'messages'>('notices');
  const [modalOpen, setModalOpen] = useState(false);
  const [noticeForm, setNoticeForm] = useState({
    title: '',
    content: '',
    category: 'General' as Notice['category'],
    audience: 'All Students & Parents',
  });

  const [msgForm, setMsgForm] = useState({
    recipientName: 'ফারজানা আক্তার চৌধুরী',
    studentName: data.students[0]?.nameBn || 'আরিফুর রহমান তানভীর',
    body: '',
  });

  const canPublish = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'accountant', 'librarian'].includes(effectiveRole);

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('notices', {
        title: noticeForm.title.trim().slice(0, 200),
        content: noticeForm.content.trim().slice(0, 2000),
        category: noticeForm.category,
        audience: noticeForm.audience.slice(0, 60),
        authorName: (firebaseUser?.displayName || 'School Administration').slice(0, 120),
        date: getTodayISO(),
        isRead: false,
      });
      setNoticeForm({ title: '', content: '', category: 'General', audience: 'All Students & Parents' });
      setModalOpen(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgForm.body.trim()) return;
    try {
      await createRecord('messages', {
        senderName: (firebaseUser?.displayName || 'School User').slice(0, 120),
        senderRole: effectiveRole,
        recipientName: msgForm.recipientName.trim().slice(0, 120),
        studentName: msgForm.studentName.trim().slice(0, 120),
        body: msgForm.body.trim().slice(0, 1500),
        sentDate: getTodayISO(),
      });
      setMsgForm({ ...msgForm, body: '' });
      pushToast({ title: language === 'bn' ? 'বার্তা পাঠানো হয়েছে' : 'Message sent', type: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'রিয়েল-টাইম নোটিশ বোর্ড ও যোগাযোগ' : 'Real-Time Notices & Teacher-Parent Messaging'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'তাৎক্ষণিক ক্লাউড নোটিফিকেশন, জরুরি ঘোষণা এবং শিক্ষক-অভিভাবক সরাসরি বার্তালাপ'
              : 'Live Firestore-synced notices, push alerts, and direct teacher-parent communication'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pushPermission !== 'granted' && pushPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void requestPushPermission()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 dark:border-blue-800 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5" />
              {language === 'bn' ? 'পুশ নোটিফিকেশন চালু করুন' : 'Enable Push Alerts'}
            </button>
          )}
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setTab('notices')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                tab === 'notices' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              {language === 'bn' ? 'নোটিশ বোর্ড' : 'Notice Board'}
            </button>
            <button
              type="button"
              onClick={() => setTab('messages')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md ${
                tab === 'messages' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              {language === 'bn' ? 'শিক্ষক-অভিভাবক বার্তা' : 'Direct Messages'}
            </button>
          </div>
        </div>
      </div>

      {tab === 'notices' && (
        <div className="space-y-4">
          {canPublish && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {language === 'bn' ? 'নতুন নোটিশ প্রকাশ করুন' : 'Publish Notice'}
              </button>
            </div>
          )}

          <div className="space-y-3">
            {data.notices.map((notice) => (
              <div
                key={notice.id}
                className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className={`font-semibold ${
                        notice.category === 'Emergency'
                          ? 'text-red-600 dark:text-red-400'
                          : notice.category === 'Attendance'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      {notice.category}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{notice.audience}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono">{formatBDDate(notice.date, language)}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{notice.authorName}</span>
                  </p>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{notice.title}</h3>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{notice.content}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!notice.isRead && (
                    <button
                      type="button"
                      onClick={() => void updateRecord('notices', notice.id, { isRead: true })}
                      className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                    >
                      {language === 'bn' ? 'পঠিত করুন' : 'Mark Read'}
                    </button>
                  )}
                  {['super_admin', 'principal', 'vice_principal', 'admin'].includes(effectiveRole) && (
                    <button
                      type="button"
                      onClick={() => void deleteRecord('notices', notice.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'messages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">
              {language === 'bn' ? 'নতুন বার্তা পাঠান' : 'Send Direct Message'}
            </h3>
            <form onSubmit={handleSendMessage} className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-500">{language === 'bn' ? 'প্রাপক (শিক্ষক / অভিভাবক)' : 'Recipient'}</label>
                <input
                  required
                  value={msgForm.recipientName}
                  onChange={(e) => setMsgForm({ ...msgForm, recipientName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">{language === 'bn' ? 'সংশ্লিষ্ট শিক্ষার্থী' : 'Related Student'}</label>
                <select
                  value={msgForm.studentName}
                  onChange={(e) => setMsgForm({ ...msgForm, studentName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  {data.students.map((s) => (
                    <option key={s.id} value={s.nameBn}>{s.nameBn} ({s.className})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">{language === 'bn' ? 'বার্তা' : 'Message'}</label>
                <textarea
                  required
                  rows={4}
                  value={msgForm.body}
                  onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })}
                  placeholder={language === 'bn' ? 'আপনার বার্তা এখানে লিখুন...' : 'Write your message...'}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2.5 text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                {language === 'bn' ? 'বার্তা প্রেরণ করুন' : 'Send Message'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">
              {language === 'bn' ? 'কথোপকথনের ইতিহাস' : 'Message History'}
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.messages.map((m) => (
                <div key={m.id} className="py-3.5 first:pt-0">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {m.senderName} → {m.recipientName}
                    </span>
                    <span className="font-mono">{formatBDDate(m.sentDate, language)}</span>
                  </div>
                  {m.studentName && (
                    <p className="text-[11px] text-blue-700 dark:text-blue-400 mt-0.5">
                      {language === 'bn' ? 'শিক্ষার্থী:' : 'Student:'} {m.studentName}
                    </p>
                  )}
                  <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{m.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold">{language === 'bn' ? 'নতুন নোটিশ প্রকাশ' : 'Publish Real-Time Notice'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handlePublishNotice} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <select value={noticeForm.category} onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value as Notice['category'] })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="General">General</option>
                  <option value="Exam">Exam</option>
                  <option value="Attendance">Attendance</option>
                  <option value="Fee">Fee</option>
                  <option value="Emergency">Emergency</option>
                  <option value="Event">Event</option>
                </select>
                <input value={noticeForm.audience} onChange={(e) => setNoticeForm({ ...noticeForm, audience: e.target.value })} placeholder="Audience" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <input required placeholder={language === 'bn' ? 'নোটিশের শিরোনাম' : 'Notice Title'} value={noticeForm.title} onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <textarea required rows={4} placeholder={language === 'bn' ? 'বিস্তারিত ঘোষণা লিখুন...' : 'Full announcement details...'} value={noticeForm.content} onChange={(e) => setNoticeForm({ ...noticeForm, content: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-700 text-white px-5 py-2 text-xs font-semibold">Publish Now</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
