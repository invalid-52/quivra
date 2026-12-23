import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getSyncQueue,
  loadWorkspaceSnapshot,
  putItem,
  resetDbConnectionForTest,
  setActiveAccountScope,
} from '../storage/db';
import { dexieDb } from '../storage/dexieDb';
import { filterAuthorizedKnowledge, runQuivraAI } from '../intelligence/quivraIntelligence';
import { DEFAULT_PREFERENCES } from '../utils/defaults';
import { extractSafeLocalText } from '../services/vaultService';
import { getOAuthCallbackUrl } from '../lib/supabase';
import type { Collection, KnowledgeItem } from '../types/quivra';

describe('Account Isolation, Sync Queue, AI Privacy & Guardrails', () => {
  beforeEach(async () => {
    resetDbConnectionForTest();
    await dexieDb.items.clear();
    await dexieDb.collections.clear();
    await dexieDb.syncQueue.clear();
  });

  it('isolates Dexie workspaces by account scope and enqueues sync mutations for authenticated users', async () => {
    const now = Date.now();
    setActiveAccountScope('user_alpha');
    await putItem({
      id: 'item_shared_uuid',
      type: 'note',
      title: 'Alpha Private Note',
      content: 'Secret alpha note',
      tags: ['private'],
      status: 'active',
      priority: 'medium',
      pinned: false,
      attachmentIds: [],
      createdAt: now,
      updatedAt: now,
      accessedAt: now,
    });

    const alphaQueue = await getSyncQueue('user_alpha');
    expect(alphaQueue.length).toBe(1);
    expect(alphaQueue[0].entityId).toBe('item_shared_uuid');

    // Switching to another account must show zero records from Alpha
    setActiveAccountScope('user_beta');
    const betaSnap = await loadWorkspaceSnapshot('user_beta');
    expect(betaSnap.items.length).toBe(0);

    // Switching to guest must also isolate cleanly
    setActiveAccountScope('guest');
    const guestSnap = await loadWorkspaceSnapshot('guest');
    expect(guestSnap.items.length).toBe(0);
  });

  it('rolls back a local note write when the durable sync queue cannot store the edit', async () => {
    const scope = 'queue-failure';
    const item: KnowledgeItem = {
      id: crypto.randomUUID(), title: 'Offline', type: 'note', content: 'Saved', tags: [],
      status: 'active', priority: 'medium', pinned: false, attachmentIds: [],
      createdAt: 1, updatedAt: 1, accessedAt: 1,
    };
    await putItem(item, {scope, skipQueue: true});
    const failedWrite = vi.spyOn(dexieDb.syncQueue, 'put').mockRejectedValueOnce(new Error('Out of space'));
    try {
      await expect(putItem({...item, content: 'Pending'}, {scope})).rejects.toThrow('Out of space');
      expect((await loadWorkspaceSnapshot(scope)).items[0].content).toBe('Saved');
      expect(await getSyncQueue(scope)).toHaveLength(0);
    } finally {
      failedWrite.mockRestore();
    }
  });

  it('keeps a newer offline edit separate while the previous mutation is in flight', async () => {
    const scope = 'offline-edit';
    const note: KnowledgeItem = {
      id: crypto.randomUUID(), title: 'Note', type: 'note', content: 'First', tags: [],
      status: 'active', priority: 'medium', pinned: false, attachmentIds: [],
      createdAt: 1, updatedAt: 1, accessedAt: 1,
    };
    await putItem(note, {scope});
    const [first] = await getSyncQueue(scope);
    await dexieDb.syncQueue.update(first.id, {status: 'syncing'});
    await putItem({...note, content: 'Second'}, {scope});
    await putItem({...note, content: 'Third'}, {scope});
    await dexieDb.syncQueue.delete(first.id);
    const remaining = await getSyncQueue(scope);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({status: 'pending', payload: {content: 'Third'}});
  });

  it('enforces aiRestricted notes and aiExcluded collections in local AI retrieval', () => {
    const now = Date.now();
    const cols: Collection[] = [
      { id: 'c_open', name: 'Public Research', description: '', icon: 'compass', color: '#69E6CF', aiExcluded: false, createdAt: now, updatedAt: now },
      { id: 'c_priv', name: 'Private Vault', description: '', icon: 'lock', color: '#F08080', aiExcluded: true, createdAt: now, updatedAt: now },
    ];
    const items: KnowledgeItem[] = [
      { id: 'i1', type: 'note', title: 'Allowed Note', content: 'Open', tags: [], collectionId: 'c_open', status: 'active', priority: 'medium', pinned: false, aiRestricted: false, attachmentIds: [], createdAt: now, updatedAt: now, accessedAt: now },
      { id: 'i2', type: 'note', title: 'Restricted Note', content: 'Secret', tags: [], collectionId: 'c_open', status: 'active', priority: 'medium', pinned: false, aiRestricted: true, attachmentIds: [], createdAt: now, updatedAt: now, accessedAt: now },
      { id: 'i3', type: 'note', title: 'Excluded Collection Note', content: 'Secret 2', tags: [], collectionId: 'c_priv', status: 'active', priority: 'medium', pinned: false, aiRestricted: false, attachmentIds: [], createdAt: now, updatedAt: now, accessedAt: now },
    ];

    const authorized = filterAuthorizedKnowledge(items, cols);
    expect(authorized.map((i) => i.id)).toEqual(['i1']);
  });

  it('rejects unconsented, unauthenticated, and cancelled QUIVRA AI calls gracefully', async () => {
    const noConsent = await runQuivraAI({
      settings: { ...DEFAULT_PREFERENCES.ai, enabled: true, consentGranted: false },
      workspaceId: 'ws_1',
      action: 'lens',
      prompt: 'Summarize my notes',
    });
    expect(noConsent.ok).toBe(false);
    expect(noConsent.errorCode).toBe('CONSENT_REQUIRED');

    const noAuth = await runQuivraAI({
      settings: { ...DEFAULT_PREFERENCES.ai, enabled: true, consentGranted: true },
      workspaceId: null,
      action: 'lens',
      prompt: 'Summarize my notes',
    });
    expect(noAuth.ok).toBe(false);
    expect(noAuth.errorCode).toBe('AUTH_REQUIRED');

    // Cancellation test
    const controller = new AbortController();
    controller.abort();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'));
    const cancelled = await runQuivraAI({
      settings: { ...DEFAULT_PREFERENCES.ai, enabled: true, consentGranted: true },
      workspaceId: null,
      action: 'lens',
      prompt: 'Test cancel',
      signal: controller.signal,
    });
    expect(cancelled.ok).toBe(false);
    fetchSpy.mockRestore();
  });

  it('extracts safe local text from markdown/text attachments and ignores binary files', async () => {
    const mdFile = new File(['# Research Summary\nKey finding.'], 'paper.md', { type: 'text/markdown' });
    const extracted = await extractSafeLocalText(mdFile);
    expect(extracted).toContain('# Research Summary');

    const imgFile = new File([new Uint8Array([1, 2, 3])], 'diagram.png', { type: 'image/png' });
    expect(await extractSafeLocalText(imgFile)).toBeUndefined();
  });

  it('builds the authorized /auth/callback redirect URL for OAuth PKCE', () => {
    const cbUrl = getOAuthCallbackUrl();
    expect(cbUrl).toMatch(/\/auth\/callback$/);
  });
});
