import { requireSupabase, supabase } from '../lib/supabase';
import type { AttachmentRecord } from '../types/quivra';
import { generateId, toCloudUuid } from '../utils/ids';
import { validateAttachmentFile } from '../utils/security';

export const VAULT_BUCKET = 'quivra-vault';

export async function extractSafeLocalText(file: File): Promise<string | undefined> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const textTypes = ['text/plain', 'text/markdown', 'text/csv', 'application/json'];
  if (!textTypes.includes(file.type) && !['md', 'txt', 'csv', 'json', 'ts', 'js', 'py'].includes(ext)) {
    return undefined;
  }
  const raw = await file.text();
  return raw.slice(0, 24_000);
}

export async function uploadAttachmentToVault(
  file: File,
  options: {
    userId: string;
    workspaceId: string;
    itemId?: string;
    attachmentId?: string;
    aiApproved?: boolean;
  },
): Promise<AttachmentRecord> {
  const check = validateAttachmentFile(file);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const client = requireSupabase();
  const attId = options.attachmentId ? toCloudUuid(options.attachmentId) : generateId();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${options.userId}/${options.workspaceId}/${attId}-${safeName}`;
  const extractedText = await extractSafeLocalText(file);

  const { error: uploadErr } = await client.storage.from(VAULT_BUCKET).upload(storagePath, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });

  if (uploadErr) {
    throw new Error(`Vault upload failed: ${uploadErr.message}`);
  }

  const { error: metaErr } = await client.from('attachments').insert({
    id: attId,
    workspace_id: options.workspaceId,
    owner_id: options.userId,
    item_id: options.itemId ? toCloudUuid(options.itemId) : null,
    name: file.name,
    mime_type: file.type || 'application/octet-stream',
    size_bytes: file.size,
    storage_bucket: VAULT_BUCKET,
    storage_path: storagePath,
    extracted_text: extractedText ?? null,
    ai_approved: Boolean(options.aiApproved),
  });

  if (metaErr) {
    await client.storage.from(VAULT_BUCKET).remove([storagePath]);
    throw new Error(`Attachment metadata failed: ${metaErr.message}`);
  }

  return {
    id: attId,
    itemId: options.itemId,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    dataUrl: '',
    storagePath,
    extractedText,
    aiApproved: Boolean(options.aiApproved),
    createdAt: Date.now(),
  };
}

export async function createVaultSignedUrl(storagePath: string, expiresInSeconds = 300): Promise<string | null> {
  if (!supabase || !storagePath) return null;
  const { data, error } = await supabase.storage.from(VAULT_BUCKET).createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function deleteVaultAttachment(id: string, storagePath?: string): Promise<void> {
  if (!storagePath) return;
  const client = requireSupabase();
  const {error} = await client.storage.from(VAULT_BUCKET).remove([storagePath]);
  if (error) throw error;
  await client.from('attachments').update({deleted_at:new Date().toISOString()})
    .eq('id',toCloudUuid(id)).eq('storage_path',storagePath).select('id').single().throwOnError();
}
