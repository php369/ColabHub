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
  status: 'pending' | 'sent' | 'failed' | 'logged';
  error?: string;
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
    enum: ['pending', 'sent', 'failed', 'logged'],
    required: true,
    default: 'pending',
  },
  error: { type: String, maxlength: 2000 },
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
