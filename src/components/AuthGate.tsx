import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AccountProfile,
  AuthStatus,
  ChildInfo,
  DirectoryEntry,
  FamilyRelation,
  MaritalStatus,
  RelationshipType,
} from '../types.ts';
import { FAMILY_RELATIONS } from '../types.ts';
import {
  bootstrapHost,
  computeAgeFromDob,
  fetchDirectory,
  formatAccountRelation,
  loginAccount,
  registerDeviceAccount,
} from '../lib/api.ts';

interface AuthGateProps {
  authStatus: AuthStatus;
  pendingAccount: AccountProfile | null;
  onAuthenticated: (token: string, account: AccountProfile) => void;
  onSignOut: () => void;
  onRefreshStatus: () => void;
}

function guessDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'My Device';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone/.test(ua)) return 'iPhone';
  if (/ipad/.test(ua)) return 'iPad';
  if (/android.*mobile/.test(ua)) return 'Android Phone';
  if (/android/.test(ua)) return 'Android Tablet';
  if (/macintosh|mac os x/.test(ua)) return 'Mac';
  if (/windows/.test(ua)) return 'Windows PC';
  if (/linux/.test(ua)) return 'Linux PC';
  return 'My Device';
}

export const AuthGate: React.FC<AuthGateProps> = ({
  authStatus,
  pendingAccount,
  onAuthenticated,
  onSignOut,
  onRefreshStatus,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(
    authStatus.hasAccounts ? 'login' : 'register'
  );
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shared fields
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [deviceLabel, setDeviceLabel] = useState(() => guessDeviceLabel());

  // Identity fields
  const [relationshipType, setRelationshipType] = useState<RelationshipType>('family');
  const [familyRelation, setFamilyRelation] = useState<FamilyRelation>(
    authStatus.requiresClaim ? 'Host' : 'Daughter'
  );
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus>('single');
  const [hasChildren, setHasChildren] = useState(false);
  const [children, setChildren] = useState<ChildInfo[]>([]);
  const [guestNote, setGuestNote] = useState('');
  const [parentId, setParentId] = useState('');
  const [spouseId, setSpouseId] = useState('');

  useEffect(() => {
    if (authStatus.hasAccounts && !pendingAccount) {
      fetchDirectory()
        .then((list) => {
          setDirectory(list);
          if (list.length > 0 && !selectedAccountId) {
            setSelectedAccountId(list[0].id);
          }
        })
        .catch(() => {
          // ignore
        });
    }
  }, [authStatus.hasAccounts, pendingAccount, selectedAccountId]);

  const handleAddChild = () => {
    setChildren((prev) => [
      ...prev,
      { id: `child-${Date.now()}-${prev.length}`, name: '', birthYear: '' },
    ]);
    setHasChildren(true);
  };

  const handleUpdateChild = (id: string, patch: Partial<ChildInfo>) => {
    setChildren((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleRemoveChild = (id: string) => {
    setChildren((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (next.length === 0) setHasChildren(false);
      return next;
    });
  };

  const handleSubmitBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await bootstrapHost({
        name: name.trim(),
        password,
        familyRelation,
        dateOfBirth: dateOfBirth || undefined,
        maritalStatus,
        deviceLabel: deviceLabel.trim() || guessDeviceLabel(),
      });
      onAuthenticated(res.token, res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set up host account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginAccount({
        accountId: selectedAccountId || undefined,
        name: !selectedAccountId ? name.trim() : undefined,
        password,
        deviceLabel: deviceLabel.trim() || undefined,
      });
      onAuthenticated(res.token, res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect name or passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const cleanChildren = hasChildren ? children.filter((c) => c.name.trim()) : [];
      const res = await registerDeviceAccount({
        name: name.trim(),
        password,
        relationshipType,
        familyRelation: relationshipType === 'family' ? familyRelation : undefined,
        guestNote: relationshipType === 'guest' ? guestNote.trim() || undefined : undefined,
        dateOfBirth: dateOfBirth || undefined,
        maritalStatus,
        hasChildren,
        children: cleanChildren,
        parentIds: relationshipType === 'family' && parentId ? [parentId] : undefined,
        spouseId: relationshipType === 'family' && spouseId ? spouseId : undefined,
        deviceLabel: deviceLabel.trim() || guessDeviceLabel(),
      });
      onAuthenticated(res.token, res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create device identity.');
    } finally {
      setSubmitting(false);
    }
  };

  // Pending / Rejected waiting screen
  if (pendingAccount) {
    const isRejected = pendingAccount.verificationStatus === 'rejected';
    const age = computeAgeFromDob(pendingAccount.dateOfBirth);
    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-[#F7F8FA] dark:bg-[#0B0F13] px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3">
            <div
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isRejected
                  ? 'bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                  : 'bg-[#0F766E]/10 dark:bg-teal-400/15 text-[#0F766E] dark:text-teal-300'
              }`}
            >
              {isRejected ? <AlertCircle className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
            </div>
            <div>
              <h1
                className="text-xl font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isRejected ? 'Connection declined' : 'Waiting for host verification'}
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {isRejected
                  ? 'The main PC host declined this device identity. Contact them or switch accounts.'
                  : 'Open LocalMesh on the main PC and approve this device under the Family tab. This screen unlocks automatically.'}
              </p>
            </div>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm border-y border-slate-100 dark:border-slate-800/80">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Name</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">{pendingAccount.name}</dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Connection</dt>
              <dd className="text-slate-900 dark:text-slate-100">
                {pendingAccount.relationshipType === 'family'
                  ? `Family · ${formatAccountRelation(pendingAccount)}`
                  : `Guest${pendingAccount.guestNote ? ` · ${pendingAccount.guestNote}` : ''}`}
              </dd>
            </div>
            {pendingAccount.dateOfBirth && (
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Date of birth</dt>
                <dd className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {pendingAccount.dateOfBirth}
                  {age !== null ? ` (age ${age})` : ''}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Device</dt>
              <dd className="text-slate-900 dark:text-slate-100">{pendingAccount.deviceLabel}</dd>
            </div>
          </dl>

          <div className="flex items-center gap-2.5">
            {!isRejected && (
              <button
                type="button"
                onClick={onRefreshStatus}
                className="flex-1 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-sm font-medium text-white transition-colors cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                Check status
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="flex-1 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Switch account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // First-run Host setup
  if (authStatus.requiresClaim) {
    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-[#F7F8FA] dark:bg-[#0B0F13] px-4 py-8 overflow-y-auto">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 sm:p-8">
          <div className="mb-6">
            <div className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100" style={{ fontFamily: 'var(--font-display)' }}>
              LocalMesh
            </div>
            <h1
              className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Set up the primary host account
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              This identity owns the main PC and approves family members or guests who connect from other devices.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmitBootstrap} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Your name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="e.g. Arun"
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Role in family
                </label>
                <select
                  value={familyRelation}
                  onChange={(e) => setFamilyRelation(e.target.value as FamilyRelation)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="Host">Primary Owner (Host)</option>
                  {FAMILY_RELATIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date of birth (optional)
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Device name
                </label>
                <input
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="Living Room PC"
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Host passcode (min 4 characters)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={4}
                placeholder="Create a private passcode"
                className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-sm font-medium text-white transition-colors disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'Creating host account...' : 'Create host account & start'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Standard Sign In / Register New Device Identity
  const familyOptions = directory.filter((d) => d.relationshipType === 'family');

  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-[#F7F8FA] dark:bg-[#0B0F13] px-4 py-8 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 sm:p-8">
        <div className="mb-5">
          <div className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100" style={{ fontFamily: 'var(--font-display)' }}>
            LocalMesh
          </div>
          <h1
            className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Verify who is using this device
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Sign in or create a separate identity so Bitu knows who is connected.
          </p>
        </div>

        {/* Segmented mode switch */}
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white dark:bg-[#182028] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white dark:bg-[#182028] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            New device identity
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleSubmitLogin} className="space-y-4">
            {directory.length > 0 ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Account
                </label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {directory.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name} ·{' '}
                      {entry.relationshipType === 'family'
                        ? entry.familyRelation || (entry.isHost ? 'Host' : 'Family')
                        : 'Guest'}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Enter your account name"
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Passcode
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="Enter your passcode"
                className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                This device name
              </label>
              <input
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="e.g. Maya's iPhone"
                className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-sm font-medium text-white transition-colors disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmitRegister} className="space-y-4">
            {/* Family vs Non-Family selector */}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                How are you connected?
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRelationshipType('family')}
                  className={`min-h-[42px] rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                    relationshipType === 'family'
                      ? 'border-[#0F766E] bg-[#0F766E]/8 dark:bg-teal-400/12 text-[#0F766E] dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Family member
                </button>
                <button
                  type="button"
                  onClick={() => setRelationshipType('guest')}
                  className={`min-h-[42px] rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                    relationshipType === 'guest'
                      ? 'border-[#0F766E] bg-[#0F766E]/8 dark:bg-teal-400/12 text-[#0F766E] dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Not family / guest
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Full name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="e.g. Maya"
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              {relationshipType === 'family' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Family relation
                  </label>
                  <select
                    value={familyRelation}
                    onChange={(e) => setFamilyRelation(e.target.value as FamilyRelation)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {FAMILY_RELATIONS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    How do you know the family?
                  </label>
                  <input
                    value={guestNote}
                    onChange={(e) => setGuestNote(e.target.value)}
                    placeholder="Friend, neighbor, colleague..."
                    className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            {relationshipType === 'family' && familyOptions.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Parent in tree (optional)
                  </label>
                  <select
                    value={parentId}
                    onChange={(e) => setParentId(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None / auto-group</option>
                    {familyOptions.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.familyRelation || 'Host'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Spouse / partner (optional)
                  </label>
                  <select
                    value={spouseId}
                    onChange={(e) => setSpouseId(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None</option>
                    {familyOptions.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.familyRelation || 'Host'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Date of birth {relationshipType === 'guest' ? '(required)' : '(optional)'}
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  required={relationshipType === 'guest'}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Marital status {relationshipType === 'guest' ? '(required)' : ''}
                </label>
                <select
                  value={maritalStatus}
                  onChange={(e) => setMaritalStatus(e.target.value as MaritalStatus)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="single">Single (Not married)</option>
                  <option value="married">Married</option>
                  <option value="divorced">Divorced</option>
                  <option value="widowed">Widowed</option>
                  {relationshipType === 'family' && (
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  )}
                </select>
              </div>
            </div>

            {/* Children section (always visible for Non-Family guests, optional toggle for family) */}
            {(relationshipType === 'guest' || hasChildren) && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Children
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasChildren}
                        onChange={(e) => {
                          setHasChildren(e.target.checked);
                          if (e.target.checked && children.length === 0) handleAddChild();
                        }}
                        className="h-3.5 w-3.5 accent-[#0F766E] rounded"
                      />
                      Has children
                    </label>
                    {hasChildren && (
                      <button
                        type="button"
                        onClick={handleAddChild}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:bg-[#0F766E]/10 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Add
                      </button>
                    )}
                  </div>
                </div>

                {hasChildren ? (
                  <div className="space-y-2">
                    {children.map((child) => (
                      <div key={child.id} className="flex items-center gap-2">
                        <input
                          value={child.name}
                          onChange={(e) => handleUpdateChild(child.id, { name: e.target.value })}
                          placeholder="Child's name"
                          className="min-h-[36px] flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <input
                          value={child.birthYear || ''}
                          onChange={(e) => handleUpdateChild(child.id, { birthYear: e.target.value })}
                          placeholder="Birth year"
                          maxLength={4}
                          className="min-h-[36px] w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveChild(child.id)}
                          aria-label="Remove child"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No children listed.</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Device name
                </label>
                <input
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="e.g. Maya's iPhone"
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Create passcode
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={4}
                  placeholder="Min 4 characters"
                  className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-sm font-medium text-white transition-colors disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Creating identity...' : 'Create identity & request access'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
