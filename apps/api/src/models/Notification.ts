import mongoose, { Document, Schema } from 'mongoose';

/**
 * Notification — one row per (recipient × channel) event.
 * Doubles as the email outbox: email-channel rows track delivery status,
 * in-app rows track read state. Full wiring lands in Phase 8 (D17).
 */
export interface INotification extends Document {
  userId?: mongoose.Types.ObjectId;
  email?: string;
  channel: 'in-app' | 'email';
  templateKey: string;
  subject?: string;
  body: string;
  data?: unknown;
  /**
   * 'digest-pending'/'digest-claimed' exist only for email-channel rows
   * routed to the daily digest (D19 emailMode). They're a distinct pair
   * from 'pending' specifically so the digest job's claim query can never
   * pick up an immediate-mode row that's mid-dispatch (both would otherwise
   * sit at 'pending' between create() and the adapter call, and the digest
   * job would race the immediate send for the same row).
   * 'bounced'/'complained' are set after the fact by routes/sesEvents.ts,
   * once SES's async SNS bounce/complaint notification arrives for a row
   * that already reached 'sent' — never set at send time. Only hard bounces
   * and complaints move a row here (a soft/transient bounce is usually a
   * full mailbox, not a reason to mark the send itself as bad).
   */
  status: 'pending' | 'sent' | 'failed' | 'logged' | 'digest-pending' | 'digest-claimed' | 'bounced' | 'complained';
  /** Set only while status is 'digest-claimed' — identifies which digest run claimed this row. */
  claimToken?: string;
  error?: string;
  /** Provider message id from EmailSendResult.id (SES MessageId today) — lets
   * routes/sesEvents.ts match an async bounce/complaint notification back to
   * the row it's about. Absent for in-app rows and for rows sent before this
   * field existed. */
  providerId?: string;
  sentAt?: Date;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  email: { type: String, trim: true, lowercase: true, maxlength: 320 },
  channel: { type: String, enum: ['in-app', 'email'], required: true },
  templateKey: { type: String, required: true, trim: true, maxlength: 100 },
  subject: { type: String, trim: true, maxlength: 500 },
  body: { type: String, required: true, maxlength: 20000 },
  data: { type: Schema.Types.Mixed },
  status: {
    type: String,
    enum: ['pending', 'sent', 'failed', 'logged', 'digest-pending', 'digest-claimed', 'bounced', 'complained'],
    required: true,
    default: 'pending',
  },
  claimToken: { type: String, maxlength: 100 },
  error: { type: String, maxlength: 2000 },
  providerId: { type: String, maxlength: 200, index: true, sparse: true },
  sentAt: { type: Date },
  readAt: { type: Date },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

NotificationSchema.index({ userId: 1, channel: 1, readAt: 1, createdAt: -1 });
NotificationSchema.index({ status: 1, channel: 1 });

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
export default Notification;
