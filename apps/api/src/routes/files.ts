import { Router } from 'express';

const router: Router = Router();

/**
 * Legacy PDF route from the pre-refactor era. File links in API responses are
 * absolute URLs (presigned R2 GET links since D18; legacy Supabase public
 * URLs for pre-migration documents) — nothing routes through here anymore.
 */
router.get('/pdf/*', (_req, res) => {
  res.status(410).json({
    success: false,
    error: 'This endpoint is deprecated. Use the file URLs provided in submission data.',
  });
});

export default router;
