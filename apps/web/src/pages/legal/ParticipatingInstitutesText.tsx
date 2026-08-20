import { formatParticipatingInstitutes } from './formatParticipatingInstitutes';

interface ParticipatingInstitutesTextProps {
  institutes: string[];
  isLoading: boolean;
}

export function ParticipatingInstitutesText({ institutes, isLoading }: ParticipatingInstitutesTextProps) {
  if (isLoading) {
    return (
      <span
        className="inline-block h-[1.1em] w-36 max-w-[60%] animate-pulse rounded bg-surfaceAlt align-middle"
        aria-hidden
      />
    );
  }

  const formatted = formatParticipatingInstitutes(institutes);
  if (!formatted) {
    return <>participating educational institutions</>;
  }

  return <strong className="text-text font-semibold">{formatted}</strong>;
}

interface ParticipationCustomerBlurbProps {
  institutes: string[];
  isLoading: boolean;
}

/** Terms §1 — one institute vs several, without implying a single tenant owns the portal. */
export function ParticipationCustomerBlurb({ institutes, isLoading }: ParticipationCustomerBlurbProps) {
  if (isLoading) {
    return (
      <p>
        <span className="inline-block h-[1em] w-full max-w-md animate-pulse rounded bg-surfaceAlt" aria-hidden />
      </p>
    );
  }

  if (institutes.length === 0) {
    return (
      <p>
        Participating institutions are customers of the portal. They are not the owner or operator
        of the portal. The portal is operated and maintained by Poojan Patel through ColabHub.
      </p>
    );
  }

  if (institutes.length === 1) {
    return (
      <p>
        <strong className="text-text font-semibold">{institutes[0]}</strong> is a participating
        institution and customer of the portal. It is not the owner or operator of the portal.
        The portal is operated and maintained by Poojan Patel through ColabHub.
      </p>
    );
  }

  return (
    <p>
      Participating institutions, including{' '}
      <strong className="text-text font-semibold">{formatParticipatingInstitutes(institutes)}</strong>,
      are customers of the portal. They are not the owner or operator of the portal. The portal is
      operated and maintained by Poojan Patel through ColabHub.
    </p>
  );
}
