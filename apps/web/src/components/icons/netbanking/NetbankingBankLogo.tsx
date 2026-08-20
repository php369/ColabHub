import { useState } from 'react';
import { cn } from '../../../utils/cn';
import { IconBankAccount } from '../credit-cards';
import { netbankingBankFullName, netbankingIconSrc } from './netbankingBanks';

interface NetbankingBankLogoProps {
  bankCode?: string;
  className?: string;
  size?: number;
}

export function NetbankingBankLogo({ bankCode, className, size = 32 }: NetbankingBankLogoProps) {
  const [failed, setFailed] = useState(false);
  const src = netbankingIconSrc(bankCode);
  const label = netbankingBankFullName(bankCode) ?? bankCode ?? 'Net Banking';
  const dimensionClass = size === 32 ? 'h-8 w-8' : undefined;

  if (!src || failed) {
    return (
      <IconBankAccount
        size={size}
        aria-label={label}
        className={cn('shrink-0', dimensionClass, className)}
      />
    );
  }

  return (
    <img
      src={src}
      alt=""
      aria-label={label}
      width={size}
      height={size}
      className={cn('shrink-0 object-contain', dimensionClass, className)}
      onError={() => setFailed(true)}
      draggable={false}
    />
  );
}
