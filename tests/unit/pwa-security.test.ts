import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';

const ROOT_DIR = path.resolve(__dirname, '../..');

function readPngIhdr(filePath: string): {
  validSignature: boolean;
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
} {
  const buf = fs.readFileSync(filePath);
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const validSignature = buf.subarray(0, 8).equals(pngSig);
  const ihdrType = buf.subarray(12, 16).toString('ascii');
  if (ihdrType !== 'IHDR') {
    throw new Error(`Missing IHDR chunk in ${filePath}`);
  }
  return {
    validSignature,
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
  };
}

describe('PWA manifest, editorial PNG icons, network-only SW, vercel.json & .env.example', () => {
  it('exposes a valid standalone manifest with graphite theme and all required icons', () => {
    const data = manifest();
    expect(data.name).toBe('Cinemateca Pessoal');
    expect(data.short_name).toBe('Cinemateca');
    expect(data.description).toBe('Arquivo cinematográfico pessoal');
    expect(data.start_url).toBe('/');
    expect(data.display).toBe('standalone');
    expect(data.background_color).toBe('#141416');
    expect(data.theme_color).toBe('#141416');
    expect(data.lang).toBe('pt-BR');

    expect(data.icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-512-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ]);
  });

  it('has genuine, valid PNG icon files with exact dimensions', () => {
    const expectedIcons = [
      { rel: 'public/icons/icon-192.png', width: 192, height: 192 },
      { rel: 'public/icons/icon-512.png', width: 512, height: 512 },
      { rel: 'public/icons/icon-512-maskable.png', width: 512, height: 512 },
      { rel: 'public/apple-touch-icon.png', width: 180, height: 180 },
    ];

    for (const icon of expectedIcons) {
      const fullPath = path.join(ROOT_DIR, icon.rel);
      expect(fs.existsSync(fullPath)).toBe(true);
      const ihdr = readPngIhdr(fullPath);
      expect(ihdr.validSignature).toBe(true);
      expect(ihdr.width).toBe(icon.width);
      expect(ihdr.height).toBe(icon.height);
      expect(ihdr.bitDepth).toBe(8);
    }
  });

  it('configures public/sw.js as minimal network-only passthrough bypassing cross-origin requests with zero CacheStorage usage', () => {
    const swPath = path.join(ROOT_DIR, 'public/sw.js');
    const sw = fs.readFileSync(swPath, 'utf8');
    expect(sw).toContain("addEventListener('install'");
    expect(sw).toContain('skipWaiting()');
    expect(sw).toContain("addEventListener('activate'");
    expect(sw).toContain('clients.claim()');
    expect(sw).toContain("addEventListener('fetch'");
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain('event.respondWith(fetch(event.request))');
    const swCodeOnly = sw.replace(/\/\/.*$/gm, '');
    expect(swCodeOnly).not.toMatch(/\bcaches\s*\./);
    expect(swCodeOnly).not.toContain('CacheStorage');
    expect(swCodeOnly).not.toContain('cache.put');
    expect(swCodeOnly).not.toContain('cache.add');
  });

  it('defines strict security headers, CSP, and no-store on /api/(.*) in vercel.json', () => {
    const vercelPath = path.join(ROOT_DIR, 'vercel.json');
    const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8')) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };

    const globalRule = config.headers.find((h) => h.source === '/(.*)');
    const apiRule = config.headers.find((h) => h.source === '/api/(.*)');
    expect(globalRule).toBeDefined();
    expect(apiRule).toBeDefined();

    const globalHeaders = new Map(globalRule!.headers.map((h) => [h.key, h.value]));
    expect(globalHeaders.get('X-Content-Type-Options')).toBe('nosniff');
    expect(globalHeaders.get('X-Frame-Options')).toBe('DENY');
    expect(globalHeaders.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(globalHeaders.get('Permissions-Policy')).toContain('camera=()');
    expect(globalHeaders.get('Strict-Transport-Security')).toContain('max-age=63072000');

    const csp = globalHeaders.get('Content-Security-Policy') ?? '';
    const imgSrcDirective = csp
      .split(';')
      .map((d) => d.trim())
      .find((d) => d.startsWith('img-src '));
    expect(imgSrcDirective).toBe("img-src 'self' https: data: blob:");
    expect(imgSrcDirective).not.toContain('*');
    expect(imgSrcDirective).not.toContain('http:');
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");

    const apiHeaders = new Map(apiRule!.headers.map((h) => [h.key, h.value]));
    expect(apiHeaders.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate');
  });

  it('provides .env.example with DATABASE_URL, TMDB_API_KEY, and APP_PIN', () => {
    const envExample = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8');
    expect(envExample).toContain('DATABASE_URL=');
    expect(envExample).toContain('TMDB_API_KEY=');
    expect(envExample).toContain('APP_PIN=');
    expect(envExample).not.toContain('NEXT_PUBLIC_APP_PIN');
    expect(envExample).not.toContain('NEXT_PUBLIC_TMDB_API_KEY');
  });
});
