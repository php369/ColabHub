import type { ComponentType } from 'react';
import { cn } from '../../utils/cn';
import {
  IconAlipay,
  IconAmazon,
  IconAmericanExpress,
  IconApple,
  IconBankAccount,
  IconCreditCardFront,
  IconDinersClub,
  IconDiscover,
  IconEftpos,
  IconGooglePay,
  IconJcb,
  IconMaestro,
  IconMastercard,
  IconPaypal,
  IconRuPay,
  IconShopPay,
  IconUnionPay,
  IconVisa,
  IconWechatPay,
  type IconProps,
} from '../icons/credit-cards';
import { detectUpiApp, UpiAppLogo, upiAppLabel } from '../icons/upi';

export interface PaymentMethodSnapshot {
  method?: string;
  last4?: string;
  network?: string;
  type?: string;
  expiryMonth?: number;
  expiryYear?: number;
  vpa?: string;
  bank?: string;
  wallet?: string;
}

export function hasPaymentMethodSnapshot(payment?: PaymentMethodSnapshot | null): boolean {
  if (!payment) return false;
  return !!(payment.method || payment.last4 || payment.bank || payment.vpa || payment.network);
}

interface PaymentMethodLogoProps {
  payment?: PaymentMethodSnapshot;
  /** Legacy: card network string when only network is known. */
  network?: string;
  className?: string;
  size?: number;
}

function normalizeKey(value?: string): string {
  return (value ?? '').toLowerCase().replace(/[\s_.-]+/g, '');
}

export function cardNetworkLabel(network?: string): string {
  const key = normalizeKey(network);
  if (key.includes('visa')) return 'Visa';
  if (key.includes('master')) return 'Mastercard';
  if (key.includes('amex') || key.includes('americanexpress')) return 'American Express';
  if (key.includes('rupay')) return 'RuPay';
  if (key.includes('maestro')) return 'Maestro';
  if (key.includes('discover')) return 'Discover';
  if (key.includes('diners')) return 'Diners Club';
  if (key.includes('jcb')) return 'JCB';
  if (network?.trim()) return network.trim();
  return 'Card';
}

function resolveCardIcon(network?: string): ComponentType<IconProps> {
  const key = normalizeKey(network);
  if (key.includes('visa')) return IconVisa;
  if (key.includes('master') && !key.includes('maestro')) return IconMastercard;
  if (key.includes('amex') || key.includes('americanexpress')) return IconAmericanExpress;
  if (key.includes('rupay')) return IconRuPay;
  if (key.includes('maestro')) return IconMaestro;
  if (key.includes('discover')) return IconDiscover;
  if (key.includes('diners')) return IconDinersClub;
  if (key.includes('jcb')) return IconJcb;
  if (key.includes('alipay')) return IconAlipay;
  if (key.includes('amazon')) return IconAmazon;
  if (key.includes('apple')) return IconApple;
  if (key.includes('eftpos')) return IconEftpos;
  if (key.includes('googlepay') || key.includes('gpay')) return IconGooglePay;
  if (key.includes('paypal')) return IconPaypal;
  if (key.includes('shoppay') || key.includes('shopify')) return IconShopPay;
  if (key.includes('unionpay')) return IconUnionPay;
  if (key.includes('wechat')) return IconWechatPay;
  return IconCreditCardFront;
}

function resolveWalletIcon(wallet?: string): ComponentType<IconProps> {
  const key = normalizeKey(wallet);
  if (key.includes('amazon')) return IconAmazon;
  if (key.includes('google')) return IconGooglePay;
  if (key.includes('paypal')) return IconPaypal;
  if (key.includes('apple')) return IconApple;
  if (key.includes('paytm')) return IconCreditCardFront;
  return IconCreditCardFront;
}

export function paymentMethodTitle(payment?: PaymentMethodSnapshot): string {
  if (!payment) return 'Payment method';

  const method = normalizeKey(payment.method) || (payment.network ? 'card' : '');
  if (method === 'card' || payment.network) {
    return `${cardNetworkLabel(payment.network)} •••• ${payment.last4 ?? '····'}`;
  }
  if (method === 'upi') {
    return upiAppLabel(detectUpiApp(payment.vpa, payment.wallet));
  }
  if (method === 'emandate' || method === 'nach' || method === 'enach') {
    return payment.bank ? `${payment.bank} mandate` : 'Bank mandate (eNACH)';
  }
  if (method === 'netbanking') {
    return payment.bank ? `${payment.bank} net banking` : 'Net banking';
  }
  if (method === 'wallet') {
    const wallet = payment.wallet ?? 'Wallet';
    return wallet.charAt(0).toUpperCase() + wallet.slice(1);
  }
  return 'Payment method';
}

export function paymentMethodSubtitle(payment?: PaymentMethodSnapshot): string | undefined {
  if (!payment) return undefined;

  const method = normalizeKey(payment.method) || (payment.network ? 'card' : '');
  if ((method === 'card' || payment.network) && payment.expiryMonth && payment.expiryYear) {
    const month = String(payment.expiryMonth).padStart(2, '0');
    const year = String(payment.expiryYear).slice(-2);
    return `Expires ${month}/${year}`;
  }
  if (method === 'upi' && payment.vpa) {
    return payment.vpa;
  }
  if ((method === 'emandate' || method === 'nach' || method === 'enach') && payment.bank) {
    return 'Recurring bank debit';
  }
  if (method === 'netbanking' && payment.bank) {
    return payment.bank;
  }
  if (method === 'wallet' && payment.wallet) {
    return `${payment.wallet} wallet`;
  }
  return undefined;
}

export function PaymentMethodLogo({ payment, network, className, size = 32 }: PaymentMethodLogoProps) {
  const snapshot = payment ?? (network ? { method: 'card', network } : undefined);
  if (!snapshot) {
    return <IconCreditCardFront size={size} aria-label="Card" className={cn('h-8 w-8 shrink-0', className)} />;
  }

  const method = normalizeKey(snapshot.method) || (snapshot.network ? 'card' : '');

  if (method === 'upi') {
    const app = detectUpiApp(snapshot.vpa, snapshot.wallet);
    return <UpiAppLogo app={app} size={size} className={cn('h-8 w-8 shrink-0', className)} />;
  }

  if (method === 'emandate' || method === 'nach' || method === 'enach' || method === 'netbanking') {
    return <IconBankAccount size={size} aria-label="Bank account" className={cn('h-8 w-8 shrink-0', className)} />;
  }

  if (method === 'wallet') {
    const WalletIcon = resolveWalletIcon(snapshot.wallet);
    return <WalletIcon size={size} aria-label={snapshot.wallet ?? 'Wallet'} className={cn('h-8 w-8 shrink-0', className)} />;
  }

  const CardIcon = resolveCardIcon(snapshot.network);
  const label = cardNetworkLabel(snapshot.network);
  return <CardIcon size={size} aria-label={label} className={cn('h-8 w-8 shrink-0', className)} />;
}

/** @deprecated Use PaymentMethodLogo */
export const CardNetworkLogo = PaymentMethodLogo;
