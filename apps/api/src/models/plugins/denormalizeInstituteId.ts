import { Schema } from 'mongoose';

/**
 * G1 (GD6): auto-populates a schema's denormalized `instituteId` from its
 * `termId` at save time, whenever it's missing. A schema-level hook (rather
 * than resolving instituteId explicitly at every route/service creation
 * site) so no current or future creation path can forget to set it — the
 * cost is one extra Term lookup, paid only on the save where instituteId is
 * still unset (every later save on the same doc already has it and skips
 * the lookup).
 */
export function denormalizeInstituteId<T extends { instituteId?: unknown; termId?: unknown }>(
  schema: Schema<T>
): void {
  schema.pre('save', async function (next) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const doc = this as unknown as T;
    if (doc.instituteId || !doc.termId) {
      return next();
    }
    try {
      const { Term } = await import('../Term');
      const term = await Term.findById(doc.termId as any).select('instituteId').lean();
      if (term) {
        (doc as any).instituteId = term.instituteId;
      }
      next();
    } catch (error) {
      next(error as Error);
    }
  });
}
