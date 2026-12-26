import React from 'react';
import { X } from 'lucide-react';

interface ProfileModalProps {
  editProfileName: string;
  setEditProfileName: (name: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export default function ProfileModal({
  editProfileName,
  setEditProfileName,
  onSubmit,
  onClose,
}: ProfileModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-2xl border border-navyLine bg-navyCard p-5 space-y-4">
        <div className="flex justify-between items-center border-b border-navyLine pb-3">
          <h3 className="font-bold text-white">Profile Name</h3>
          <button type="button" onClick={onClose}><X className="h-5 w-5 text-slate-400" /></button>
        </div>
        <div>
          <label className="text-xs text-slate-400">Display Name</label>
          <input required value={editProfileName} onChange={e => setEditProfileName(e.target.value)} placeholder="e.g. Ammar" className="w-full mt-1 rounded-lg border border-navyLine bg-navyBg px-3 py-2 text-sm text-white focus:border-mint focus:outline-none" />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-navyLine">
          <button type="button" onClick={onClose} className="rounded-lg border border-navyLine px-4 py-2 text-sm">Cancel</button>
          <button type="submit" className="rounded-lg bg-mint px-5 py-2 text-sm font-semibold text-navySidebar">Save</button>
        </div>
      </form>
    </div>
  );
}
