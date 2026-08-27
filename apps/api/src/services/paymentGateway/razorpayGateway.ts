import crypto from 'crypto';
import { config } from '../../config/environment';
import { logger } from '../../utils/logger';

/**
 * Razorpay gateway adapter (M4). Real REST calls (Basic Auth, `fetch` — no SDK dependency,
 * matching this repo's existing external-API convention, see emailAdapter.ts/smsOtpAdapter.ts)
 * when `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are configured; log-only stub otherwise, same
 * "absent credentials never crash the app" posture as every other adapter here.
 *
 * Design verified live against Razorpay's test API (2026-08-14, see MONETIZATION_PLAN.md M4):
 * a Subscription's `addons` array funds a one-time cycle-1 charge (our server-computed,
 * promo-discounted total) as part of the authentication transaction, while its `start_at` anchors
 * the Plan's own full-price recurring billing from cycle 2 onward — MD8's first-cycle-only
 * discount and MD4's rolling-anniversary billing both fall out of this one object. Razorpay
 * Offers were checked and ruled out: they're dashboard-only, not API-creatable, incompatible with
 * our dynamically-admin-generated PromoCode model.
 */

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

/** Razorpay rejects plan and addon amounts below ₹1. Never send 0 to /plans or addons. */
export const RAZORPAY_MIN_AMOUNT_PAISE = 100;

/** NPCI UPI Autopay typical ceiling — kept for historical tests; checkout no longer offers UPI. */
export const UPI_AUTOPAY_LIMIT_PAISE = 15_00_000;

/** How far to delay the ₹1 hold Plan so an unlimited 100% promo never charges next month. */
export const UNLIMITED_PROMO_HOLD_SECONDS = 10 * 365 * 24 * 60 * 60;

export function isRazorpayBillable(amountPaise: number): boolean {
  return amountPaise >= RAZORPAY_MIN_AMOUNT_PAISE;
}

/**
 * Whether Standard Checkout can mint a UPI Autopay QR for this subscription.
 * Uses the amounts Razorpay will actually mandate (addon / plan), not the list price.
 * Unlimited 100% recurring uses a ₹1 hold plan (Razorpay cannot take a ₹0 plan).
 */
export function upiAutopaySupported(args: {
  cycleOneTotalPaise: number;
  cycleTwoTotalPaise: number;
  unlimitedHundredOffHold?: boolean;
}): boolean {
  if (args.unlimitedHundredOffHold) return true;
  const authPaise = isRazorpayBillable(args.cycleOneTotalPaise)
    ? args.cycleOneTotalPaise
    : args.cycleTwoTotalPaise;
  return (
    isRazorpayBillable(authPaise)
    && authPaise <= UPI_AUTOPAY_LIMIT_PAISE
    && args.cycleTwoTotalPaise <= UPI_AUTOPAY_LIMIT_PAISE
  );
}

/** Log-only stub plan ids — never valid against the live Razorpay API. */
export const LOG_ONLY_PLAN_ID_PREFIX = 'plan_logonly_';

export class RazorpayGatewayError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly path: string,
    public readonly body: string,
  ) {
    super(`Razorpay API error ${statusCode} on ${path}: ${body.slice(0, 500)}`);
    this.name = 'RazorpayGatewayError';
  }
}

export interface RazorpayPlanParams {
  /** Integer paise. */
  amountPaise: number;
  name: string;
  description?: string;
}

export interface RazorpayPlan {
  id: string;
}

export interface RazorpaySubscriptionParams {
  planId: string;
  /** Unix seconds — becomes cycle 2's charge_at (the subscription's rolling anniversary, MD4). */
  startAt: number;
  totalCount: number;
  /** Integer paise — the one-time cycle-1 charge (MD8's promo-discounted or full amount). */
  cycleOneAmountPaise: number;
  cycleOneDescription: string;
  notes?: Record<string, string>;
}

export interface RazorpaySubscription {
  id: string;
  status: string;
  shortUrl: string | null;
  chargeAt: number | null;
  startAt: number;
  paidCount: number;
  remainingCount: number;
  /** Autopay mandate token, present once the subscription is authenticated. */
  tokenId: string | null;
  /** Razorpay customer the mandate belongs to — used to list tokens when `tokenId` is absent. */
  customerId: string | null;
}

/** Fields confirmed against Razorpay's "Fetch Invoices for a Subscription" API
 * (GET /v1/subscriptions/:id/invoices) — `shortUrl` is a payment-collection page, not a PDF. */
export interface RazorpaySubscriptionInvoice {
  id: string;
  paymentId: string | null;
  status: string;
  amount: number;
  amountPaid: number;
  shortUrl: string | null;
  issuedAt: number | null;
  subscriptionId: string | null;
}

export interface RazorpayPayment {
  id: string;
  amount: number;
  status: string;
  invoiceId: string | null;
  orderId: string | null;
  fee?: number;
  tax?: number;
  method?: string;
  raw: any;
}

export interface RazorpayGateway {
  readonly mode: 'razorpay' | 'log-only';
  createPlan(params: RazorpayPlanParams): Promise<RazorpayPlan>;
  createSubscription(params: RazorpaySubscriptionParams): Promise<RazorpaySubscription>;
  fetchSubscription(subscriptionId: string): Promise<RazorpaySubscription>;
  /** `cancelAtCycleEnd: true` (`cancel_at_cycle_end: 1`) lets access continue through the paid
   * cycle — the institute-facing cancel action always uses this; `false` is immediate and is
   * used when Razorpay has no billing cycle to wait for (authenticated / paused / created). */
  cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean): Promise<void>;
  /** Pause an *active* subscription. Do not call on `authenticated` — Razorpay cancels it. */
  pauseSubscription(subscriptionId: string): Promise<void>;
  resumeSubscription(subscriptionId: string): Promise<void>;
  /** Push the first Plan charge out (₹1 hold for unlimited 100% promos). */
  updateSubscriptionStartAt(subscriptionId: string, startAtUnix: number): Promise<void>;
  /** Swap the subscription onto a different Plan (`now` or at `cycle_end`). Used to end a recurring promo. */
  updateSubscriptionPlan(subscriptionId: string, planId: string, scheduleChangeAt: 'now' | 'cycle_end'): Promise<void>;
  fetchSubscriptionInvoices(subscriptionId: string): Promise<RazorpaySubscriptionInvoice[]>;
  fetchPayment(paymentId: string): Promise<RazorpayPayment>;
  /** eNACH mandate metadata (auth_type, bank_details) — POST /v1/tokens/fetch. */
  fetchToken(tokenId: string): Promise<any>;
  /** Autopay mandate tokens saved against a customer — GET /v1/customers/:id/tokens. Lets us
   *  snapshot the payment method for a subscription that never produced a charge to read it
   *  from (₹0 / 100%-off recurring). */
  fetchCustomerTokens(customerId: string): Promise<any[]>;
  fetchInvoice(invoiceId: string): Promise<{ id: string; subscriptionId: string | null }>;
  refundPayment(paymentId: string, amountPaise?: number): Promise<void>;
  /** HMAC-SHA256 of the exact raw request body, hex-compared against X-Razorpay-Signature. */
  verifyWebhookSignature(rawBody: string | Buffer, signature: string | undefined): boolean;
}

function mapSubscription(raw: any): RazorpaySubscription {
  return {
    id: raw.id,
    status: raw.status,
    shortUrl: raw.short_url ?? null,
    chargeAt: raw.charge_at ?? null,
    startAt: raw.start_at,
    paidCount: raw.paid_count ?? 0,
    remainingCount: raw.remaining_count ?? raw.total_count,
    tokenId: raw.token_id ?? null,
    customerId: raw.customer_id ?? null,
  };
}

class LiveRazorpayGateway implements RazorpayGateway {
  readonly mode = 'razorpay' as const;

  constructor(private readonly keyId: string, private readonly keySecret: string, private readonly webhookSecret: string | undefined) {}

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`;
  }

  private async request<T = any>(path: string, init: RequestInit): Promise<T> {
    const response = await fetch(`${RAZORPAY_API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: this.authHeader(),
        ...(init.headers ?? {}),
      },
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new RazorpayGatewayError(response.status, path, body);
    }
    return response.json() as Promise<T>;
  }

  async createPlan(params: RazorpayPlanParams): Promise<RazorpayPlan> {
    const data = await this.request<{ id: string }>('/plans', {
      method: 'POST',
      body: JSON.stringify({
        period: 'monthly',
        interval: 1,
        item: {
          name: params.name,
          amount: params.amountPaise,
          currency: 'INR',
          description: params.description,
        },
      }),
    });
    return { id: data.id };
  }

  async createSubscription(params: RazorpaySubscriptionParams): Promise<RazorpaySubscription> {
    const body: Record<string, unknown> = {
      plan_id: params.planId,
      total_count: params.totalCount,
      quantity: 1,
      start_at: params.startAt,
      customer_notify: 1,
      notes: params.notes ?? {},
    };
    // A ₹0 addon (100% first-cycle promo) is rejected with "amount must be at least ₹1".
    // Omit it: cycle 1 is free, the Plan bills from start_at (our cycle 2).
    if (isRazorpayBillable(params.cycleOneAmountPaise)) {
      body.addons = [
        {
          item: {
            name: params.cycleOneDescription,
            amount: params.cycleOneAmountPaise,
            currency: 'INR',
          },
        },
      ];
    }
    const data = await this.request('/subscriptions', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return mapSubscription(data);
  }

  async fetchSubscription(subscriptionId: string): Promise<RazorpaySubscription> {
    const data = await this.request(`/subscriptions/${subscriptionId}`, { method: 'GET' });
    return mapSubscription(data);
  }

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean): Promise<void> {
    await this.request(`/subscriptions/${subscriptionId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0 }),
    });
  }

  async pauseSubscription(subscriptionId: string): Promise<void> {
    await this.request(`/subscriptions/${subscriptionId}/pause`, {
      method: 'POST',
      body: JSON.stringify({ pause_at: 'now' }),
    });
  }

  async updateSubscriptionStartAt(subscriptionId: string, startAtUnix: number): Promise<void> {
    await this.request(`/subscriptions/${subscriptionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ start_at: startAtUnix }),
    });
  }

  async resumeSubscription(subscriptionId: string): Promise<void> {
    await this.request(`/subscriptions/${subscriptionId}/resume`, {
      method: 'POST',
      body: JSON.stringify({ resume_at: 'now' }),
    });
  }

  async updateSubscriptionPlan(subscriptionId: string, planId: string, scheduleChangeAt: 'now' | 'cycle_end'): Promise<void> {
    await this.request(`/subscriptions/${subscriptionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ plan_id: planId, schedule_change_at: scheduleChangeAt }),
    });
  }

  async fetchSubscriptionInvoices(subscriptionId: string): Promise<RazorpaySubscriptionInvoice[]> {
    const data = await this.request<{ items: any[] }>(`/subscriptions/${subscriptionId}/invoices`, { method: 'GET' });
    return (data.items ?? []).map((raw) => ({
      id: raw.id,
      paymentId: raw.payment_id ?? null,
      status: raw.status,
      amount: raw.amount,
      amountPaid: raw.amount_paid ?? 0,
      shortUrl: raw.short_url ?? null,
      issuedAt: raw.issued_at ?? null,
      subscriptionId: raw.subscription_id ?? null,
    }));
  }

  async fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    const data = await this.request<any>(`/payments/${paymentId}`, { method: 'GET' });
    return {
      id: data.id,
      amount: data.amount,
      status: data.status,
      invoiceId: data.invoice_id ?? null,
      orderId: data.order_id ?? null,
      fee: data.fee,
      tax: data.tax,
      method: data.method,
      raw: data,
    };
  }

  async fetchToken(tokenId: string): Promise<any> {
    return this.request('/tokens/fetch', {
      method: 'POST',
      body: JSON.stringify({ id: tokenId }),
    });
  }

  async fetchCustomerTokens(customerId: string): Promise<any[]> {
    const data = await this.request<{ items?: any[] }>(`/customers/${customerId}/tokens`, { method: 'GET' });
    return data.items ?? [];
  }

  async fetchInvoice(invoiceId: string): Promise<{ id: string; subscriptionId: string | null }> {
    const data = await this.request<any>(`/invoices/${invoiceId}`, { method: 'GET' });
    return { id: data.id, subscriptionId: data.subscription_id ?? null };
  }

  async refundPayment(paymentId: string, amountPaise?: number): Promise<void> {
    await this.request(`/payments/${paymentId}/refund`, {
      method: 'POST',
      body: JSON.stringify(amountPaise != null ? { amount: amountPaise } : {}),
    });
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string | undefined): boolean {
    if (!this.webhookSecret) {
      logger.error('Razorpay webhook received but RAZORPAY_WEBHOOK_SECRET is not configured — rejecting (fail closed)');
      return false;
    }
    if (!signature) return false;
    const expected = crypto.createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    // Constant-time comparison — a naive === leaks timing information about how many
    // leading bytes matched, letting an attacker forge a valid signature byte-by-byte.
    const expectedBuf = Buffer.from(expected, 'hex');
    const actualBuf = Buffer.from(signature, 'hex');
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }
}

class LogOnlyRazorpayGateway implements RazorpayGateway {
  readonly mode = 'log-only' as const;

  async createPlan(params: RazorpayPlanParams): Promise<RazorpayPlan> {
    const id = `plan_logonly_${crypto.randomBytes(8).toString('hex')}`;
    logger.info(`💳 [log-only razorpay] createPlan amount=${params.amountPaise} name="${params.name}" -> ${id}`);
    return { id };
  }

  async createSubscription(params: RazorpaySubscriptionParams): Promise<RazorpaySubscription> {
    const id = `sub_logonly_${crypto.randomBytes(8).toString('hex')}`;
    logger.info(`💳 [log-only razorpay] createSubscription plan=${params.planId} cycleOne=${params.cycleOneAmountPaise} startAt=${params.startAt} -> ${id}`);
    return { id, status: 'created', shortUrl: null, chargeAt: params.startAt, startAt: params.startAt, paidCount: 0, remainingCount: params.totalCount, tokenId: null, customerId: null };
  }

  async fetchSubscription(subscriptionId: string): Promise<RazorpaySubscription> {
    logger.info(`💳 [log-only razorpay] fetchSubscription ${subscriptionId}`);
    return { id: subscriptionId, status: 'created', shortUrl: null, chargeAt: null, startAt: 0, paidCount: 0, remainingCount: 0, tokenId: null, customerId: null };
  }

  async cancelSubscription(subscriptionId: string, cancelAtCycleEnd: boolean): Promise<void> {
    logger.info(`💳 [log-only razorpay] cancelSubscription ${subscriptionId} cancelAtCycleEnd=${cancelAtCycleEnd}`);
  }

  async pauseSubscription(subscriptionId: string): Promise<void> {
    logger.info(`💳 [log-only razorpay] pauseSubscription ${subscriptionId}`);
  }

  async updateSubscriptionStartAt(subscriptionId: string, startAtUnix: number): Promise<void> {
    logger.info(`💳 [log-only razorpay] updateSubscriptionStartAt ${subscriptionId} startAt=${startAtUnix}`);
  }

  async resumeSubscription(subscriptionId: string): Promise<void> {
    logger.info(`💳 [log-only razorpay] resumeSubscription ${subscriptionId}`);
  }

  async updateSubscriptionPlan(subscriptionId: string, planId: string, scheduleChangeAt: 'now' | 'cycle_end'): Promise<void> {
    logger.info(`💳 [log-only razorpay] updateSubscriptionPlan ${subscriptionId} plan=${planId} scheduleChangeAt=${scheduleChangeAt}`);
  }

  async fetchSubscriptionInvoices(subscriptionId: string): Promise<RazorpaySubscriptionInvoice[]> {
    logger.info(`💳 [log-only razorpay] fetchSubscriptionInvoices ${subscriptionId}`);
    return [];
  }

  async fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    logger.info(`💳 [log-only razorpay] fetchPayment ${paymentId}`);
    return { id: paymentId, amount: 0, status: 'captured', invoiceId: null, orderId: null, raw: {} };
  }

  async fetchToken(tokenId: string): Promise<any> {
    logger.info(`💳 [log-only razorpay] fetchToken ${tokenId}`);
    return {};
  }

  async fetchCustomerTokens(customerId: string): Promise<any[]> {
    logger.info(`💳 [log-only razorpay] fetchCustomerTokens ${customerId}`);
    return [];
  }

  async fetchInvoice(invoiceId: string): Promise<{ id: string; subscriptionId: string | null }> {
    logger.info(`💳 [log-only razorpay] fetchInvoice ${invoiceId}`);
    return { id: invoiceId, subscriptionId: null };
  }

  async refundPayment(paymentId: string, amountPaise?: number): Promise<void> {
    logger.info(`💳 [log-only razorpay] refundPayment ${paymentId} amount=${amountPaise ?? 'full'}`);
  }

  verifyWebhookSignature(): boolean {
    logger.warn('💳 [log-only razorpay] verifyWebhookSignature called with no real credentials configured — always false');
    return false;
  }
}

let gateway: RazorpayGateway | null = null;

export function getRazorpayGateway(): RazorpayGateway {
  if (!gateway) {
    if (config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET) {
      gateway = new LiveRazorpayGateway(config.RAZORPAY_KEY_ID, config.RAZORPAY_KEY_SECRET, config.RAZORPAY_WEBHOOK_SECRET);
      logger.info('💳 Razorpay gateway: live API');
    } else {
      gateway = new LogOnlyRazorpayGateway();
      logger.info('💳 Razorpay gateway: log-only (RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET not set)');
    }
  }
  return gateway;
}

/** Test hook: reset the memoized gateway (e.g. after changing env). */
export function resetRazorpayGateway(): void {
  gateway = null;
}
