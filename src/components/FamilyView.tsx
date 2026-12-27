import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Edit3,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AccountProfile,
  ChildInfo,
  ConnectedDevice,
  FamilyRelation,
  MaritalStatus,
  RelationshipType,
  VerificationStatus,
  WorkspaceConfig,
} from '../types.ts';
import { FAMILY_RELATIONS } from '../types.ts';
import {
  computeAgeFromDob,
  deleteAccount,
  formatAccountRelation,
  formatRelativeTime,
  hostCreateAccount,
  updateAccount,
  verifyAccount,
} from '../lib/api.ts';

interface FamilyViewProps {
  currentAccount: AccountProfile;
  accounts: AccountProfile[];
  connectedDevices: ConnectedDevice[];
  config: WorkspaceConfig;
  loading: boolean;
  onRefresh: () => void;
  onUpdateConfig: (next: WorkspaceConfig) => void;
}

const ELDER_RELATIONS = new Set<FamilyRelation>(['Grandfather', 'Grandmother']);
const CHILD_RELATIONS = new Set<FamilyRelation>(['Son', 'Daughter']);

function formatMarital(status?: MaritalStatus): string {
  switch (status) {
    case 'married':
      return 'Married';
    case 'single':
      return 'Single';
    case 'divorced':
      return 'Divorced';
    case 'widowed':
      return 'Widowed';
    default:
      return 'Not specified';
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const FamilyView: React.FC<FamilyViewProps> = ({
  currentAccount,
  accounts,
  connectedDevices,
  config,
  loading,
  onRefresh,
  onUpdateConfig,
}) => {
  const isHost = currentAccount.isHost;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create / Edit modal state
  const [editMode, setEditMode] = useState<'create' | 'edit'>('create');
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<RelationshipType>('family');
  const [formRelation, setFormRelation] = useState<FamilyRelation>('Mother');
  const [formGuestNote, setFormGuestNote] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formMarital, setFormMarital] = useState<MaritalStatus>('single');
  const [formHasChildren, setFormHasChildren] = useState(false);
  const [formChildren, setFormChildren] = useState<ChildInfo[]>([]);
  const [formParentId, setFormParentId] = useState('');
  const [formSpouseId, setFormSpouseId] = useState('');
  const [formDeviceLabel, setFormDeviceLabel] = useState('');
  const [formPassword, setFormPassword] = useState('');

  const onlineByAccount = useMemo(() => {
    const map = new Map<string, number>();
    for (const dev of connectedDevices) {
      if (dev.accountId) {
        map.set(dev.accountId, (map.get(dev.accountId) || 0) + 1);
      }
    }
    return map;
  }, [connectedDevices]);

  const pendingAccounts = accounts.filter((a) => a.verificationStatus === 'pending');
  const familyMembers = accounts.filter((a) => a.relationshipType === 'family' && a.verificationStatus !== 'rejected');
  const guestMembers = accounts.filter((a) => a.relationshipType === 'guest' && a.verificationStatus !== 'rejected');
  const declinedAccounts = accounts.filter((a) => a.verificationStatus === 'rejected');

  // Organize family tree generations
  const elders = familyMembers.filter(
    (m) => m.familyRelation && ELDER_RELATIONS.has(m.familyRelation)
  );
  const childrenGen = familyMembers.filter(
    (m) =>
      (m.familyRelation && CHILD_RELATIONS.has(m.familyRelation)) ||
      (m.parentIds && m.parentIds.length > 0 && !(m.familyRelation && ELDER_RELATIONS.has(m.familyRelation)))
  );
  const childrenIds = new Set(childrenGen.map((c) => c.id));
  const elderIds = new Set(elders.map((e) => e.id));
  const parentsGen = familyMembers.filter(
    (m) => !elderIds.has(m.id) && !childrenIds.has(m.id)
  );

  const selectedAccount = accounts.find((a) => a.id === selectedId) || null;

  const openCreateModal = (presetType: RelationshipType = 'family') => {
    setActionError(null);
    setEditMode('create');
    setFormName('');
    setFormType(presetType);
    setFormRelation('Mother');
    setFormGuestNote('');
    setFormDob('');
    setFormMarital('single');
    setFormHasChildren(false);
    setFormChildren([]);
    setFormParentId('');
    setFormSpouseId('');
    setFormDeviceLabel('');
    setFormPassword('');
    setShowCreateModal(true);
  };

  const openEditModal = (acct: AccountProfile) => {
    setActionError(null);
    setEditMode('edit');
    setSelectedId(acct.id);
    setFormName(acct.name);
    setFormType(acct.relationshipType);
    setFormRelation(acct.familyRelation || 'Other Family');
    setFormGuestNote(acct.guestNote || '');
    setFormDob(acct.dateOfBirth || '');
    setFormMarital(acct.maritalStatus || 'single');
    setFormHasChildren(Boolean(acct.hasChildren || (acct.children && acct.children.length > 0)));
    setFormChildren(acct.children ? acct.children.map((c) => ({ ...c })) : []);
    setFormParentId(acct.parentIds?.[0] || '');
    setFormSpouseId(acct.spouseId || '');
    setFormDeviceLabel(acct.deviceLabel || '');
    setFormPassword('');
    setShowCreateModal(true);
  };

  const handleVerify = async (id: string, status: VerificationStatus) => {
    setActionError(null);
    setBusyId(id);
    try {
      await verifyAccount(id, status);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (acct: AccountProfile) => {
    setActionError(null);
    setBusyId(acct.id);
    try {
      await deleteAccount(acct.id);
      if (selectedId === acct.id) setSelectedId(null);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not remove account.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setBusyId('modal');
    try {
      const cleanChildren = formHasChildren ? formChildren.filter((c) => c.name.trim()) : [];
      if (editMode === 'create') {
        await hostCreateAccount({
          name: formName.trim(),
          password: formPassword,
          relationshipType: formType,
          familyRelation: formType === 'family' ? formRelation : undefined,
          guestNote: formType === 'guest' ? formGuestNote.trim() || undefined : undefined,
          dateOfBirth: formDob || undefined,
          maritalStatus: formMarital,
          hasChildren: formHasChildren,
          children: cleanChildren,
          parentIds: formType === 'family' && formParentId ? [formParentId] : undefined,
          spouseId: formType === 'family' && formSpouseId ? formSpouseId : undefined,
          deviceLabel: formDeviceLabel.trim() || 'Unpaired',
        });
      } else if (selectedId) {
        await updateAccount(selectedId, {
          name: formName.trim(),
          relationshipType: formType,
          familyRelation: formType === 'family' ? formRelation : undefined,
          guestNote: formType === 'guest' ? formGuestNote.trim() || undefined : undefined,
          dateOfBirth: formDob,
          maritalStatus: formMarital,
          hasChildren: formHasChildren,
          children: cleanChildren,
          parentIds: formType === 'family' && formParentId ? [formParentId] : [],
          spouseId: formType === 'family' ? formSpouseId : '',
          deviceLabel: formDeviceLabel.trim() || undefined,
          ...(formPassword.length >= 4 ? { newPassword: formPassword } : {}),
        });
      }
      setShowCreateModal(false);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setBusyId(null);
    }
  };

  const renderTreeNode = (acct: AccountProfile) => {
    const activeCount = onlineByAccount.get(acct.id) || 0;
    const isSelf = acct.id === currentAccount.id;
    const isSelected = acct.id === selectedId;
    const age = computeAgeFromDob(acct.dateOfBirth);

    return (
      <button
        key={acct.id}
        type="button"
        onClick={() => setSelectedId(acct.id)}
        className={`group relative flex w-56 max-w-full flex-col items-center rounded-2xl border p-4 text-center transition-colors cursor-pointer ${
          isSelected
            ? 'border-[#0F766E] bg-[#0F766E]/5 dark:bg-teal-400/10'
            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div
          className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold ${
            acct.isHost
              ? 'bg-[#0F766E] text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
          }`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {getInitials(acct.name)}
        </div>
        <div className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-full">
          {acct.name}
          {isSelf ? ' (You)' : ''}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate max-w-full">
          {formatAccountRelation(acct)}
          {acct.isHost ? ' · Host' : ''}
          {age !== null ? ` · ${age}` : ''}
        </div>
        <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-full tabular-nums">
          {acct.verificationStatus === 'pending'
            ? 'Pending approval'
            : activeCount > 0
            ? `Active now · ${acct.deviceLabel}`
            : acct.deviceLabel}
        </div>
      </button>
    );
  };

  return (
    <div className="h-full overflow-y-auto mesh-scroll px-4 sm:px-6 lg:px-10 py-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Family Tree &amp; Verified Devices
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Each connected device signs in with its own identity so the AI knows who is speaking
              and how they relate to the household.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131920] px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {isHost && (
              <button
                type="button"
                onClick={() => openCreateModal('family')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3.5 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add member
              </button>
            )}
          </div>
        </div>

        {actionError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3.5 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Pending Verification Queue */}
        {pendingAccounts.length > 0 && (
          <section className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-sm font-semibold text-amber-950 dark:text-amber-200"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Pending device verification ({pendingAccounts.length})
              </h2>
              {!isHost && (
                <span className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  Host approval required
                </span>
              )}
            </div>
            <div className="divide-y divide-amber-200/70 dark:divide-amber-900/40">
              {pendingAccounts.map((acct) => {
                const age = computeAgeFromDob(acct.dateOfBirth);
                return (
                  <div
                    key={acct.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {acct.name} ·{' '}
                        <span className="font-normal text-slate-600 dark:text-slate-300">
                          {acct.relationshipType === 'family'
                            ? `Family (${formatAccountRelation(acct)})`
                            : `Non-family (${acct.guestNote || 'Guest'})`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {acct.deviceLabel}
                        {acct.lastDeviceIp ? ` · ${acct.lastDeviceIp}` : ''}
                        {acct.dateOfBirth ? ` · Born ${acct.dateOfBirth}${age !== null ? ` (age ${age})` : ''}` : ''}
                        {acct.relationshipType === 'guest' && acct.maritalStatus
                          ? ` · ${formatMarital(acct.maritalStatus)}`
                          : ''}
                        {acct.relationshipType === 'guest'
                          ? ` · ${
                              acct.children && acct.children.length > 0
                                ? `${acct.children.length} child${acct.children.length === 1 ? '' : 'ren'}`
                                : 'No children'
                            }`
                          : ''}
                      </div>
                    </div>
                    {isHost && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleVerify(acct.id, 'verified')}
                          disabled={busyId === acct.id}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3 text-xs font-medium text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerify(acct.id, 'rejected')}
                          disabled={busyId === acct.id}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Interactive Family Tree Canvas */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-6 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h2
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Household family tree
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Select any person to view details, update relationships, or manage their device.
              </p>
            </div>
            {isHost && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={!config.autoVerifyGuests}
                  onChange={(e) => onUpdateConfig({ ...config, autoVerifyGuests: !e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#0F766E] rounded"
                />
                Require host approval for new devices
              </label>
            )}
          </div>

          <div className="mt-8 flex flex-col items-center">
            {/* Generation 1: Grandparents */}
            {elders.length > 0 && (
              <>
                <div className="mb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Elders &amp; grandparents
                </div>
                <div className="flex flex-wrap items-stretch justify-center gap-4">
                  {elders.map(renderTreeNode)}
                </div>
                <div className="h-8 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
              </>
            )}

            {/* Generation 2: Parents / Host / Siblings */}
            {parentsGen.length > 0 && (
              <>
                <div className="mb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Primary household &amp; parents
                </div>
                <div className="relative flex flex-wrap items-stretch justify-center gap-4 sm:gap-6">
                  {parentsGen.map((m, idx) => (
                    <div key={m.id} className="relative flex items-center">
                      {renderTreeNode(m)}
                      {idx < parentsGen.length - 1 && (
                        <div
                          className="hidden sm:block h-px w-6 bg-slate-300 dark:bg-slate-700 -mr-6"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Connector down to Children generation */}
            {childrenGen.length > 0 && (
              <>
                <div className="flex flex-col items-center w-full max-w-2xl" aria-hidden="true">
                  <div className="h-7 w-px bg-slate-300 dark:bg-slate-700" />
                  {childrenGen.length > 1 && (
                    <div className="h-px w-2/3 bg-slate-300 dark:bg-slate-700" />
                  )}
                </div>
                <div className="mt-2 mb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Children
                </div>
                <div className="flex flex-wrap items-stretch justify-center gap-4 sm:gap-6">
                  {childrenGen.map((child) => (
                    <div key={child.id} className="flex flex-col items-center">
                      <div className="h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
                      {renderTreeNode(child)}
                    </div>
                  ))}
                </div>
              </>
            )}

            {familyMembers.length === 0 && (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6">
                No family members added yet.
              </p>
            )}
          </div>
        </section>

        {/* Non-Family Connections / Guests */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <h2
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Non-family connections &amp; guests
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                People outside the family tree connected with their name, date of birth, marital status, and children.
              </p>
            </div>
            {isHost && (
              <button
                type="button"
                onClick={() => openCreateModal('guest')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add guest
              </button>
            )}
          </div>

          {guestMembers.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No non-family connections yet. When someone outside the family joins from their phone,
              their profile will appear here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {guestMembers.map((guest) => {
                const age = computeAgeFromDob(guest.dateOfBirth);
                const activeCount = onlineByAccount.get(guest.id) || 0;
                return (
                  <button
                    key={guest.id}
                    type="button"
                    onClick={() => setSelectedId(guest.id)}
                    className="flex w-full flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-4 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/30 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {getInitials(guest.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {guest.name}
                          {guest.id === currentAccount.id ? ' (You)' : ''}
                          {guest.guestNote ? (
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              {' '}· {guest.guestNote}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
                            Born {guest.dateOfBirth || '—'}
                            {age !== null ? ` (age ${age})` : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatMarital(guest.maritalStatus)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {guest.children && guest.children.length > 0
                              ? `Children: ${guest.children
                                  .map((c) => (c.birthYear ? `${c.name} (${c.birthYear})` : c.name))
                                  .join(', ')}`
                              : 'No children'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="sm:text-right text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums pl-13 sm:pl-0">
                      <div className="font-medium text-slate-700 dark:text-slate-300">
                        {guest.verificationStatus === 'pending'
                          ? 'Pending approval'
                          : activeCount > 0
                          ? 'Active now'
                          : 'Verified'}
                      </div>
                      <div>{guest.deviceLabel}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Selected Member Inspector */}
        {selectedAccount && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {selectedAccount.name}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedAccount.relationshipType === 'family'
                      ? `Family · ${formatAccountRelation(selectedAccount)}`
                      : `Guest${selectedAccount.guestNote ? ` · ${selectedAccount.guestNote}` : ''}`}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {selectedAccount.deviceLabel}
                  {selectedAccount.lastDeviceIp ? ` · ${selectedAccount.lastDeviceIp}` : ''} · Last seen{' '}
                  {formatRelativeTime(selectedAccount.lastSeenAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close member details"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-100 dark:border-slate-800 pt-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Verification</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 capitalize">
                  {selectedAccount.verificationStatus}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Date of birth</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                  {selectedAccount.dateOfBirth || 'Not provided'}
                  {computeAgeFromDob(selectedAccount.dateOfBirth) !== null
                    ? ` (age ${computeAgeFromDob(selectedAccount.dateOfBirth)})`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Marital status</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {formatMarital(selectedAccount.maritalStatus)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Children</dt>
                <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {selectedAccount.children && selectedAccount.children.length > 0
                    ? selectedAccount.children
                        .map((c) => (c.birthYear ? `${c.name} (${c.birthYear})` : c.name))
                        .join(', ')
                    : 'None listed'}
                </dd>
              </div>
            </dl>

            {(isHost || selectedAccount.id === currentAccount.id) && (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedAccount)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit profile
                </button>
                {isHost && !selectedAccount.isHost && selectedAccount.verificationStatus !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => handleVerify(selectedAccount.id, 'verified')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-3 text-xs font-medium text-white cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Approve device
                  </button>
                )}
                {isHost && !selectedAccount.isHost && (
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedAccount)}
                    disabled={busyId === selectedAccount.id}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 px-3 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* Declined archive (host only) */}
        {isHost && declinedAccounts.length > 0 && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-5">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
              Declined connections ({declinedAccounts.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {declinedAccounts.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <span className="text-slate-700 dark:text-slate-300">
                    {a.name} · {formatAccountRelation(a)} · {a.deviceLabel}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleVerify(a.id, 'verified')}
                      className="font-medium text-[#0F766E] dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(a)}
                      className="font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Add / Edit Member Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowCreateModal(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-h-[90dvh] overflow-y-auto sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131920] p-6 pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {editMode === 'create' ? 'Add family member or guest' : 'Edit identity profile'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close form"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-4">
              {isHost && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormType('family')}
                    className={`min-h-[40px] rounded-lg border text-xs font-medium cursor-pointer ${
                      formType === 'family'
                        ? 'border-[#0F766E] bg-[#0F766E]/8 text-[#0F766E] dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Family member
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormType('guest')}
                    className={`min-h-[40px] rounded-lg border text-xs font-medium cursor-pointer ${
                      formType === 'guest'
                        ? 'border-[#0F766E] bg-[#0F766E]/8 text-[#0F766E] dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Not family / guest
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Full name
                  </label>
                  <input
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    required
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                {formType === 'family' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Relation
                    </label>
                    <select
                      value={formRelation}
                      onChange={(e) => setFormRelation(e.target.value as FamilyRelation)}
                      disabled={!isHost}
                      className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="Host">Host</option>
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
                      Connection note
                    </label>
                    <input
                      value={formGuestNote}
                      onChange={(e) => setFormGuestNote(e.target.value)}
                      placeholder="Friend, neighbor..."
                      className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {isHost && formType === 'family' && familyMembers.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Parent in tree
                    </label>
                    <select
                      value={formParentId}
                      onChange={(e) => setFormParentId(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {familyMembers
                        .filter((f) => editMode === 'create' || f.id !== selectedId)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({formatAccountRelation(f)})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Spouse / partner
                    </label>
                    <select
                      value={formSpouseId}
                      onChange={(e) => setFormSpouseId(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {familyMembers
                        .filter((f) => editMode === 'create' || f.id !== selectedId)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({formatAccountRelation(f)})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date of birth
                  </label>
                  <input
                    type="date"
                    value={formDob}
                    onChange={(e) => setFormDob(e.target.value)}
                    required={formType === 'guest'}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Marital status
                  </label>
                  <select
                    value={formMarital}
                    onChange={(e) => setFormMarital(e.target.value as MaritalStatus)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="single">Single (Not married)</option>
                    <option value="married">Married</option>
                    <option value="divorced">Divorced</option>
                    <option value="widowed">Widowed</option>
                    <option value="prefer_not_to_say">Prefer not to say</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formHasChildren}
                      onChange={(e) => {
                        setFormHasChildren(e.target.checked);
                        if (e.target.checked && formChildren.length === 0) {
                          setFormChildren([{ id: `c-${Date.now()}`, name: '', birthYear: '' }]);
                        }
                      }}
                      className="h-3.5 w-3.5 accent-[#0F766E] rounded"
                    />
                    Has children
                  </label>
                  {formHasChildren && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormChildren((prev) => [
                          ...prev,
                          { id: `c-${Date.now()}-${prev.length}`, name: '', birthYear: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-teal-400 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add child
                    </button>
                  )}
                </div>
                {formHasChildren &&
                  formChildren.map((child) => (
                    <div key={child.id} className="flex items-center gap-2">
                      <input
                        value={child.name}
                        onChange={(e) =>
                          setFormChildren((prev) =>
                            prev.map((c) => (c.id === child.id ? { ...c, name: e.target.value } : c))
                          )
                        }
                        placeholder="Child's name"
                        className="min-h-[36px] flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <input
                        value={child.birthYear || ''}
                        onChange={(e) =>
                          setFormChildren((prev) =>
                            prev.map((c) =>
                              c.id === child.id ? { ...c, birthYear: e.target.value } : c
                            )
                          )
                        }
                        placeholder="Year"
                        maxLength={4}
                        className="min-h-[36px] w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormChildren((prev) => prev.filter((c) => c.id !== child.id))
                        }
                        aria-label="Remove child"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Device name
                  </label>
                  <input
                    value={formDeviceLabel}
                    onChange={(e) => setFormDeviceLabel(e.target.value)}
                    placeholder="e.g. Mom's Phone"
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {editMode === 'create' ? 'Passcode' : 'New passcode (optional)'}
                  </label>
                  <input
                    type="password"
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    required={editMode === 'create'}
                    minLength={editMode === 'create' ? 4 : undefined}
                    placeholder={editMode === 'create' ? 'Min 4 characters' : 'Leave blank to keep'}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[40px] rounded-lg px-4 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'modal'}
                  className="min-h-[40px] rounded-lg bg-[#0F766E] hover:bg-[#0D655E] px-5 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                >
                  {editMode === 'create' ? 'Save member' : 'Update profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
