import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables');
}

// Create Supabase client with service role key for server-side operations
export const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

// Storage bucket name
export const STORAGE_BUCKET = 'reports';

// Folder structure
export const STORAGE_FOLDERS = {
  SOLO_SUBMISSIONS: 'submissions',
  GROUP_SUBMISSIONS: 'group_submissions',
  TRACK_TEMPLATES: 'track_templates',
  MOM_DOCUMENTS: 'mom_documents',
  SIGNATURES: 'signatures',
  REPORT_DOCUMENTS: 'report_documents'
} as const;