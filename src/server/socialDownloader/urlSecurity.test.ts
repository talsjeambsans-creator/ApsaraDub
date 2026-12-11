import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPrivateOrReservedIp,
  validateExternalUrlSyntax,
  assertSafeExternalUrl,
  clampByteRange,
  sanitizeAudioBitrate,
  sanitizeDownloadFormat,
  sanitizeQualityOption,
  setBoundedCache,
} from './urlSecurity.ts';

test('isPrivateOrReservedIp blocks loopback, metadata, RFC1918, and IPv6-mapped internal IPs', () => {
  const blocked = [
    '127.0.0.1',
    '127.0.1.1',
    '169.254.169.254',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
  ];

  for (const ip of blocked) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
  }

  const allowed = ['8.8.8.8', '1.1.1.1', '142.250.190.46', '2606:4700:4700::1111'];
  for (const ip of allowed) {
    assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be allowed`);
  }
});

test('validateExternalUrlSyntax blocks local hostnames, non-HTTP protocols, credentials, and obfuscated IPs', () => {
  const badUrls = [
    'file:///etc/passwd',
    'gopher://127.0.0.1:6379/_INFO',
    'javascript:alert(1)',
    'http://localhost:3000/api/health',
    'http://127.0.0.1:3000/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]:3000/',
    'http://[::ffff:127.0.0.1]/',
    'http://2130706433/', // decimal loopback
    'http://0x7f.0x0.0x0.0x1/', // hex loopback
    'http://metadata.google.internal/computeMetadata/v1/',
    'https://sub.internal/secret',
    'https://user:pass@www.tiktok.com/video/123',
  ];

  for (const bad of badUrls) {
    assert.throws(() => validateExternalUrlSyntax(bad), `Expected ${bad} to throw`);
  }

  const parsed = validateExternalUrlSyntax('https://www.tiktok.com/@stardustdrama_mx/video/7683292586500492565');
  assert.equal(parsed.hostname, 'www.tiktok.com');
});

test('assertSafeExternalUrl prevents DNS rebinding to internal IPs', async () => {
  await assert.rejects(
    () =>
      assertSafeExternalUrl('https://evil.rebind.example/media.mp4', async () => [
        { address: '169.254.169.254', family: 4 },
      ]),
    /prohibited internal IP/i
  );

  await assert.rejects(
    () =>
      assertSafeExternalUrl('https://dual.rebind.example/media.mp4', async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.5', family: 4 },
      ]),
    /prohibited internal IP/i
  );

  const ok = await assertSafeExternalUrl('https://p16-sign-sg.tiktokcdn.com/video.mp4', async () => [
    { address: '23.45.67.89', family: 4 },
  ]);
  assert.equal(ok.hostname, 'p16-sign-sg.tiktokcdn.com');
});

test('clampByteRange enforces valid range boundaries without negative lengths', () => {
  assert.deepEqual(clampByteRange('bytes=0-99', 1000), {
    valid: true,
    start: 0,
    end: 99,
    chunkLength: 100,
  });

  // Clamps end exceeding totalLength
  assert.deepEqual(clampByteRange('bytes=500-99999', 1000), {
    valid: true,
    start: 500,
    end: 999,
    chunkLength: 500,
  });

  // Suffix range
  assert.deepEqual(clampByteRange('bytes=-100', 1000), {
    valid: true,
    start: 900,
    end: 999,
    chunkLength: 100,
  });

  // Out-of-bounds / inverted ranges
  assert.deepEqual(clampByteRange('bytes=1500-2000', 1000), { valid: false });
  assert.deepEqual(clampByteRange('bytes=500-100', 1000), { valid: false });
  assert.deepEqual(clampByteRange('bytes=-', 1000), { valid: false });
});

test('sanitize helpers restrict audio bitrate, download format, and quality values', () => {
  assert.equal(sanitizeAudioBitrate('192k'), '192k');
  assert.equal(sanitizeAudioBitrate('999k -i /etc/passwd'), '320k');
  assert.equal(sanitizeDownloadFormat('MP3'), 'mp3');
  assert.equal(sanitizeDownloadFormat('exe'), 'mp4');
  assert.equal(sanitizeQualityOption('4K'), '4k');
  assert.equal(sanitizeQualityOption('../../etc'), '1080p');
});

test('setBoundedCache evicts oldest entry when full', () => {
  const cache = new Map<string, number>();
  setBoundedCache(cache, 'a', 1, 2);
  setBoundedCache(cache, 'b', 2, 2);
  setBoundedCache(cache, 'c', 3, 2);
  assert.equal(cache.has('a'), false);
  assert.equal(cache.get('b'), 2);
  assert.equal(cache.get('c'), 3);
});
