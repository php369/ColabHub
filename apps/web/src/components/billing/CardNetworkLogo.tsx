import { cn } from '../../utils/cn';

/**
 * Card-network marks for the billing portal. Paths follow Simple Icons (CC0)
 * where a wordmark exists; Mastercard uses the familiar interlocking-circle
 * mark rather than the wordmark so it reads at 28–32px like a physical card.
 */

interface CardNetworkLogoProps {
  network?: string;
  className?: string;
}

function normalizeNetwork(network?: string): string {
  return (network ?? '').toLowerCase().replace(/[\s_-]+/g, '');
}

export function cardNetworkLabel(network?: string): string {
  const key = normalizeNetwork(network);
  if (key.includes('visa')) return 'Visa';
  if (key.includes('master')) return 'Mastercard';
  if (key.includes('amex') || key.includes('americanexpress')) return 'American Express';
  if (key.includes('rupay')) return 'RuPay';
  if (key.includes('maestro')) return 'Maestro';
  if (key.includes('discover')) return 'Discover';
  if (key.includes('diners')) return 'Diners Club';
  if (network?.trim()) return network.trim();
  return 'Card';
}

export function CardNetworkLogo({ network, className }: CardNetworkLogoProps) {
  const key = normalizeNetwork(network);
  const label = cardNetworkLabel(network);
  const box = cn('inline-flex h-8 w-[46px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-white ring-1 ring-[#E7E0D4]', className);

  if (key.includes('visa')) {
    return (
      <span className={cn(box, 'bg-[#1A1F71] ring-[#1A1F71]')} role="img" aria-label={label}>
        <svg viewBox="0 0 24 24" className="h-4 w-8" aria-hidden="true">
          <path fill="#fff" d="M9.112 8.262 5.97 15.738H3.92L2.374 9.76c-.094-.366-.175-.5-.46-.652C1.446 8.86.67 8.614.67 8.614l.035-.166h3.312c.422 0 .8.28.896.767l.82 4.354 2.026-5.307h1.353zm9.654 5.006c.01-2.453-3.388-2.588-3.366-3.685.007-.333.325-.688 1.02-.78.344-.045 1.293-.08 2.37.42l.422-1.968c-.58-.21-1.325-.412-2.22-.412-2.348 0-4 1.248-4.014 3.036-.016 1.322 1.18 2.058 2.08 2.498.925.448 1.236.736 1.232 1.137-.007.614-.735.884-1.416.895-1.186.02-1.875-.32-2.426-.576l-.428 1.998c.55.253 1.567.473 2.618.484 2.48 0 4.1-1.23 4.118-3.137m5.041 2.47h-1.897l1.652-7.476h1.79zm-4.423-7.476-1.4 7.476h-1.71l-2.73-7.476h1.85c.366 0 .67.24.8.606l1.4 4.29 1.636-5.516h1.154z" />
        </svg>
      </span>
    );
  }

  if (key.includes('master') && !key.includes('maestro')) {
    return (
      <span className={cn(box, 'bg-[#1A1F29] ring-[#1A1F29]')} role="img" aria-label={label}>
        <svg viewBox="0 0 24 16" className="h-5 w-8" aria-hidden="true">
          <circle cx="9" cy="8" r="6" fill="#EB001B" />
          <circle cx="15" cy="8" r="6" fill="#F79E1B" />
          <path fill="#FF5F00" d="M12 3.4a6 6 0 0 0 0 9.2 6 6 0 0 0 0-9.2z" />
        </svg>
      </span>
    );
  }

  if (key.includes('amex') || key.includes('americanexpress')) {
    return (
      <span className={cn(box, 'bg-[#2E77BB] ring-[#2E77BB]')} role="img" aria-label={label}>
        <svg viewBox="0 0 24 16" className="h-4 w-8" aria-hidden="true">
          <text x="12" y="11.5" textAnchor="middle" fill="#fff" fontSize="6.5" fontWeight="700" fontFamily="system-ui,sans-serif">AMEX</text>
        </svg>
      </span>
    );
  }

  if (key.includes('rupay')) {
    return (
      <span className={cn(box, 'bg-[#0A3D91] ring-[#0A3D91]')} role="img" aria-label={label}>
        <svg viewBox="0 0 24 16" className="h-4 w-8" aria-hidden="true">
          <text x="12" y="11.5" textAnchor="middle" fill="#fff" fontSize="6" fontWeight="700" fontFamily="system-ui,sans-serif">RuPay</text>
        </svg>
      </span>
    );
  }

  if (key.includes('maestro')) {
    return (
      <span className={cn(box, 'bg-[#1A1F29] ring-[#1A1F29]')} role="img" aria-label={label}>
        <svg viewBox="0 0 24 16" className="h-5 w-8" aria-hidden="true">
          <circle cx="9" cy="8" r="6" fill="#EB001B" />
          <circle cx="15" cy="8" r="6" fill="#0099DF" />
        </svg>
      </span>
    );
  }

  if (key.includes('discover')) {
    return (
      <span className={cn(box, 'bg-[#FF6000] ring-[#FF6000]')} role="img" aria-label={label}>
        <svg viewBox="0 0 24 16" className="h-4 w-8" aria-hidden="true">
          <text x="12" y="11.5" textAnchor="middle" fill="#fff" fontSize="5.5" fontWeight="700" fontFamily="system-ui,sans-serif">DISCOVER</text>
        </svg>
      </span>
    );
  }

  if (key.includes('diners')) {
    return (
      <span className={cn(box, 'bg-[#0079BE] ring-[#0079BE]')} role="img" aria-label={label}>
        <svg viewBox="0 0 24 16" className="h-4 w-8" aria-hidden="true">
          <text x="12" y="11.5" textAnchor="middle" fill="#fff" fontSize="5.5" fontWeight="700" fontFamily="system-ui,sans-serif">DINERS</text>
        </svg>
      </span>
    );
  }

  return (
    <span className={box} role="img" aria-label={label}>
      <svg viewBox="0 0 24 16" className="h-4 w-6 text-[#7A736A]" fill="none" aria-hidden="true">
        <rect x="1.5" y="2" width="21" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
        <path d="M1.5 6h21" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </span>
  );
}
