import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Building2, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { TurnstileWidget } from '../../components/common/TurnstileWidget';

interface OnboardingState {
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';
  submitted: boolean;
  name?: string;
  rejectionReason?: string;
}

interface FormState {
  name: string;
  shortName: string;
  website: string;
  emailDomains: string;
  expectedStudentCount: string;
  expectedFacultyCount: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  studentPrefix: string;
  studentDigitCount: string;
  studentExample: string;
  facultyPrefix: string;
  facultyDigitCount: string;
  facultyExample: string;
  timezone: string;
  mobileCountryCode: string;
}

const EMPTY_FORM: FormState = {
  name: '', shortName: '', website: '', emailDomains: '',
  expectedStudentCount: '', expectedFacultyCount: '',
  contactName: '', contactEmail: '', contactPhone: '',
  studentPrefix: '', studentDigitCount: '', studentExample: '',
  facultyPrefix: '', facultyDigitCount: '', facultyExample: '',
  timezone: 'Asia/Kolkata',
  mobileCountryCode: '',
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-2xl">
        <div className="flex items-center gap-2.5 mb-6 justify-center">
          <Building2 className="w-6 h-6 text-primary" />
          <span className="font-bold text-lg text-text">Institute Enrollment</span>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
          {children}
        </div>
      </div>
    </div>
  );
}

export function InstituteOnboardingPage() {
  const { token } = useParams<{ token: string }>();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>();
  const [justSubmitted, setJustSubmitted] = useState(false);

  const stateQuery = useApiQuery<OnboardingState>(
    ['institute-onboarding', token],
    () => api.get(`/institutes/onboarding/${token}`)
  );

  // Prefill from the admin's own entry at generate-link time — lets whoever
  // opens the link immediately confirm this is the institution they expect,
  // still editable if the admin's shorthand differs from the official name.
  useEffect(() => {
    if (stateQuery.data?.name) {
      setForm((prev) => (prev.name ? prev : { ...prev, name: stateQuery.data!.name! }));
    }
  }, [stateQuery.data]);

  const submitMutation = useApiMutation<{ status: string }, Record<string, unknown>>(
    (payload) => api.post(`/institutes/onboarding/${token}/submit`, payload),
    { onSuccess: () => setJustSubmitted(true) }
  );

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const domains = form.emailDomains.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
    if (!form.name.trim() || domains.length === 0 || !form.contactName.trim() || !form.contactEmail.trim()) {
      toast.error('Please fill in the required fields');
      return;
    }
    const studentDigitCount = Number(form.studentDigitCount);
    const facultyDigitCount = Number(form.facultyDigitCount);
    if (!studentDigitCount || !form.studentExample.trim() || !facultyDigitCount || !form.facultyExample.trim()) {
      toast.error('Please complete both ID format sections');
      return;
    }

    submitMutation.mutate({
      name: form.name.trim(),
      shortName: form.shortName.trim() || undefined,
      website: form.website.trim() || undefined,
      emailDomains: domains,
      expectedStudentCount: form.expectedStudentCount ? Number(form.expectedStudentCount) : undefined,
      expectedFacultyCount: form.expectedFacultyCount ? Number(form.expectedFacultyCount) : undefined,
      pointOfContact: {
        name: form.contactName.trim(),
        email: form.contactEmail.trim(),
        phone: form.contactPhone.trim() || undefined,
      },
      studentIdFormat: {
        prefix: form.studentPrefix.trim() || undefined,
        digitCount: studentDigitCount,
        example: form.studentExample.trim(),
      },
      facultyIdFormat: {
        prefix: form.facultyPrefix.trim() || undefined,
        digitCount: facultyDigitCount,
        example: form.facultyExample.trim(),
      },
      timezone: form.timezone.trim() || undefined,
      mobileCountryCode: form.mobileCountryCode.trim() || undefined,
      turnstileToken,
    });
  };

  if (stateQuery.isLoading) {
    return <Shell><div className="py-12 text-center text-textSecondary">Loading...</div></Shell>;
  }

  if (stateQuery.isError) {
    return (
      <Shell>
        <div className="text-center py-8">
          <XCircle className="w-10 h-10 text-error mx-auto mb-3" />
          <h2 className="font-bold text-text">This link is invalid or has expired</h2>
          <p className="text-sm text-textSecondary mt-1">Contact the platform admin for a fresh enrollment link.</p>
        </div>
      </Shell>
    );
  }

  const state = stateQuery.data!;

  if (state.status === 'rejected') {
    return (
      <Shell>
        <div className="text-center py-8">
          <XCircle className="w-10 h-10 text-error mx-auto mb-3" />
          <h2 className="font-bold text-text">This enrollment request was not approved</h2>
          {state.rejectionReason && <p className="text-sm text-textSecondary mt-1">{state.rejectionReason}</p>}
        </div>
      </Shell>
    );
  }

  if (state.status === 'active' || state.status === 'approved') {
    return (
      <Shell>
        <div className="text-center py-8">
          <CheckCircle2 className="w-10 h-10 text-success mx-auto mb-3" />
          <h2 className="font-bold text-text">{state.name} is already set up</h2>
          <p className="text-sm text-textSecondary mt-1">Your institute has been approved — head to the login page.</p>
        </div>
      </Shell>
    );
  }

  if (state.submitted || justSubmitted) {
    return (
      <Shell>
        <div className="text-center py-8">
          <CheckCircle2 className="w-10 h-10 text-success mx-auto mb-3" />
          <h2 className="font-bold text-text">Thanks — your request is in review</h2>
          <p className="text-sm text-textSecondary mt-1">An admin will approve or follow up soon.</p>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h2 className="font-bold text-xl text-text mb-1">Tell us about your institution</h2>
      <p className="text-sm text-textSecondary mb-1">Every field here shapes how the portal works for your students and faculty — take a moment to get it right.</p>
      {state.name && (
        <p className="text-xs text-textSecondary mb-6">
          This link was generated for <span className="font-semibold text-text">{state.name}</span> — if that's not you, stop here and contact whoever shared this link with you.
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <section className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Institution name *</Label>
              <Input value={form.name} onChange={(e) => set('name', e.target.value)} required />
            </div>
            <div>
              <Label className="mb-1 block">Short name</Label>
              <Input value={form.shortName} onChange={(e) => set('shortName', e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Website</Label>
              <Input value={form.website} onChange={(e) => set('website', e.target.value)} placeholder="https://" />
            </div>
            <div>
              <Label className="mb-1 block">Timezone</Label>
              <Input value={form.timezone} onChange={(e) => set('timezone', e.target.value)} />
            </div>
          </div>
          <div>
            <Label className="mb-1 block">Mobile country code</Label>
            <Input value={form.mobileCountryCode} onChange={(e) => set('mobileCountryCode', e.target.value)} placeholder="+91" className="max-w-[140px]" />
            <p className="text-xs text-textSecondary mt-1">Used to send WhatsApp verification codes to your students' and faculty's mobile numbers.</p>
          </div>
          <div>
            <Label className="mb-1 block">Email domain(s) *</Label>
            <Input value={form.emailDomains} onChange={(e) => set('emailDomains', e.target.value)} placeholder="university.edu, cs.university.edu" required />
            <p className="text-xs text-textSecondary mt-1">Comma-separated. Students and faculty sign in with these domains.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Expected students</Label>
              <Input type="number" min="0" value={form.expectedStudentCount} onChange={(e) => set('expectedStudentCount', e.target.value)} />
            </div>
            <div>
              <Label className="mb-1 block">Expected faculty</Label>
              <Input type="number" min="0" value={form.expectedFacultyCount} onChange={(e) => set('expectedFacultyCount', e.target.value)} />
            </div>
          </div>
        </section>

        <section className="space-y-3 pt-2 border-t border-border">
          <h3 className="text-sm font-bold text-text pt-2">Point of contact</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">Name *</Label>
              <Input value={form.contactName} onChange={(e) => set('contactName', e.target.value)} required />
            </div>
            <div>
              <Label className="mb-1 block">Email *</Label>
              <Input type="email" value={form.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} required />
            </div>
          </div>
          <div>
            <Label className="mb-1 block">Phone</Label>
            <Input value={form.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} />
          </div>
        </section>

        <section className="space-y-3 pt-2 border-t border-border">
          <h3 className="text-sm font-bold text-text pt-2">Student registration number format *</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="mb-1 block">Prefix (if any)</Label>
              <Input value={form.studentPrefix} onChange={(e) => set('studentPrefix', e.target.value)} placeholder="e.g. AP" />
            </div>
            <div>
              <Label className="mb-1 block">Digit count *</Label>
              <Input type="number" min="1" max="30" value={form.studentDigitCount} onChange={(e) => set('studentDigitCount', e.target.value)} required />
            </div>
            <div>
              <Label className="mb-1 block">Full example *</Label>
              <Input value={form.studentExample} onChange={(e) => set('studentExample', e.target.value)} placeholder="e.g. AP12345678901" required />
            </div>
          </div>
        </section>

        <section className="space-y-3 pt-2 border-t border-border">
          <h3 className="text-sm font-bold text-text pt-2">Faculty employee ID format *</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="mb-1 block">Prefix (if any)</Label>
              <Input value={form.facultyPrefix} onChange={(e) => set('facultyPrefix', e.target.value)} />
            </div>
            <div>
              <Label className="mb-1 block">Digit count *</Label>
              <Input type="number" min="1" max="30" value={form.facultyDigitCount} onChange={(e) => set('facultyDigitCount', e.target.value)} required />
            </div>
            <div>
              <Label className="mb-1 block">Full example *</Label>
              <Input value={form.facultyExample} onChange={(e) => set('facultyExample', e.target.value)} required />
            </div>
          </div>
        </section>

        <TurnstileWidget onVerify={setTurnstileToken} />

        <Button type="submit" disabled={submitMutation.isPending} className="w-full gap-2">
          {submitMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Submit for review
        </Button>
      </form>
    </Shell>
  );
}
