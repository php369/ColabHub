import axios from 'axios';
import { logger } from '../utils/logger';

/**
 * Address autofill for the onboarding + billing forms (MD12: tax depends on an accurate state,
 * so free-typed city/state is a real correctness risk, not just cosmetic). India uses
 * postalpincode.in (PIN code -> district/state, no key required); every other country uses
 * Zippopotam.us (postal code -> place/state, no key required). Both are best-effort: any failure
 * (timeout, unknown code, third-party outage) resolves to `{ found: false }` rather than throwing,
 * so the caller always falls back to manual entry instead of blocking the form.
 */

const LOOKUP_TIMEOUT_MS = 5000;

export interface AddressLookupResult {
  found: boolean;
  state?: string;
  city?: string;
  /** India only: distinct post-office/locality names under this PIN code, for the user to narrow
   * down city/area precisely when a PIN code spans more than one. */
  localities?: string[];
}

interface PostalPincodeOffice {
  Name?: string;
  District?: string;
  State?: string;
}
interface PostalPincodeResponse {
  Status?: string;
  PostOffice?: PostalPincodeOffice[] | null;
}

export async function lookupIndianPincode(pincode: string): Promise<AddressLookupResult> {
  if (!/^\d{6}$/.test(pincode)) return { found: false };
  try {
    const { data } = await axios.get<PostalPincodeResponse[]>(
      `https://api.postalpincode.in/pincode/${pincode}`,
      { timeout: LOOKUP_TIMEOUT_MS }
    );
    const offices = data?.[0]?.PostOffice;
    if (data?.[0]?.Status !== 'Success' || !offices || offices.length === 0) {
      return { found: false };
    }
    const state = offices[0]?.State;
    const district = offices[0]?.District;
    if (!state || !district) return { found: false };
    const localities = [...new Set(offices.map((o) => o.Name).filter((n): n is string => !!n))];
    return { found: true, state, city: district, localities };
  } catch (error) {
    logger.debug('Indian pincode lookup failed', { pincode, error: error instanceof Error ? error.message : String(error) });
    return { found: false };
  }
}

interface ZippopotamPlace {
  'place name'?: string;
  state?: string;
}
interface ZippopotamResponse {
  places?: ZippopotamPlace[];
}

export async function lookupInternationalPostcode(countryCode: string, postcode: string): Promise<AddressLookupResult> {
  if (!/^[A-Za-z]{2}$/.test(countryCode)) return { found: false };
  const trimmedPostcode = postcode.trim();
  if (!trimmedPostcode || trimmedPostcode.length > 12) return { found: false };
  try {
    const { data } = await axios.get<ZippopotamResponse>(
      `https://api.zippopotam.us/${countryCode.toLowerCase()}/${encodeURIComponent(trimmedPostcode)}`,
      { timeout: LOOKUP_TIMEOUT_MS }
    );
    const place = data?.places?.[0];
    if (!place?.state && !place?.['place name']) return { found: false };
    return { found: true, state: place.state, city: place['place name'] };
  } catch (error) {
    logger.debug('International postcode lookup failed', { countryCode, postcode, error: error instanceof Error ? error.message : String(error) });
    return { found: false };
  }
}
