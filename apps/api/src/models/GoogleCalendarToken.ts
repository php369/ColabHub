import mongoose, { Document, Schema } from 'mongoose';

/**
 * Per-user Google Calendar OAuth grant (P4, item 26, D12). Separate from the
 * login-only OAuth in googleAuth.ts — this carries the 'calendar.events' scope
 * and is only created when the user explicitly connects their calendar.
 * Tokens are encrypted at rest (utils/crypto.ts) since they grant write access
 * to the user's real Google Calendar.
 */
export interface IGoogleCalendarToken extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  accessTokenEnc: string;
  refreshTokenEnc: string;
  scope: string;
  expiryDate?: number;
  connectedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const GoogleCalendarTokenSchema = new Schema<IGoogleCalendarToken>({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
  },
  accessTokenEnc: {
    type: String,
    required: true,
  },
  refreshTokenEnc: {
    type: String,
    required: true,
  },
  scope: {
    type: String,
    required: true,
  },
  expiryDate: {
    type: Number,
  },
  connectedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      delete ret.accessTokenEnc;
      delete ret.refreshTokenEnc;
      return ret;
    },
  },
});

export const GoogleCalendarToken = mongoose.model<IGoogleCalendarToken>('GoogleCalendarToken', GoogleCalendarTokenSchema);
export default GoogleCalendarToken;
