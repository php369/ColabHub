import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Mail, ShieldCheck, Pencil, Phone, Check, User as UserIcon } from 'lucide-react';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/Badge';
import { api } from '../../utils/api';
import { formatOtpCountdown } from '../../utils/mobileOtpResendCooldown';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '../../components/ui/select';
import { PageHeader } from '../../components/layout/PageHeader';
import { CalendarConnectCard } from '../../components/meetings/CalendarConnectCard';
import { useAuth } from '../../contexts/AuthContext';
import { userService } from '../../services/userService';
import { DEPARTMENTS, SPECIALISATIONS, DESIGNATIONS, INITIALS, GENDERS, isStudentRole } from '../../utils/constants';
import { useInstituteInfo } from '../legal/useInstituteInfo';
import type { User } from '../../types';

function roleLabel(role?: string) {
  if (!role) return '';
  if (role === 'view-only') return 'View-only';
  if (role === 'institute-admin') return 'Institute admin';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function initialsFor(user: User | null) {
  const first = user?.firstName?.[0] || user?.name?.trim()?.[0] || '';
  const last = user?.lastName?.[0] || '';
  const pair = `${first}${last}`.toUpperCase();
  return pair || '?';
}

export function ProfilePage() {
  const { user, updateUser } = useAuth();
  const { supportEmail, mobileVerificationEnabled } = useInstituteInfo();
  const isStudent = isStudentRole(user?.role);
  const isAdmin = user?.role === 'admin';
  const showCalendar = user?.role !== 'view-only';

  return (
    <>
      <PageHeader title="Profile" icon={<UserIcon className="w-6 h-6" />} iconVariant="bare" />
      <div className="lg:px-6 lg:pb-6">
        <div className="mx-auto max-w-6xl space-y-5">
          <SurfaceCard static className="flex flex-wrap items-center gap-4 p-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary">
              {initialsFor(user)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-heading text-lg font-semibold text-text">{user?.name || 'Account'}</p>
              <p className="mt-0.5 truncate text-sm text-textSecondary">{user?.email}</p>
            </div>
            <Badge variant="secondary" size="sm">{roleLabel(user?.role)}</Badge>
          </SurfaceCard>

          {isStudent && <CgpaCard user={user} updateUser={updateUser} />}
          <DetailsCard
            user={user}
            updateUser={updateUser}
            isStudent={isStudent}
            isAdmin={isAdmin}
            supportEmail={supportEmail}
            mobileVerificationEnabled={!!mobileVerificationEnabled}
          />
          <AccountCard user={user} />
          {showCalendar && (
            <section id="calendar" className="scroll-mt-24">
              <h2 className="mb-3 font-heading text-base font-semibold text-text">Calendar</h2>
              <CalendarConnectCard />
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function CgpaCard({ user, updateUser }: { user: User | null; updateUser: (u: Partial<User>) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(user?.cgpa != null ? String(user.cgpa) : '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) setValue(user?.cgpa != null ? String(user.cgpa) : '');
  }, [user?.cgpa, editing]);

  const save = async () => {
    const num = Number(value);
    if (value.trim() === '' || Number.isNaN(num) || num < 0 || num > 10) {
      toast.error('Enter a CGPA between 0 and 10');
      return;
    }
    setSaving(true);
    try {
      const updated = await userService.updateProfile({ cgpa: num });
      if (updated) {
        updateUser(updated);
        toast.success('CGPA updated');
        setEditing(false);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to update CGPA');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SurfaceCard static className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Academic details</h2>
          <p className="text-xs text-textSecondary">Used to pre-fill your project applications.</p>
        </div>
        {!editing && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} className="shrink-0">
            <Pencil className="mr-1 h-3.5 w-3.5" /> {user?.cgpa != null ? 'Edit' : 'Add CGPA'}
          </Button>
        )}
      </div>

      <div className="mt-4 max-w-xs">
        <Label htmlFor="profile-cgpa">CGPA</Label>
        {editing ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Input
              id="profile-cgpa"
              type="number"
              min={0}
              max={10}
              step={0.01}
              value={value}
              onChange={e => setValue(e.target.value)}
              placeholder="8.50"
              autoFocus
              className="flex-1 min-w-[100px]"
            />
            <Button size="sm" onClick={save} loading={saving} className="shrink-0">Save</Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(false)} className="shrink-0">Cancel</Button>
          </div>
        ) : (
          <p className="mt-1 text-sm">
            {user?.cgpa != null
              ? user.cgpa
              : <span className="text-textSecondary">Not set yet — add this before applying to projects.</span>}
          </p>
        )}
      </div>
    </SurfaceCard>
  );
}

function buildForm(user: User | null) {
  return {
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    gender: user?.gender ?? '',
    mobileNumber: user?.mobileNumber ?? '',
    department: user?.department ?? '',
    departmentOther: user?.departmentOther ?? '',
    specialisation: user?.specialisation ?? '',
    specialisationOther: user?.specialisationOther ?? '',
    initial: user?.initial ?? '',
    designation: user?.designation ?? '',
    dateOfJoining: user?.dateOfJoining ? String(user.dateOfJoining).slice(0, 10) : '',
    cabinLocation: user?.cabinLocation ?? '',
  };
}

const ADMIN_MOBILE_CC_KEY = 'adminMobileCountryCode';

function readStoredCountryCode(): string {
  try {
    const v = localStorage.getItem(ADMIN_MOBILE_CC_KEY);
    if (v && /^\+\d{1,4}$/.test(v)) return v;
  } catch { /* private mode / disabled storage */ }
  return '+91';
}

function DetailsCard({ user, updateUser, isStudent, isAdmin, supportEmail, mobileVerificationEnabled }: {
  user: User | null;
  updateUser: (u: Partial<User>) => void;
  isStudent: boolean;
  isAdmin: boolean;
  supportEmail?: string;
  mobileVerificationEnabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => buildForm(user));
  // Global admin only: the country code has no institute config to come from, so
  // it's a per-browser convenience persisted to localStorage and sent explicitly
  // on the verify call (see resolvePhoneE164's admin branch).
  const [countryCode, setCountryCode] = useState(readStoredCountryCode);

  const updateCountryCode = (v: string) => {
    setCountryCode(v);
    if (/^\+\d{1,4}$/.test(v)) {
      try { localStorage.setItem(ADMIN_MOBILE_CC_KEY, v); } catch { /* ignore */ }
    }
  };

  useEffect(() => {
    if (!editing) setForm(buildForm(user));
  }, [user, editing]);

  const set = (key: keyof ReturnType<typeof buildForm>) => (v: string) => setForm(f => ({ ...f, [key]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const payload: Partial<User> & Record<string, any> = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        gender: (form.gender || undefined) as User['gender'],
        mobileNumber: form.mobileNumber.trim(),
        department: form.department,
        departmentOther: form.department === 'Others' ? form.departmentOther.trim() : '',
        specialisation: form.specialisation,
        specialisationOther: form.specialisation === 'Others' ? form.specialisationOther.trim() : '',
      };
      if (!isStudent) {
        payload.initial = form.initial;
        payload.designation = form.designation;
        payload.dateOfJoining = form.dateOfJoining || undefined;
        payload.cabinLocation = form.cabinLocation.trim();
      }
      const updated = await userService.updateProfile(payload);
      if (updated) {
        updateUser(updated);
        toast.success('Profile updated');
        setEditing(false);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const currentDepartment = editing ? form.department : user?.department;
  const currentSpecialisation = editing ? form.specialisation : user?.specialisation;

  return (
    <SurfaceCard static className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold min-w-0">Your details</h2>
        {isAdmin && !editing && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)} className="shrink-0">
            <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="First name" editing={editing} value={form.firstName} onChange={set('firstName')} display={user?.firstName} />
        <Field label="Last name" editing={editing} value={form.lastName} onChange={set('lastName')} display={user?.lastName} />
        <SelectField label="Gender" editing={editing} value={form.gender} onChange={set('gender')} display={user?.gender} options={GENDERS} />
        {isAdmin ? (
          <MobileNumberField
            editing={editing}
            countryCode={countryCode}
            onCountryCodeChange={updateCountryCode}
            number={form.mobileNumber}
            onNumberChange={set('mobileNumber')}
            savedNumber={user?.mobileNumber}
            verified={!!user?.mobileVerified}
          />
        ) : (
          <Field label="Mobile number" editing={editing} value={form.mobileNumber} onChange={set('mobileNumber')} display={user?.mobileNumber} />
        )}

        {isStudent && <StaticField label="Registration number" value={user?.studentId} />}
        {!isStudent && <StaticField label="Employee ID" value={user?.facultyId} />}
        {!isStudent && <SelectField label="Initial" editing={editing} value={form.initial} onChange={set('initial')} display={user?.initial} options={INITIALS} />}
        {!isStudent && <SelectField label="Designation" editing={editing} value={form.designation} onChange={set('designation')} display={user?.designation} options={DESIGNATIONS} />}

        <SelectField label="Department" editing={editing} value={form.department} onChange={set('department')} display={user?.department} options={DEPARTMENTS} />
        {currentDepartment === 'Others' && (
          <Field label="Department (other)" editing={editing} value={form.departmentOther} onChange={set('departmentOther')} display={user?.departmentOther} />
        )}
        <SelectField label="Specialisation" editing={editing} value={form.specialisation} onChange={set('specialisation')} display={user?.specialisation} options={SPECIALISATIONS} />
        {currentSpecialisation === 'Others' && (
          <Field label="Specialisation (other)" editing={editing} value={form.specialisationOther} onChange={set('specialisationOther')} display={user?.specialisationOther} />
        )}

        {!isStudent && <Field label="Cabin / office location" editing={editing} value={form.cabinLocation} onChange={set('cabinLocation')} display={user?.cabinLocation} />}
        {!isStudent && (
          <Field
            label="Date of joining"
            type="date"
            editing={editing}
            value={form.dateOfJoining}
            onChange={set('dateOfJoining')}
            display={user?.dateOfJoining ? new Date(user.dateOfJoining).toLocaleDateString() : undefined}
          />
        )}
      </div>

      {isAdmin && mobileVerificationEnabled && !editing && (
        <MobileVerifyPanel user={user} updateUser={updateUser} countryCode={countryCode} />
      )}

      {editing ? (
        <div className="mt-4 flex gap-2">
          <Button size="sm" onClick={save} loading={saving}>Save changes</Button>
          <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      ) : !isAdmin && (
        <p className="mt-4 text-xs text-textSecondary">
          To update these details, contact your institution's project coordinator(s){supportEmail ? ` or ${supportEmail}` : ''}.
        </p>
      )}
    </SurfaceCard>
  );
}

function MobileNumberField({
  editing, countryCode, onCountryCodeChange, number, onNumberChange, savedNumber, verified,
}: {
  editing: boolean;
  countryCode: string;
  onCountryCodeChange: (v: string) => void;
  number: string;
  onNumberChange: (v: string) => void;
  savedNumber?: string;
  verified: boolean;
}) {
  return (
    <div>
      <Label>Mobile number</Label>
      {editing ? (
        <div className="mt-1 flex gap-2">
          <Input
            className="w-20 shrink-0 text-center"
            value={countryCode}
            onChange={e => {
              const v = e.target.value.replace(/[^\d+]/g, '');
              onCountryCodeChange(v.startsWith('+') ? v : `+${v}`);
            }}
            aria-label="Country code"
          />
          <Input
            className="flex-1"
            type="tel"
            inputMode="numeric"
            value={number}
            onChange={e => onNumberChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit number"
          />
        </div>
      ) : (
        <p className="mt-1 flex items-center gap-2 text-sm">
          {savedNumber ? `${countryCode} ${savedNumber}` : '—'}
          {savedNumber && (
            verified
              ? <Badge variant="secondary" size="sm" className="gap-1"><Check className="h-3 w-3" /> Verified</Badge>
              : <Badge variant="outline" size="sm">Not verified</Badge>
          )}
        </p>
      )}
    </div>
  );
}

/**
 * Global-admin mobile OTP verification. The country code comes from the parent
 * (localStorage-backed) and is sent explicitly — the admin has no institute to
 * source it from. Only rendered when SMS OTP is actually configured server-side.
 */
function MobileVerifyPanel({ user, updateUser, countryCode }: {
  user: User | null;
  updateUser: (u: Partial<User>) => void;
  countryCode: string;
}) {
  const [stage, setStage] = useState<'idle' | 'sent'>('idle');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    timerRef.current = setInterval(() => setCooldown(s => (s <= 1 ? 0 : s - 1)), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [cooldown]);

  if (!user?.mobileNumber) {
    return (
      <p className="mt-4 flex items-center gap-1.5 text-xs text-textSecondary">
        <Phone className="h-3.5 w-3.5" /> Add a mobile number above and save, then verify it here.
      </p>
    );
  }

  if (user.mobileVerified) {
    return (
      <p className="mt-4 flex items-center gap-1.5 text-xs text-success">
        <ShieldCheck className="h-3.5 w-3.5" />
        Mobile number verified{user.mobileVerifiedAt ? ` on ${new Date(user.mobileVerifiedAt).toLocaleDateString()}` : ''}.
      </p>
    );
  }

  const send = async () => {
    setSending(true);
    try {
      const res = await api.post<{ resendAfterSeconds: number; loggedOnly: boolean }>(
        '/mobile-verification/send', { countryCode },
      );
      setStage('sent');
      setCode('');
      setCooldown(res.data?.resendAfterSeconds ?? 30);
      toast.success(res.data?.loggedOnly
        ? 'Code generated (dev mode — check server logs)'
        : `Code sent to ${countryCode} ${user.mobileNumber}`);
    } catch (e: any) {
      if (e?.retryAfterSeconds) setCooldown(e.retryAfterSeconds);
      toast.error(e?.message || 'Could not send the verification code');
    } finally {
      setSending(false);
    }
  };

  const verify = async () => {
    if (!/^\d{6}$/.test(code)) return;
    setVerifying(true);
    try {
      await api.post('/mobile-verification/verify', { code });
      updateUser({ mobileVerified: true, mobileVerifiedAt: new Date().toISOString() });
      toast.success('Mobile number verified');
    } catch (e: any) {
      toast.error(e?.message || 'Incorrect code');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-textSecondary">
        <Phone className="h-3.5 w-3.5" /> Verify {countryCode} {user.mobileNumber}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {stage === 'sent' && (
          <Input
            className="w-28 tracking-widest"
            inputMode="numeric"
            placeholder="000000"
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        )}
        {stage === 'sent' && (
          <Button size="sm" onClick={verify} loading={verifying} disabled={!/^\d{6}$/.test(code)}>
            Verify
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={send}
          loading={sending}
          disabled={cooldown > 0}
        >
          {cooldown > 0
            ? `Resend in ${formatOtpCountdown(cooldown)}`
            : stage === 'sent' ? 'Resend code' : 'Send code'}
        </Button>
      </div>
    </div>
  );
}

function AccountCard({ user }: { user: User | null }) {
  return (
    <SurfaceCard static className="p-5">
      <h2 className="font-semibold">Account</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <Label>Email</Label>
          <p className="mt-1 flex items-center gap-1.5 text-sm">
            <Mail className="h-3.5 w-3.5 text-textSecondary" /> {user?.email}
          </p>
        </div>
        <div>
          <Label>Sign-in</Label>
          <p className="mt-1 flex items-center gap-1.5 text-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-textSecondary" /> Signed in with Google
          </p>
        </div>
        {user?.lastSeen && (
          <div>
            <Label>Last active</Label>
            <p className="mt-1 text-sm">{new Date(user.lastSeen).toLocaleString()}</p>
          </div>
        )}
        {user?.role === 'coordinator' && (
          <div>
            <Label>Coordinator</Label>
            <p className="mt-1"><Badge variant="outline" size="sm">Coordinator</Badge></p>
          </div>
        )}
      </div>
    </SurfaceCard>
  );
}

function Field({ label, value, display, editing, onChange, type = 'text' }: {
  label: string; value: string; display?: string; editing: boolean; onChange: (v: string) => void; type?: string;
}) {
  return (
    <div>
      <Label>{label}</Label>
      {editing ? (
        <Input className="mt-1" type={type} value={value} onChange={e => onChange(e.target.value)} />
      ) : (
        <p className="mt-1 text-sm">{display || '—'}</p>
      )}
    </div>
  );
}

function StaticField({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <p className="mt-1 text-sm">{value || '—'}</p>
    </div>
  );
}

function SelectField({ label, value, display, editing, onChange, options }: {
  label: string; value: string; display?: string; editing: boolean; onChange: (v: string) => void; options: readonly string[];
}) {
  return (
    <div>
      <Label>{label}</Label>
      {editing ? (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger className="mt-1"><SelectValue placeholder="Select…" /></SelectTrigger>
          <SelectContent>
            {options.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <p className="mt-1 text-sm">{display || '—'}</p>
      )}
    </div>
  );
}
