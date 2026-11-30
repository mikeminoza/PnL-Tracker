import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { EA_FILE_NAME } from './mt5-ea';
import { supabase } from './supabase';

/**
 * Sync keys let the MT5 EA add trades to one person's account without their
 * password. Only a SHA-256 hash is stored, so a key is shown once, when it's
 * created; after that it can only be revoked and replaced.
 */
export interface SyncKey {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

export async function createSyncKey(label = 'MetaTrader 5'): Promise<string> {
  const key = `pnl_${toHex(Crypto.getRandomBytes(24))}`;
  const keyHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, key);
  const { error } = await supabase.from('sync_keys').insert({ key_hash: keyHash.toLowerCase(), label });
  if (error) throw error;
  return key;
}

export async function listSyncKeys(): Promise<SyncKey[]> {
  const { data, error } = await supabase
    .from('sync_keys')
    .select('id, label, created_at, last_used_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.id, label: r.label, createdAt: r.created_at, lastUsedAt: r.last_used_at }));
}

export async function revokeSyncKey(id: string) {
  const { error } = await supabase.from('sync_keys').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Hands the EA file to the person: a normal download on the web, the share
 * sheet on a phone (save to Files, AirDrop, email it to the computer…).
 */
export async function saveEaFile(content: string): Promise<'downloaded' | 'shared'> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = EA_FILE_NAME;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  }
  const file = new File(Paths.cache, EA_FILE_NAME);
  if (file.exists) file.delete();
  file.create();
  await file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: 'Save or send the MT5 EA' });
  return 'shared';
}
