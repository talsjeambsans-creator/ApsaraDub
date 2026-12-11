import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AvatarSlotKey,
  normalizeAvatarUrl,
  resolveChannelFallbackAvatar,
  resolveChannelProfileAvatar,
  parseLiveAvatarsMap,
  updateLiveAvatarsMap
} from './channelAvatarLogic';

const MOCK_SLOTS: Record<AvatarSlotKey, string> = {
  youtube_shorts: '/assets/yt.jpg',
  cn_anime: '/assets/anime.jpg',
  cn_food: '/assets/food.jpg',
  latam_drama: '/assets/latam.jpg',
  asia_romance: '/assets/asia.jpg',
  royal_thriller: '/assets/royal.jpg'
};

test('normalizeAvatarUrl allows safe http/https/local/proxy image URLs and rejects invalid schemes', () => {
  assert.equal(normalizeAvatarUrl('https://cdn.example.com/a.jpg'), 'https://cdn.example.com/a.jpg');
  assert.equal(normalizeAvatarUrl('/api/proxy-media?url=abc'), '/api/proxy-media?url=abc');
  assert.equal(normalizeAvatarUrl('/assets/avatar.jpg'), '/assets/avatar.jpg');
  assert.equal(normalizeAvatarUrl('javascript:alert(1)'), '');
  assert.equal(normalizeAvatarUrl('   '), '');
  assert.equal(normalizeAvatarUrl(null), '');
});

test('resolveChannelProfileAvatar prioritizes live scanned avatars, then preset avatarUrl, then bundled slot', () => {
  const biliChannel = {
    id: 'bilibili_shanzha_3546928642001147',
    username: '3546928642001147',
    handle: '@山楂动漫',
    category: 'cn' as const,
    platform: 'bilibili' as const,
    avatarUrl: '/api/proxy-media?url=https%3A%2F%2Fi2.hdslb.com%2Fbfs%2Fface%2F58cab.jpg'
  };

  assert.equal(
    resolveChannelProfileAvatar(biliChannel, MOCK_SLOTS),
    '/api/proxy-media?url=https%3A%2F%2Fi2.hdslb.com%2Fbfs%2Fface%2F58cab.jpg'
  );

  assert.equal(
    resolveChannelProfileAvatar(biliChannel, MOCK_SLOTS, {
      '3546928642001147': 'https://cdn.example.com/live-avatar.jpg'
    }),
    'https://cdn.example.com/live-avatar.jpg'
  );

  const tikTokChannel = {
    id: 'zhihudramahub_vn',
    username: 'zhihudramahub_vn',
    handle: '@zhihudramahub_vn',
    category: 'vn' as const,
    platform: 'tiktok' as const
  };
  assert.equal(resolveChannelProfileAvatar(tikTokChannel, MOCK_SLOTS), '/assets/asia.jpg');
  assert.equal(resolveChannelFallbackAvatar(tikTokChannel, MOCK_SLOTS), '/assets/asia.jpg');
});

test('parseLiveAvatarsMap and updateLiveAvatarsMap safely filter invalid entries', () => {
  const parsed = parseLiveAvatarsMap(
    JSON.stringify({
      soledadelrio889: 'https://cdn.example.com/soledad.jpg',
      bad: 'javascript:evil()'
    })
  );
  assert.deepEqual(parsed, { soledadelrio889: 'https://cdn.example.com/soledad.jpg' });

  const updated = updateLiveAvatarsMap(parsed, '@HNRGTK188_CA', '/api/proxy-media?url=test');
  assert.equal(updated['hnrgtk188_ca'], '/api/proxy-media?url=test');
});
