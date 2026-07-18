import { useEffect, useState } from 'react';
import { api } from '../../utils/api';

export interface InstituteInfo {
  instituteName: string;
  instituteShortName?: string;
  supportEmail?: string;
  allowedEmailDomains?: string[];
}

export interface InstituteInfoResult extends InstituteInfo {
  isLoading: boolean;
}

/** Generic, non-hardcoded fallback (D1) — used only until the fetch resolves or if it fails. */
const FALLBACK: InstituteInfo = {
  instituteName: 'the university',
};

/**
 * Institution branding for public, logged-out pages (Phase 5L). Reads from
 * the unauthenticated `/public/institute-info` endpoint, which itself sources
 * from `SystemConfig` (D1) — never hardcoded here.
 */
export function useInstituteInfo(): InstituteInfoResult {
  const [info, setInfo] = useState<InstituteInfo>(FALLBACK);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.get<InstituteInfo>('/public/institute-info')
      .then((response) => {
        if (!cancelled && response.success && response.data) {
          setInfo(response.data as InstituteInfo);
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

  return { ...info, isLoading };
}
