/**
 * Razorpay netbanking `payment.bank` codes → SVG assets in `public/icons/netbanking/`.
 * Filenames follow `Bank Name=${label}.svg`; codes are Razorpay's 4-character identifiers.
 */
const RAZORPAY_CODE_TO_ICON_LABEL: Record<string, string> = {
  // Major retail banks
  HDFC: 'HDFC Bank',
  ICIC: 'ICICI Bank',
  UTIB: 'Axis bank',
  SBIN: 'State Bank of India',
  KKBK: 'Kotak Mahindra Bank',
  YESB: 'Yes Bank',
  PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank',
  IOBA: 'Indian Overseas Bank',
  IDIB: 'Indian Bank',
  INDB: 'Induslnd Bank',
  UBIN: 'Union Bank',
  CBIN: 'Central Bank of India',
  BKID: 'Bank of India',
  MAHB: 'Bank of Maharastra',
  UCBA: 'UCO Bank',
  RATN: 'RBL Bank',
  CSBK: 'CSB Bank',
  TMBL: 'Tamilnad Mercantile Bank',
  KARB: 'Karnataka Bank',
  SIBL: 'South Indian Bank',
  JAKA: 'Jammu & Kashmir Bank',
  IDFB: 'IDFC Bank',
  IBKL: 'IDBI Bank',
  BDBL: 'Bandhan Bank',
  AUBL: 'AU Small Finance Bank',
  ESFB: 'ESAF Small Finance Bank Ltd',
  // Payments banks
  AIRP: 'Airtel Payments Bank',
  JIOP: 'Jio Payments Bank',
  PAYB: 'Paytm Payments Bank',
  IPOS: 'India Post Payments Bank',
  FINO: 'FINO Payments Bank',
  UJVN: 'Ujjivan Small Finance Bank',
  // Other domestic
  PSIB: 'Punjab & Sind Bank',
  DCBL: 'DCB Bank',
  DLXB: 'Dhanlaxmi Bank',
  NTBL: 'Nainital Bank',
  CIUB: 'City Union Bank',
  // Merged banks — Razorpay still emits legacy codes
  ALLA: 'Indian Bank',
  CORP: 'Union Bank',
  SYNB: 'Canara Bank',
  VIJB: 'Bank of Baroda',
  ORBC: 'Punjab National Bank',
  ANDB: 'Union Bank',
  // Foreign / corporate (supported on Razorpay netbanking)
  HSBC: 'HSBC Bank',
  SCBL: 'Standard Chartered Bank',
  CITI: 'Citi Bank',
  DEUT: 'Deutsche Bank',
  BARC: 'Barclays Bank',
  DBSS: 'DBS Bank',
  ABNA: 'ABN AMRO',
  ADCB: 'Abu Dhabi Commercial Bank',
  ANZB: 'Australia and New Zealand Banking Group',
  BBKM: 'Bank of Bahrain and Kuwait',
  BCEY: 'Bank of Ceylon',
  BKCH: 'Bank of China',
  BOFA: 'Bank of America',
  BNPB: 'BNP Paribas',
  CRES: 'Credit Suisse',
  CRAG: 'Crédit Agricole Corporate and Investment Bank',
  DOHB: 'Doha Bank',
  EBIL: 'Emirates NBD',
  FAB: 'First Abu Dhabi Bank',
  FIRN: 'FirstRand Bank',
  ICBK: 'Industrial & Commercial Bank of China',
  IBKO: 'Industrial Bank of Korea',
  CHAS: 'JPMorgan Chase',
  KOEX: 'KEB Hana Bank',
  CZNB: 'Kookmin Bank',
  KRTB: 'Krung Thai Bank',
  MHCBJP: 'Mizuho Corporate Bank',
  BOTK: 'MUFG Bank',
  NWBK: 'NatWest Bank',
  QNBA: 'Qatar National Bank',
  SBER: 'Sberbank',
  NOSC: 'Scotia Bank',
  SHBK: 'Shinhan Bank',
  SOGE: 'Société Générale',
  BSON: 'Sonali Bank',
  SMBC: 'Sumitomo Mitsui Banking Corporation',
  UOVB: 'United Overseas Bank',
  WPAC: 'Westpac',
  HVBK: 'Woori Bank',
};

const NETBANKING_ICON_DIR = '/icons/netbanking';

function normalizeRazorpayBankCode(bankCode?: string): string {
  return (bankCode ?? '').trim().toUpperCase();
}

/** Public URL for a netbanking bank SVG, or undefined when unmapped. */
export function netbankingIconSrc(bankCode?: string): string | undefined {
  const label = RAZORPAY_CODE_TO_ICON_LABEL[normalizeRazorpayBankCode(bankCode)];
  if (!label) return undefined;
  return `${NETBANKING_ICON_DIR}/${encodeURIComponent(`Bank Name=${label}.svg`)}`;
}

/** Full bank name for subtitles / aria labels (from our icon set). */
export function netbankingBankFullName(bankCode?: string): string | undefined {
  return RAZORPAY_CODE_TO_ICON_LABEL[normalizeRazorpayBankCode(bankCode)];
}

/** Short code as Razorpay stores it — used in titles like "HDFC Net Banking". */
export function netbankingBankTitlePrefix(bankCode?: string): string | undefined {
  const code = normalizeRazorpayBankCode(bankCode);
  return code || undefined;
}

export function netbankingPaymentTitle(bankCode?: string): string {
  const prefix = netbankingBankTitlePrefix(bankCode);
  return prefix ? `${prefix} Net Banking` : 'Net Banking';
}

function maskLast4(last4?: string): string | undefined {
  const digits = (last4 ?? '').replace(/\D/g, '');
  if (digits.length !== 4) return undefined;
  return digits;
}

export function emandatePaymentTitle(bankCode?: string): string {
  // Prefer the readable bank name ("IDBI Bank") over the raw Razorpay code ("IBKL").
  const name = netbankingBankFullName(bankCode) ?? netbankingBankTitlePrefix(bankCode);
  return name ? `${name} eNACH Mandate` : 'eNACH Mandate';
}

export function emandatePaymentSubtitle(args: {
  bank?: string;
  authType?: string;
  last4?: string;
  network?: string;
}): string | undefined {
  const last4 = maskLast4(args.last4);
  const bankName = netbankingBankFullName(args.bank);

  // `network` is only set when `last4` belongs to a debit card (no bank account number was
  // returned). Otherwise the mandate debits a bank account directly and `last4` is the
  // account's — never a card or Aadhaar number, so it must not be labelled as one. The
  // authentication rail (netbanking / Aadhaar / debit card) is how the mandate was signed,
  // not what is on file, so it is not shown here.
  if (args.network && last4) return `Debit card •••• ${last4}`;
  if (bankName && last4) return `${bankName} · A/C •••• ${last4}`;
  if (bankName) return bankName;
  if (last4) return `A/C •••• ${last4}`;
  return 'Recurring bank debit';
}
