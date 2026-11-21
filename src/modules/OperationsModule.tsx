import React, { useState } from 'react';
import { AlertTriangle, BookMarked, Bus, Package, Plus, RotateCcw, Satellite, X } from 'lucide-react';
import { useSchool } from '../context/SchoolContext';
import { formatBDDate, formatBDT, getTodayISO } from '../lib/utils';
import { BookTransaction, InventoryItem, LibraryBook } from '../types';

export const OperationsModule: React.FC = () => {
  const { data, language, createRecord, updateRecord, pushToast, effectiveRole } = useSchool();
  const [tab, setTab] = useState<'library' | 'transport' | 'inventory'>('library');
  const [bookModal, setBookModal] = useState(false);
  const [issueModal, setIssueModal] = useState(false);
  const [routeModal, setRouteModal] = useState(false);
  const [invModal, setInvModal] = useState(false);

  const [bookForm, setBookForm] = useState({
    isbn: '978-984-05-1102',
    title: '',
    author: '',
    category: 'Science',
    totalCopies: 10,
    shelfLocation: 'Rack A-1',
  });

  const [issueForm, setIssueForm] = useState({
    bookId: data.libraryBooks[0]?.id || '',
    borrowerName: data.students[0]?.nameBn || '',
    borrowerType: 'Student' as BookTransaction['borrowerType'],
    dueDate: getTodayISO(),
  });

  const [routeForm, setRouteForm] = useState({
    busNumber: 'ঢাকা মেট্রো-স-১১-9012',
    routeName: '',
    driverName: '',
    driverPhone: '',
    assistantName: '',
    pickupPoints: '',
    monthlyFee: 2200,
    capacity: 40,
  });

  const [invForm, setInvForm] = useState({
    assetCode: `AST-${Date.now().toString().slice(-4)}`,
    name: '',
    category: 'Laboratory' as InventoryItem['category'],
    quantity: 10,
    minStock: 5,
    unitCost: 5000,
    supplier: '',
    condition: 'Good' as InventoryItem['condition'],
  });

  const canManageLib = ['super_admin', 'principal', 'vice_principal', 'admin', 'librarian'].includes(effectiveRole);
  const canManageTrans = ['super_admin', 'principal', 'vice_principal', 'admin', 'transport_manager'].includes(effectiveRole);
  const canManageInv = ['super_admin', 'principal', 'vice_principal', 'admin', 'teacher', 'librarian', 'accountant'].includes(effectiveRole);

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Math.max(1, Math.round(Number(bookForm.totalCopies) || 1));
    try {
      await createRecord('library_books', {
        ...bookForm,
        totalCopies: total,
        availableCopies: total,
      });
      pushToast({ title: language === 'bn' ? 'নতুন বই লাইব্রেরিতে যুক্ত হয়েছে' : 'Book added to library', type: 'success' });
      setBookModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleIssueBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const book = data.libraryBooks.find((b) => b.id === issueForm.bookId) || data.libraryBooks[0];
    if (!book || book.availableCopies <= 0) {
      pushToast({ title: language === 'bn' ? 'বইটির কপি বর্তমানে খালি নেই' : 'No copies available', type: 'warning' });
      return;
    }
    try {
      await createRecord('book_transactions', {
        bookId: book.id,
        bookTitle: book.title,
        borrowerName: issueForm.borrowerName,
        borrowerType: issueForm.borrowerType,
        issueDate: getTodayISO(),
        dueDate: issueForm.dueDate,
        returnDate: '',
        fineAmount: 0,
        status: 'Issued',
      });
      await updateRecord('library_books', book.id, { availableCopies: Math.max(0, book.availableCopies - 1) });
      pushToast({ title: language === 'bn' ? 'বই ইস্যু সম্পন্ন হয়েছে' : 'Book issued', type: 'success' });
      setIssueModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleReturnBook = async (tx: BookTransaction) => {
    const today = getTodayISO();
    const daysLate = Math.max(0, Math.floor((new Date(today).getTime() - new Date(tx.dueDate).getTime()) / 86400000));
    const fine = daysLate * 5; // 5 BDT per overdue day
    try {
      await updateRecord('book_transactions', tx.id, {
        status: 'Returned',
        returnDate: today,
        fineAmount: fine,
      });
      const book: LibraryBook | undefined = data.libraryBooks.find((b) => b.id === tx.bookId);
      if (book) {
        await updateRecord('library_books', book.id, {
          availableCopies: Math.min(book.totalCopies, book.availableCopies + 1),
        });
      }
      pushToast({
        title: language === 'bn' ? `বই ফেরত গৃহীত (জরিমানা: ${formatBDT(fine, 'bn')})` : `Book returned (Fine: ${formatBDT(fine, 'en')})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleAddRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('transport', {
        ...routeForm,
        monthlyFee: Math.max(0, Number(routeForm.monthlyFee) || 0),
        capacity: Math.max(1, Math.round(Number(routeForm.capacity) || 40)),
        allocatedStudents: 0,
        gpsStatus: 'Hardware Not Connected',
      });
      pushToast({ title: language === 'bn' ? 'নতুন বাস রুট যুক্ত হয়েছে' : 'Transport route added', type: 'success' });
      setRouteModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecord('inventory', {
        ...invForm,
        quantity: Math.max(0, Math.round(Number(invForm.quantity) || 0)),
        minStock: Math.max(0, Math.round(Number(invForm.minStock) || 0)),
        unitCost: Math.max(0, Number(invForm.unitCost) || 0),
      });
      pushToast({ title: language === 'bn' ? 'সম্পদ ইনভেন্টরিতে যুক্ত হয়েছে' : 'Inventory asset recorded', type: 'success' });
      setInvModal(false);
    } catch (err) {
      pushToast({ title: 'Error', message: err instanceof Error ? err.message : String(err), type: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
            {language === 'bn' ? 'লাইব্রেরি, পরিবহন ও ইনভেন্টরি ব্যবস্থাপনা' : 'Library, Transport & Asset Operations'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'বই ইস্যু ও জরিমানা, স্কুল বাস রুট এবং ল্যাব ও আইটি সম্পদের স্টক নিয়ন্ত্রণ'
              : 'Book borrowing & overdue fines, bus routes, and lab/IT asset inventory'}
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          {[
            { id: 'library', label: language === 'bn' ? 'লাইব্রেরি' : 'Library', icon: BookMarked },
            { id: 'transport', label: language === 'bn' ? 'পরিবহন' : 'Transport', icon: Bus },
            { id: 'inventory', label: language === 'bn' ? 'ইনভেন্টরি' : 'Inventory', icon: Package },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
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
      </div>

      {tab === 'library' && (
        <div className="space-y-6">
          {canManageLib && (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setBookModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold">
                <Plus className="w-3.5 h-3.5" /> {language === 'bn' ? 'নতুন বই যোগ' : 'Add Book'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIssueForm((prev) => ({
                    ...prev,
                    bookId: data.libraryBooks[0]?.id || '',
                    borrowerName: data.students[0]?.nameBn || '',
                  }));
                  setIssueModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                {language === 'bn' ? 'বই ইস্যু করুন' : 'Issue Book'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
                {language === 'bn' ? 'বইয়ের তালিকা (Catalog)' : 'Book Catalog'}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-left text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Title & Author</th>
                      <th className="px-4 py-2.5">ISBN / Shelf</th>
                      <th className="px-4 py-2.5 text-right">Available</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.libraryBooks.map((b) => (
                      <tr key={b.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white text-sm">{b.title}</p>
                          <p className="text-slate-500">{b.author} · {b.category}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500">
                          {b.isbn}
                          <div>{b.shelfLocation}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
                          {b.availableCopies} / {b.totalCopies}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
                {language === 'bn' ? 'বই ইস্যু ও ফেরত লগ (৳৫/দিন বিলম্ব জরিমানা)' : 'Borrowing Log (৳5/day Overdue Fine)'}
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.bookTransactions.map((tx) => (
                  <div key={tx.id} className="py-3 first:pt-0 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{tx.bookTitle}</p>
                      <p className="text-xs text-slate-500">
                        {tx.borrowerName} ({tx.borrowerType}) · Due {formatBDDate(tx.dueDate, language)}
                      </p>
                      <p className="text-xs font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                        Status: {tx.status} · Fine: {formatBDT(tx.fineAmount, language)}
                      </p>
                    </div>
                    {canManageLib && tx.status !== 'Returned' && (
                      <button
                        type="button"
                        onClick={() => void handleReturnBook(tx)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Return
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'transport' && (
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl border border-blue-200 dark:border-blue-900/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <Satellite className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
              <p>
                {language === 'bn'
                  ? 'GPS ট্র্যাকিং API প্রস্তুত। বাসে প্রকৃত GPS ট্র্যাকার ডিভাইস সংযুক্ত না করা পর্যন্ত কোনো কাল্পনিক লাইভ অবস্থান প্রদর্শন করা হয় না।'
                  : 'GPS Telemetry API Ready. Live vehicle coordinates remain disabled until physical GPS trackers are connected.'}
              </p>
            </div>
            {canManageTrans && (
              <button type="button" onClick={() => setRouteModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap">
                <Plus className="w-3.5 h-3.5" /> {language === 'bn' ? 'নতুন রুট যোগ' : 'Add Route'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.transport.map((rt) => (
              <div key={rt.id} className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400">{rt.busNumber}</span>
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">{rt.gpsStatus}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{rt.routeName}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">{rt.pickupPoints}</p>
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                  <p>Driver: <strong className="text-slate-900 dark:text-white">{rt.driverName}</strong> ({rt.driverPhone})</p>
                  <p className="text-right font-mono tabular-nums">
                    Seats: {rt.allocatedStudents}/{rt.capacity} · {formatBDT(rt.monthlyFee, language)}/mo
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4">
          {canManageInv && (
            <div className="flex justify-end">
              <button type="button" onClick={() => setInvModal(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white px-4 py-2 text-xs font-semibold">
                <Plus className="w-3.5 h-3.5" /> {language === 'bn' ? 'নতুন সম্পদ যোগ' : 'Add Asset'}
              </button>
            </div>
          )}

          <div className="glass-panel rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Asset & Code</th>
                    <th className="px-4 py-3">Category / Supplier</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Unit Cost</th>
                    <th className="px-4 py-3 text-right">Condition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.inventory.map((item) => {
                    const lowStock = item.quantity < item.minStock;
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{item.name}</p>
                          <p className="text-xs font-mono text-slate-500">{item.assetCode}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {item.category} · {item.supplier || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                          <span className={lowStock ? 'text-red-600 dark:text-red-400 inline-flex items-center gap-1' : ''}>
                            {lowStock && <AlertTriangle className="w-3.5 h-3.5" />}
                            {item.quantity} (min {item.minStock})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatBDT(item.unitCost, language)}</td>
                        <td className="px-4 py-3 text-right text-xs font-semibold text-slate-700 dark:text-slate-300">{item.condition}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {bookModal && (
        <Modal title={language === 'bn' ? 'নতুন বই যোগ করুন' : 'Add Library Book'} onClose={() => setBookModal(false)}>
          <form onSubmit={handleAddBook} className="space-y-3 text-sm">
            <input required placeholder="ISBN" value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input required placeholder="Book Title" value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required placeholder="Author" value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <input required type="number" min={1} value={bookForm.totalCopies} onChange={(e) => setBookForm({ ...bookForm, totalCopies: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              <input placeholder="Shelf" value={bookForm.shelfLocation} onChange={(e) => setBookForm({ ...bookForm, shelfLocation: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2"><button type="submit" className="rounded-lg bg-blue-700 text-white px-5 py-2 text-xs font-semibold">Save</button></div>
          </form>
        </Modal>
      )}

      {issueModal && (
        <Modal title={language === 'bn' ? 'বই ইস্যু ফর্ম' : 'Issue Library Book'} onClose={() => setIssueModal(false)}>
          <form onSubmit={handleIssueBook} className="space-y-3 text-sm">
            <select value={issueForm.bookId} onChange={(e) => setIssueForm({ ...issueForm, bookId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              {data.libraryBooks.map((b) => <option key={b.id} value={b.id}>{b.title} ({b.availableCopies} avail)</option>)}
            </select>
            <input required placeholder="Borrower Name" value={issueForm.borrowerName} onChange={(e) => setIssueForm({ ...issueForm, borrowerName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <select value={issueForm.borrowerType} onChange={(e) => setIssueForm({ ...issueForm, borrowerType: e.target.value as BookTransaction['borrowerType'] })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="Student">Student</option>
                <option value="Teacher">Teacher</option>
              </select>
              <input type="date" value={issueForm.dueDate} onChange={(e) => setIssueForm({ ...issueForm, dueDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2"><button type="submit" className="rounded-lg bg-blue-700 text-white px-5 py-2 text-xs font-semibold">Issue</button></div>
          </form>
        </Modal>
      )}

      {routeModal && (
        <Modal title={language === 'bn' ? 'নতুন বাস রুট যোগ' : 'Add School Bus Route'} onClose={() => setRouteModal(false)}>
          <form onSubmit={handleAddRoute} className="space-y-3 text-sm">
            <input required placeholder="Bus Number" value={routeForm.busNumber} onChange={(e) => setRouteForm({ ...routeForm, busNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <input required placeholder="Route Name" value={routeForm.routeName} onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Driver Name" value={routeForm.driverName} onChange={(e) => setRouteForm({ ...routeForm, driverName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input required placeholder="Driver Phone" value={routeForm.driverPhone} onChange={(e) => setRouteForm({ ...routeForm, driverPhone: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            </div>
            <input placeholder="Pickup Points" value={routeForm.pickupPoints} onChange={(e) => setRouteForm({ ...routeForm, pickupPoints: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2"><button type="submit" className="rounded-lg bg-blue-700 text-white px-5 py-2 text-xs font-semibold">Save</button></div>
          </form>
        </Modal>
      )}

      {invModal && (
        <Modal title={language === 'bn' ? 'নতুন সম্পদ নিবন্ধন' : 'Add Inventory Asset'} onClose={() => setInvModal(false)}>
          <form onSubmit={handleAddAsset} className="space-y-3 text-sm">
            <input required placeholder="Asset Name" value={invForm.name} onChange={(e) => setInvForm({ ...invForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <select value={invForm.category} onChange={(e) => setInvForm({ ...invForm, category: e.target.value as InventoryItem['category'] })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="Laboratory">Laboratory</option>
                <option value="Furniture">Furniture</option>
                <option value="IT & Computer">IT & Computer</option>
                <option value="Sports">Sports</option>
                <option value="Office">Office</option>
              </select>
              <input placeholder="Supplier" value={invForm.supplier} onChange={(e) => setInvForm({ ...invForm, supplier: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input required type="number" min={0} value={invForm.quantity} onChange={(e) => setInvForm({ ...invForm, quantity: Number(e.target.value) })} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
              <input required type="number" min={0} value={invForm.minStock} onChange={(e) => setInvForm({ ...invForm, minStock: Number(e.target.value) })} placeholder="Min" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
              <input required type="number" min={0} value={invForm.unitCost} onChange={(e) => setInvForm({ ...invForm, unitCost: Number(e.target.value) })} placeholder="Cost" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
            </div>
            <div className="flex justify-end gap-2 pt-2"><button type="submit" className="rounded-lg bg-blue-700 text-white px-5 py-2 text-xs font-semibold">Save</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
};

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
    <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
        <button type="button" onClick={onClose}><X className="w-5 h-5 text-slate-400" /></button>
      </div>
      {children}
    </div>
  </div>
);
