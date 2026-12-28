import { supabase } from '../lib/supabase';
import type { BotMethod, Setup, SetupDetectionOptions } from './setupDetector';

export interface SyncedBotSettings {
  botEnabled: boolean;
  interval: 'manual' | '15m' | '30m';
  focusMode: 'focus' | 'all';
  scanBaselineMs: number;
  lastScannedMs: number | null;
  creditsUsed: number;
  creditsDate: string;
  enabledMethods: BotMethod[];
  minConfluence: 3 | 4 | 5;
  newsClearConfirmed: boolean;
  withHtfBiasOnly: boolean;
  includeHigherTimeframeEntries: boolean;
  showZoneOverlay: boolean;
}

export interface BotSyncSnapshot {
  userId: string | null;
  setups: Setup[];
  settings: SyncedBotSettings | null;
  hasSettings: boolean;
  settingsError: string | null;
}

interface BotSignalRow {
  id: string;
  user_id: string;
  status: string;
  payload: Setup;
  updated_at: string;
}

const SIGNAL_SELECT = 'id,user_id,status,payload,updated_at';

export async function getBotSyncUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  return data.user?.id ?? null;
}

export async function loadBotSyncSnapshot(userId?: string | null): Promise<BotSyncSnapshot> {
  const currentUserId = userId === undefined ? await getBotSyncUserId() : userId;
  if (!currentUserId) return { userId: null, setups: [], settings: null, hasSettings: false, settingsError: null };

  const [signalsResult, settingsResult] = await Promise.all([
    supabase.from('bot_signals').select(SIGNAL_SELECT).eq('user_id', currentUserId),
    supabase.from('bot_settings').select('settings').eq('user_id', currentUserId).maybeSingle(),
  ]);
  if (signalsResult.error) throw signalsResult.error;
  const rows = signalsResult.data as BotSignalRow[] | null;
  return {
    userId: currentUserId,
    setups: (rows ?? [])
      .map(row => row.payload)
      .filter((setup): setup is Setup => Boolean(setup && typeof setup.id === 'string')),
    settings: settingsResult.error ? null : settingsResult.data?.settings as SyncedBotSettings | null ?? null,
    hasSettings: !settingsResult.error && Boolean(settingsResult.data),
    settingsError: settingsResult.error?.message ?? null,
  };
}

export async function upsertBotSignals(userId: string, setups: Setup[]): Promise<void> {
  if (!setups.length) return;
  const updatedAt = new Date().toISOString();
  const rows: BotSignalRow[] = setups.map(setup => ({
    id: setup.id,
    user_id: userId,
    status: setup.status,
    payload: setup,
    updated_at: updatedAt,
  }));
  const { error } = await supabase.from('bot_signals').upsert(rows, { onConflict: 'user_id,id' });
  if (error) throw error;
}

export async function deleteBotSignals(userId: string): Promise<void> {
  const { error } = await supabase.from('bot_signals').delete().eq('user_id', userId);
  if (error) throw error;
}

export async function upsertBotSettings(userId: string, settings: SyncedBotSettings): Promise<void> {
  const { error } = await supabase.from('bot_settings').upsert({
    user_id: userId,
    settings,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export function subscribeToBotSync(
  userId: string,
  onSignalsChange: () => void,
  onSettingsChange: () => void,
  onSubscriptionError: () => void,
): () => void {
  const channel = supabase
    .channel(`bot-sync:${userId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'bot_signals',
      filter: `user_id=eq.${userId}`,
    }, onSignalsChange)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'bot_settings',
      filter: `user_id=eq.${userId}`,
    }, onSettingsChange)
    .subscribe(status => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') onSubscriptionError();
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function isBotMethod(value: unknown): value is BotMethod {
  return typeof value === 'string' &&
    ['FVG', 'IFVG', 'MSNR', 'SBR/RBS', 'BOS/CHoCH', 'QM'].includes(value);
}

export function normalizeSyncedBotSettings(
  value: Partial<SyncedBotSettings> | null | undefined,
  fallback: SyncedBotSettings,
): SyncedBotSettings {
  const minConfluence = value?.minConfluence;
  const interval = value?.interval;
  const focusMode = value?.focusMode;
  const enabledMethods = value?.enabledMethods;
  return {
    botEnabled: typeof value?.botEnabled === 'boolean' ? value.botEnabled : fallback.botEnabled,
    interval: interval === 'manual' || interval === '30m' ? interval : interval === '15m' ? '15m' : fallback.interval,
    focusMode: focusMode === 'all' ? 'all' : focusMode === 'focus' ? 'focus' : fallback.focusMode,
    scanBaselineMs: typeof value?.scanBaselineMs === 'number' ? value.scanBaselineMs : fallback.scanBaselineMs,
    lastScannedMs: typeof value?.lastScannedMs === 'number' ? value.lastScannedMs : fallback.lastScannedMs,
    creditsUsed: typeof value?.creditsUsed === 'number' ? value.creditsUsed : fallback.creditsUsed,
    creditsDate: typeof value?.creditsDate === 'string' ? value.creditsDate : fallback.creditsDate,
    enabledMethods: Array.isArray(enabledMethods) ? enabledMethods.filter(isBotMethod) : fallback.enabledMethods,
    minConfluence: minConfluence === 3 || minConfluence === 5 || minConfluence === 4 ? minConfluence : fallback.minConfluence,
    newsClearConfirmed: typeof value?.newsClearConfirmed === 'boolean' ? value.newsClearConfirmed : fallback.newsClearConfirmed,
    withHtfBiasOnly: typeof value?.withHtfBiasOnly === 'boolean' ? value.withHtfBiasOnly : fallback.withHtfBiasOnly,
    includeHigherTimeframeEntries: typeof value?.includeHigherTimeframeEntries === 'boolean'
      ? value.includeHigherTimeframeEntries
      : fallback.includeHigherTimeframeEntries,
    showZoneOverlay: typeof value?.showZoneOverlay === 'boolean'
      ? value.showZoneOverlay
      : fallback.showZoneOverlay,
  };
}

export function toSyncedBotSettings(
  bot: { enabled: boolean; interval: 'manual' | '15m' | '30m'; scanBaselineMs: number; lastScannedAt: number | null; creditsToday: number; creditsDate: string },
  filters: Pick<SetupDetectionOptions, 'enabledMethods' | 'minConfluence' | 'newsClearConfirmed'> &
    Pick<SyncedBotSettings, 'withHtfBiasOnly' | 'includeHigherTimeframeEntries' | 'focusMode' | 'showZoneOverlay'>,
): SyncedBotSettings {
  return {
    botEnabled: bot.enabled,
    interval: bot.interval,
    focusMode: filters.focusMode,
    scanBaselineMs: bot.scanBaselineMs,
    lastScannedMs: bot.lastScannedAt,
    creditsUsed: bot.creditsToday,
    creditsDate: bot.creditsDate,
    enabledMethods: filters.enabledMethods ?? [],
    minConfluence: filters.minConfluence ?? 4,
    newsClearConfirmed: filters.newsClearConfirmed ?? false,
    withHtfBiasOnly: filters.withHtfBiasOnly,
    includeHigherTimeframeEntries: filters.includeHigherTimeframeEntries,
    showZoneOverlay: filters.showZoneOverlay,
  };
}
