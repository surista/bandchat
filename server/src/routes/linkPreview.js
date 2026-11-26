import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import { rateLimit } from 'express-rate-limit';
import { fetch as undiciFetch, Agent } from 'undici';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

/**
 * Check if an IP address is private/reserved (IPv4 and IPv6).
 */
// Range checks rather than string prefixes: the old regexes missed
// IPv4-mapped IPv6 (::ffff:127.0.0.1 -- an AAAA record pointing there sailed
// through), the unspecified address, CGNAT, and most of fc00::/7.
const blockedRanges = new net.BlockList();
for (const [prefix, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blockedRanges.addSubnet(prefix, bits, 'ipv4');
for (const [prefix, bits] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
]) blockedRanges.addSubnet(prefix, bits, 'ipv6');

function isPrivateIP(ip) {
  const family = net.isIP(ip);
  if (family === 4) return blockedRanges.check(ip, 'ipv4');
  if (family === 6) {
    // Unwrap IPv4-mapped addresses (::ffff:a.b.c.d or ::ffff:hhhh:hhhh) and
    // judge the embedded IPv4 address.
    const mapped = ip.toLowerCase().match(/^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/);
    if (mapped) {
      const v4 = mapped[1] || (() => {
        const hi = parseInt(mapped[2], 16);
        const lo = parseInt(mapped[3], 16);
        return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
      })();
      return blockedRanges.check(v4, 'ipv4');
    }
    return blockedRanges.check(ip, 'ipv6');
  }
  return true; // not an IP at all -- refuse
}

/**
 * SSRF protection: validate URL and resolve DNS, returning the pinned IP.
 * Returns { blocked, resolvedIP, parsed } to prevent DNS rebinding (TOCTOU).
 */
async function validateAndResolveUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { blocked: true };
    }
    const hostname = parsed.hostname;
    // Block known private hostnames before DNS lookup
    if (hostname === 'localhost' || hostname === '0.0.0.0' || hostname === '::1' || hostname.endsWith('.local')) {
      return { blocked: true };
    }
    // Quick check for IP-literal hostnames
    if (/^10\./.test(hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
        /^192\.168\./.test(hostname) || /^169\.254\./.test(hostname) || /^127\./.test(hostname)) {
      return { blocked: true };
    }
    const { address } = await dns.lookup(hostname);
    if (isPrivateIP(address)) {
      return { blocked: true };
    }
    return { blocked: false, resolvedIP: address, parsed };
  } catch {
    return { blocked: true };
  }
}

/**
 * Re-resolve DNS and verify the IP hasn't changed (anti-rebinding check).
 * Returns true if the resolved IP is still safe, false if rebinding detected.
 */
async function verifyDnsNotRebound(hostname, originalIP) {
  try {
    const { address } = await dns.lookup(hostname);
    if (isPrivateIP(address)) return false;
    if (address !== originalIP) return false; // IP changed — possible rebinding
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds an undici Agent whose connections are pinned to a specific IP,
 * regardless of what the hostname re-resolves to. Without this, validating
 * an IP via dns.lookup() and then fetching by hostname is cosmetic: fetch()
 * performs its own independent DNS resolution when it opens the connection,
 * so a short-TTL DNS record can answer the validation check with a public IP
 * and the real connection with a private/internal one a moment later
 * (DNS rebinding). TLS SNI/certificate hostname checks still use the
 * original hostname — only the socket's destination address is pinned.
 */
function pinnedIpAgent(ip) {
  const family = ip.includes(':') ? 6 : 4;
  return new Agent({
    connect: {
      lookup: (_hostname, options, callback) => {
        if (options?.all) {
          callback(null, [{ address: ip, family }]);
        } else {
          callback(null, ip, family);
        }
      },
    },
  });
}

// In-memory LRU cache with 1h TTL and hard cap of 200 entries
const cache = new Map();
const CACHE_TTL = 60 * 60 * 1000; // 1 hour
const CACHE_MAX_SIZE = 200;

// Dedicated rate limiter for link preview
const linkPreviewLimiter = rateLimit({
  windowMs: 60000,
  max: 20,
  skip: process.env.NODE_ENV === 'test' ? () => true : undefined,
  keyGenerator: (req) => req.user?.id || req.ip,
  message: { error: 'Too many link preview requests, please try again later' },
});

function extractOgTag(html, property) {
  // Match both property="og:..." and name="og:..."
  const regex = new RegExp(
    `<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']` +
    `|<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    'i'
  );
  const match = html.match(regex);
  return match ? (match[1] || match[2] || '') : '';
}

function extractTitle(html) {
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return match ? match[1].trim() : '';
}

function extractFavicon(html, baseUrl) {
  const match = html.match(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']*)["']/i)
    || html.match(/<link[^>]*href=["']([^"']*)["'][^>]*rel=["'](?:shortcut )?icon["']/i);
  if (match) {
    try {
      return new URL(match[1], baseUrl).href;
    } catch {
      return null;
    }
  }
  // Default favicon
  try {
    return new URL('/favicon.ico', baseUrl).href;
  } catch {
    return null;
  }
}

router.get('/', authenticate, linkPreviewLimiter, async (req, res) => {
  const { url } = req.query;
  if (!url) {
    return res.status(400).json({ error: 'URL parameter required' });
  }

  // SSRF protection: validate URL and pin resolved IP to prevent DNS rebinding
  const urlValidation = await validateAndResolveUrl(url);
  if (urlValidation.blocked) {
    return res.status(400).json({ error: 'Invalid URL' });
  }

  // Check cache
  const cached = cache.get(url);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return res.json(cached.data);
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    // Follow redirects manually to validate each redirect target
    let currentUrl = url;
    let currentResolvedIP = urlValidation.resolvedIP;
    let response;
    const MAX_REDIRECTS = 3;

    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      // Connect to the validated/pinned IP rather than letting fetch()
      // re-resolve the hostname itself -- see pinnedIpAgent() above.
      response = await undiciFetch(currentUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'BandChat LinkPreview/1.0',
          'Accept': 'text/html',
        },
        redirect: 'manual',
        dispatcher: pinnedIpAgent(currentResolvedIP),
      });

      // Post-fetch DNS rebinding check: verify the IP hasn't changed to a private address
      const currentHostname = new URL(currentUrl).hostname;
      if (!await verifyDnsNotRebound(currentHostname, currentResolvedIP)) {
        clearTimeout(timeout);
        return res.status(400).json({ error: 'Invalid URL' });
      }

      // Check if it's a redirect (3xx status)
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          clearTimeout(timeout);
          return res.status(502).json({ error: 'Redirect without Location header' });
        }

        // Resolve relative redirect URLs
        const redirectUrl = new URL(location, currentUrl).href;

        // Validate redirect target against SSRF (also gets pinned IP for next fetch)
        const redirectValidation = await validateAndResolveUrl(redirectUrl);
        if (redirectValidation.blocked) {
          clearTimeout(timeout);
          return res.status(400).json({ error: 'Invalid redirect URL' });
        }

        if (i === MAX_REDIRECTS) {
          clearTimeout(timeout);
          return res.status(502).json({ error: 'Too many redirects' });
        }

        currentUrl = redirectUrl;
        currentResolvedIP = redirectValidation.resolvedIP;
        continue;
      }

      // Not a redirect, break out of loop
      break;
    }

    clearTimeout(timeout);

    if (!response.ok) {
      return res.status(502).json({ error: 'Failed to fetch URL' });
    }

    // Content-Length early check: reject responses > 500KB
    const contentLength = response.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > 500 * 1024) {
      return res.status(400).json({ error: 'Response too large' });
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      return res.status(400).json({ error: 'Not an HTML page' });
    }

    // Read only the first 50KB to avoid large payloads
    const reader = response.body.getReader();
    const chunks = [];
    let totalSize = 0;
    const maxSize = 50 * 1024;

    while (totalSize < maxSize) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      totalSize += value.length;
    }
    reader.cancel();

    const html = Buffer.concat(chunks).toString('utf-8');

    const ogTitle = extractOgTag(html, 'og:title');
    const ogDescription = extractOgTag(html, 'og:description');
    const ogImage = extractOgTag(html, 'og:image');
    const favicon = extractFavicon(html, currentUrl);
    const title = ogTitle || extractTitle(html);

    const data = {
      title: title || null,
      description: ogDescription || null,
      image: ogImage || null,
      favicon: favicon || null,
      url,
    };

    // LRU cache: enforce hard cap of 200 entries
    if (cache.size >= CACHE_MAX_SIZE) {
      // Delete the oldest entry (first key in the Map)
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }

    // Cache the result
    cache.set(url, { data, timestamp: Date.now() });

    res.json(data);
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(504).json({ error: 'Request timeout' });
    }
    console.error('Link preview error:', err.message);
    res.status(500).json({ error: 'Failed to fetch preview' });
  }
});

export default router;
