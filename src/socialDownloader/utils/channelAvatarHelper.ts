import type { DramaChannel } from '../data/dramaChannels';
import {
  AvatarSlotKey,
  parseLiveAvatarsMap,
  resolveChannelFallbackAvatar,
  resolveChannelProfileAvatar,
  updateLiveAvatarsMap
} from './channelAvatarLogic';

import avatarYoutubeShorts from '../../assets/images/avatar_youtube_shorts_1797017154899.jpg';
import avatarCnAnime from '../../assets/images/avatar_cn_anime_1797017155049.jpg';
import avatarCnFood from '../../assets/images/avatar_cn_food_1797017155862.jpg';
import avatarLatamDrama from '../../assets/images/avatar_latam_drama_1797017155530.jpg';
import avatarAsiaRomance from '../../assets/images/avatar_asia_romance_1797017155836.jpg';
import avatarRoyalThriller from '../../assets/images/avatar_royal_thriller_1797017157134.jpg';

const LIVE_AVATARS_STORAGE_KEY = 'svd_channel_live_avatars';
export const CHANNEL_AVATARS_UPDATED_EVENT = 'svd:channel-avatars-updated';

export const BUNDLED_AVATAR_SLOTS: Record<AvatarSlotKey, string> = {
  youtube_shorts: avatarYoutubeShorts,
  cn_anime: avatarCnAnime,
  cn_food: avatarCnFood,
  latam_drama: avatarLatamDrama,
  asia_romance: avatarAsiaRomance,
  royal_thriller: avatarRoyalThriller
};

export function getChannelFallbackAvatar(channel: DramaChannel): string {
  return resolveChannelFallbackAvatar(channel, BUNDLED_AVATAR_SLOTS);
}

export function getChannelProfileAvatar(
  channel: DramaChannel,
  liveAvatars?: Record<string, string>
): string {
  return resolveChannelProfileAvatar(channel, BUNDLED_AVATAR_SLOTS, liveAvatars);
}

export function getChannelSafePoster(channel: DramaChannel): string {
  if (channel.posterUrl && channel.posterUrl.trim()) {
    return channel.posterUrl;
  }
  return getChannelFallbackAvatar(channel);
}

export function loadLiveChannelAvatars(): Record<string, string> {
  try {
    return parseLiveAvatarsMap(localStorage.getItem(LIVE_AVATARS_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function saveLiveChannelAvatar(usernameOrId: string, avatarUrl: string): void {
  if (!usernameOrId || !avatarUrl) return;
  try {
    const current = loadLiveChannelAvatars();
    const next = updateLiveAvatarsMap(current, usernameOrId, avatarUrl);
    if (next !== current) {
      localStorage.setItem(LIVE_AVATARS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(CHANNEL_AVATARS_UPDATED_EVENT, { detail: next }));
    }
  } catch {
    // ignore storage errors
  }
}
