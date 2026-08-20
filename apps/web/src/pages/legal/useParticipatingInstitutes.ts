import { useEffect, useState } from 'react';
import { api } from '../../utils/api';

export interface ParticipatingInstitutesResult {
  participatingInstitutes: string[];
  isLoading: boolean;
}

/**
 * Approved/active tenant names for legal-page copy — ColabHub is the operator;
 * these are the participating client institutions.
 */
export function useParticipatingInstitutes(): ParticipatingInstitutesResult {
  const [participatingInstitutes, setParticipatingInstitutes] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.get<{ participatingInstitutes: string[] }>('/public/participating-institutes')
      .then((response) => {
        if (!cancelled && response.success && response.data?.participatingInstitutes) {
          setParticipatingInstitutes(response.data.participatingInstitutes);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { participatingInstitutes, isLoading };
}
