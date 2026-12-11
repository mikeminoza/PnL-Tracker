import type { User } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from './supabase';

/**
 * A person's profile: the name they go by and an optional photo. Both are kept in the account's user
 * metadata like the avatar's look, so they follow the person to every device; the photo's file sits
 * in the profile-photos storage bucket (supabase/migrations/20261211000000_profile_photos.sql).
 * Without a photo the app shows their avatar instead.
 */

const META_KEY = 'pnl_profile';
const BUCKET = 'profile-photos';
/** Photos are cropped square and stored at most this many pixels across. */
const PHOTO_SIZE = 512;
export const NAME_MAX = 40;

export interface Profile {
  /** The name they chose, or null to use the one from Google or their email. */
  name: string | null;
  /** Where the photo is stored in the bucket ("<user id>/<random id>.jpg"), or null for none. */
  photo: string | null;
}

/** Trims a typed name and squeezes its spaces; empty means "no name of my own". */
export function cleanProfileName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

/** The profile saved on the account, tidied: anything malformed reads as not set. */
export function profileOf(user: User | null | undefined): Profile {
  const v: unknown = user?.user_metadata?.[META_KEY];
  const saved = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const name = typeof saved.name === 'string' ? cleanProfileName(saved.name) : '';
  const photo = typeof saved.photo === 'string' && user && saved.photo.startsWith(`${user.id}/`) ? saved.photo : null;
  return { name: name || null, photo };
}

/** The name to show: their own, else Google's, else the part of their email before the @. */
export function displayName(user: User | null | undefined): string {
  return profileOf(user).name ?? fallbackName(user);
}

/** The name shown when they haven't chosen one: Google's, else the part of their email before the @. */
export function fallbackName(user: User | null | undefined): string {
  const meta = user?.user_metadata ?? {};
  const google = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : '';
  if (cleanProfileName(google)) return cleanProfileName(google);
  return user?.email?.split('@')[0] || 'Trader';
}

/** The photo's public address. */
export function photoUrl(path: string): string {
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

async function saveProfile(user: User, next: Profile) {
  const { error } = await supabase.auth.updateUser({ data: { [META_KEY]: next } });
  if (error) throw error;
}

/** Saves the name they go by. An empty name goes back to the one from Google or their email. */
export async function saveProfileName(user: User, raw: string) {
  const name = cleanProfileName(raw);
  await saveProfile(user, { ...profileOf(user), name: name || null });
}

/**
 * Lets them pick a photo, crops it square around the middle, shrinks it, uploads it and puts it on
 * their profile. Resolves false if they backed out of the picker. The photo it replaces is removed.
 */
export async function choosePhoto(user: User): Promise<boolean> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    // Phones offer a square crop first; whatever comes back is cropped square below anyway.
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (picked.canceled || !picked.assets[0]) return false;
  const { uri, width, height } = picked.assets[0];

  const bytes = await preparePhoto(uri, width, height);
  const path = `${user.id}/${Crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw error;

  const before = profileOf(user);
  try {
    await saveProfile(user, { ...before, photo: path });
  } catch (e) {
    void removeFiles([path]);
    throw e;
  }
  if (before.photo) void removeFiles([before.photo]);
  return true;
}

/** Takes the photo off their profile and deletes its file; the avatar shows again. */
export async function removePhoto(user: User) {
  const before = profileOf(user);
  if (!before.photo) return;
  await saveProfile(user, { ...before, photo: null });
  void removeFiles([before.photo]);
}

/** Deletes every profile photo file of theirs, e.g. before the account is deleted. Best effort. */
export async function removeAllPhotos(userId: string) {
  try {
    const { data } = await supabase.storage.from(BUCKET).list(userId, { limit: 100 });
    if (data && data.length > 0) await removeFiles(data.map((f) => `${userId}/${f.name}`));
  } catch {
    // Offline, or the bucket isn't set up: nothing to clean up that we can reach.
  }
}

async function removeFiles(paths: string[]) {
  try {
    await supabase.storage.from(BUCKET).remove(paths);
  } catch {
    // A leftover file only takes space; the profile no longer points at it.
  }
}

/** The middle square of the picture, at most PHOTO_SIZE across, as JPEG bytes. */
export async function preparePhoto(uri: string, width: number, height: number): Promise<Uint8Array> {
  const side = Math.min(width, height);
  const context = ImageManipulator.manipulate(uri);
  if (side > 0 && width !== height) {
    context.crop({ originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side });
  }
  // Without its size (some browsers), it's only kept from being larger than needed.
  if (side === 0) context.resize({ width: PHOTO_SIZE });
  else if (side > PHOTO_SIZE) context.resize({ width: PHOTO_SIZE, height: PHOTO_SIZE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: true });
  if (!saved.base64) throw new Error('The photo couldn’t be prepared.');
  return fromBase64(saved.base64);
}

function fromBase64(b64: string): Uint8Array {
  const text = atob(b64.replace(/^data:[^,]*,/, ''));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
