// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { saveDraft, loadDraft, clearDraft } from './draftStore';

describe('draftStore', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('round-trips a saved draft', () => {
    saveDraft('user-1', 'feedback-widget', { title: 'hello', description: 'world' });
    expect(loadDraft('user-1', 'feedback-widget')).toEqual({ title: 'hello', description: 'world' });
  });

  it('returns null when no draft exists', () => {
    expect(loadDraft('user-1', 'nonexistent')).toBeNull();
  });

  it('namespaces drafts per user — a different user never sees another user\'s draft', () => {
    saveDraft('user-1', 'feedback-widget', { title: 'user1 draft' });
    expect(loadDraft('user-2', 'feedback-widget')).toBeNull();
  });

  it('namespaces drafts per form for the same user', () => {
    saveDraft('user-1', 'form-a', { value: 'a' });
    saveDraft('user-1', 'form-b', { value: 'b' });
    expect(loadDraft('user-1', 'form-a')).toEqual({ value: 'a' });
    expect(loadDraft('user-1', 'form-b')).toEqual({ value: 'b' });
  });

  it('clearDraft removes only the targeted draft', () => {
    saveDraft('user-1', 'form-a', { value: 'a' });
    saveDraft('user-1', 'form-b', { value: 'b' });
    clearDraft('user-1', 'form-a');
    expect(loadDraft('user-1', 'form-a')).toBeNull();
    expect(loadDraft('user-1', 'form-b')).toEqual({ value: 'b' });
  });

  it('survives a corrupt entry without throwing', () => {
    sessionStorage.setItem('srm_draft:user-1:broken', '{not json');
    expect(() => loadDraft('user-1', 'broken')).not.toThrow();
    expect(loadDraft('user-1', 'broken')).toBeNull();
  });
});
