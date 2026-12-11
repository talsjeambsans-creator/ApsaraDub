import type { DramaChannel } from '../data/dramaChannels';

export type AvatarSlotKey =
  | 'youtube_shorts'
  | 'cn_anime'
  | 'cn_food'
  | 'latam_drama'
  | 'asia_romance'
  | 'royal_thriller';

export const CHANNEL_AVATAR_SLOT_BY_ID: Record<string, AvatarSlotKey> = {
  youtube_000_01_t_shorts: 'youtube_shorts',
  kuaishou_drama_official: 'cn_anime',
  kuaishou_xiaojuchang: 'cn_food',
  bilibili_shanzha_3546928642001147: 'cn_anime',
  bilibili_ziwen_8894411: 'cn_food',
  soledadelrio889: 'latam_drama',
  hongshengmediatv_id: 'asia_romance',
  hnrgtk188_ca: 'royal_thriller',
  plotflash_studio_mx: 'latam_drama',
  peachmochi_ca: 'latam_drama',
  zhihudramahub_vn: 'asia_romance',
  lovetale_clip_id: 'asia_romance',
  minidramahub_id_02: 'asia_romance',
  shinetheater_id: 'royal_thriller',
  miaoreel_id: 'asia_romance',
  'bell.yn.01': 'latam_drama',
  zhihudramahub_ca: 'royal_thriller',
  miaoreel_vn: 'asia_romance',
  cce1rthkk2: 'royal_thriller',
  mqhj_sa: 'royal_thriller',
  spark_shorts5: 'royal_thriller',
  mimpidrama: 'latam_drama',
  elitedramatales: 'royal_thriller',
  smwksc4: 'asia_romance'
};

export function normalizeAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/api/') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return '';
}

export function getChannelSlotKey(channel: Pick<DramaChannel, 'id' | 'category' | 'platform'>): AvatarSlotKey {
  const mapped = CHANNEL_AVATAR_SLOT_BY_ID[channel.id];
  if (mapped) return mapped;
  if (channel.platform === 'youtube' || channel.category === 'yt') return 'youtube_shorts';
  if (channel.platform === 'bilibili' || channel.category === 'cn') return 'cn_anime';
  if (channel.category === 'mx') return 'latam_drama';
  if (channel.category === 'id' || channel.category === 'vn') return 'asia_romance';
  return 'royal_thriller';
}

export function resolveChannelFallbackAvatar(
  channel: Pick<DramaChannel, 'id' | 'category' | 'platform'>,
  slotAssets: Record<AvatarSlotKey, string>
): string {
  const slot = getChannelSlotKey(channel);
  return slotAssets[slot] || slotAssets.royal_thriller;
}

export function resolveChannelProfileAvatar(
  channel: Pick<DramaChannel, 'id' | 'username' | 'handle' | 'category' | 'platform' | 'avatarUrl'>,
  slotAssets: Record<AvatarSlotKey, string>,
  liveAvatars?: Record<string, string>
): string {
  if (liveAvatars) {
    const cleanHandle = channel.handle.replace(/^@/, '').toLowerCase();
    const candidates = [
      liveAvatars[channel.id],
      liveAvatars[channel.username],
      liveAvatars[channel.username.toLowerCase()],
      liveAvatars[cleanHandle]
    ];
    for (const candidate of candidates) {
      const normalized = normalizeAvatarUrl(candidate);
      if (normalized) return normalized;
    }
  }

  const preset = normalizeAvatarUrl(channel.avatarUrl);
  if (preset) return preset;

  return resolveChannelFallbackAvatar(channel, slotAssets);
}

export function parseLiveAvatarsMap(rawJson: string | null): Record<string, string> {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const normalized = normalizeAvatarUrl(v);
      if (k && normalized) {
        out[k] = normalized;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function updateLiveAvatarsMap(
  current: Record<string, string>,
  key: string,
  rawAvatarUrl: string
): Record<string, string> {
  const normalizedKey = key.trim().replace(/^@/, '').toLowerCase();
  const normalizedUrl = normalizeAvatarUrl(rawAvatarUrl);
  if (!normalizedKey || !normalizedUrl) return current;
  return {
    ...current,
    [normalizedKey]: normalizedUrl
  };
}
