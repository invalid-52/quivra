import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteItemPermanent,
  loadWorkspaceSnapshot,
  putItem,
  resetDbConnectionForTest,
} from '../storage/db';
import { LEGACY_STORAGE_KEY, migrateLegacySecondBrain } from '../storage/migration';
import { applyBackupRestore, buildBackupBundle, inspectBackupFileContent } from '../storage/backup';
import { DEFAULT_PREFERENCES } from '../utils/defaults';

describe('IndexedDB Persistence, Legacy Migration & Backup Round-Trip', () => {
  beforeEach(async () => {
    localStorage.clear();
    resetDbConnectionForTest();
  });

  it('migrates second-brain-v1 non-destructively and sanitizes unsafe URLs', async () => {
    const legacy = [
      {
        id: 1700000000001,
        type: 'note',
        content: 'First migrated architectural thought',
        url: '',
        tags: ['architecture', 'legacy'],
        pinned: true,
        createdAt: 1700000000001,
      },
      {
        id: 1700000000002,
        type: 'link',
        content: 'Suspicious bookmark',
        url: 'javascript:alert(1)',
        tags: ['security'],
        pinned: false,
        createdAt: 1700000000002,
      },
    ];
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(legacy));

    const firstPass = await migrateLegacySecondBrain([]);
    expect(firstPass.found).toBe(true);
    expect(firstPass.migratedCount).toBe(2);
    expect(firstPass.warnings.length).toBe(1);
    expect(firstPass.migratedItems[1].url).toBeUndefined();
    expect(firstPass.migratedItems[1].unsafeUrlNotice).toBeTruthy();
    // Legacy key must remain intact
    expect(localStorage.getItem(LEGACY_STORAGE_KEY)).not.toBeNull();

    // Idempotent re-check does not duplicate items
    const secondPass = await migrateLegacySecondBrain(firstPass.migratedItems);
    expect(secondPass.migratedCount).toBe(0);
    expect(secondPass.skippedDuplicates).toBe(2);
  });

  it('exports and restores a full backup bundle with preview and duplicate policies', async () => {
    const now = Date.now();
    await putItem({
      id: 'itm_test_roundtrip',
      type: 'idea',
      title: 'Roundtrip Concept',
      content: 'Verifying backup fidelity.',
      tags: ['test'],
      status: 'active',
      priority: 'high',
      pinned: true,
      attachmentIds: [],
      createdAt: now,
      updatedAt: now,
      accessedAt: now,
    });

    const snap = await loadWorkspaceSnapshot();
    const bundle = buildBackupBundle({ ...snap, preferences: DEFAULT_PREFERENCES });
    const serialized = JSON.stringify(bundle);

    const preview = inspectBackupFileContent(serialized, serialized.length, snap.items);
    expect(preview.valid).toBe(true);
    expect(preview.counts.duplicateItems).toBeGreaterThanOrEqual(1);

    await deleteItemPermanent('itm_test_roundtrip');
    const restoreRes = await applyBackupRestore(preview.bundle!, 'skip', [], false);
    expect(restoreRes.importedItems).toBeGreaterThanOrEqual(1);

    const after = await loadWorkspaceSnapshot();
    expect(after.items.some((i) => i.id === 'itm_test_roundtrip')).toBe(true);
  });
});
