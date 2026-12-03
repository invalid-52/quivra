import Dexie, { type Table } from 'dexie';
import type {
  AttachmentRecord,
  Collection,
  ContextCapsule,
  Flashcard,
  ItemRevision,
  KnowledgeItem,
  KnowledgeLink,
  KnowledgeTemplate,
  ReviewLog,
  SavedSearch,
  WorkspacePreferences,
} from '../types/quivra';

export type SyncEntityType =
  | 'item'
  | 'collection'
  | 'link'
  | 'revision'
  | 'attachment'
  | 'flashcard'
  | 'reviewLog'
  | 'capsule'
  | 'template'
  | 'savedSearch'
  | 'preferences';

export interface SyncQueueEntry {
  id: string;
  accountScope: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: unknown;
  clientMutationId: string;
  baseVersion: number;
  status: 'pending' | 'syncing' | 'conflict' | 'error';
  errorMessage?: string;
  attempts: number;
  createdAt: number;
  updatedAt: number;
}

export interface SyncConflictRecord {
  id: string;
  accountScope: string;
  entityType: SyncEntityType;
  entityId: string;
  title: string;
  localSnapshot: unknown;
  remoteSnapshot: unknown;
  localVersion: number;
  remoteVersion: number;
  detectedAt: number;
}

export interface ScopedRecord<T> {
  scopedKey: string;
  accountScope: string;
  id: string;
  data: T;
  updatedAt: number;
}

export interface AccountSyncMeta {
  accountScope: string;
  workspaceId?: string;
  lastSyncedAt?: number;
  lastSyncError?: string;
}

export class QuivraDexieDatabase extends Dexie {
  items!: Table<ScopedRecord<KnowledgeItem>, string>;
  collections!: Table<ScopedRecord<Collection>, string>;
  links!: Table<ScopedRecord<KnowledgeLink>, string>;
  revisions!: Table<ScopedRecord<ItemRevision>, string>;
  attachments!: Table<ScopedRecord<AttachmentRecord>, string>;
  flashcards!: Table<ScopedRecord<Flashcard>, string>;
  reviewLogs!: Table<ScopedRecord<ReviewLog>, string>;
  capsules!: Table<ScopedRecord<ContextCapsule>, string>;
  savedSearches!: Table<ScopedRecord<SavedSearch>, string>;
  templates!: Table<ScopedRecord<KnowledgeTemplate>, string>;
  preferences!: Table<{ accountScope: string; value: WorkspacePreferences }, string>;
  syncQueue!: Table<SyncQueueEntry, string>;
  syncConflicts!: Table<SyncConflictRecord, string>;
  syncMeta!: Table<AccountSyncMeta, string>;

  constructor() {
    super('quivra-dexie-v2');
    this.version(1).stores({
      items: 'scopedKey, accountScope, id, updatedAt',
      collections: 'scopedKey, accountScope, id',
      links: 'scopedKey, accountScope, id',
      revisions: 'scopedKey, accountScope, id',
      attachments: 'scopedKey, accountScope, id',
      flashcards: 'scopedKey, accountScope, id',
      reviewLogs: 'scopedKey, accountScope, id',
      capsules: 'scopedKey, accountScope, id',
      savedSearches: 'scopedKey, accountScope, id',
      templates: 'scopedKey, accountScope, id',
      preferences: 'accountScope',
      syncQueue: 'id, accountScope, status, [accountScope+status], createdAt',
      syncConflicts: 'id, accountScope, entityId',
      syncMeta: 'accountScope',
    });
  }
}

export const dexieDb = new QuivraDexieDatabase();

export function makeScopedKey(scope: string, id: string): string {
  return `${scope}::${id}`;
}
