import { db, linkPreviewsTable, type LinkPreviewRow } from "@workspace/db";
import { eq } from "drizzle-orm";
import { lookup as dnsLookup } from "node:dns/promises";
import net from "node:net";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4000;
const MAX_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((p) => !Number.isFinite(p))) return true;
  const [a, b] = parts as [number, number, number, number];
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true; // link-local incl. AWS metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("ff")) return true; // multicast
  if (lower.startsWith("::ffff:")) {
    const v4 = lower.slice("::ffff:".length);
    if (net.isIP(v4) === 4) return isPrivateIpv4(v4);
  }
  return false;
}

async function isHostnameSafe(hostname: string): Promise<boolean> {
  if (!hostname) return false;
  const lc = hostname.toLowerCase();
  if (lc === "localhost" || lc.endsWith(".localhost") || lc.endsWith(".local") || lc.endsWith(".internal")) {
    return false;
  }
  if (net.isIP(lc)) {
    return net.isIP(lc) === 4 ? !isPrivateIpv4(lc) : !isPrivateIpv6(lc);
  }
  try {
    const addrs = await dnsLookup(hostname, { all: true, verbatim: true });
    if (addrs.length === 0) return false;
    for (const a of addrs) {
      if (a.family === 4 && isPrivateIpv4(a.address)) return false;
      if (a.family === 6 && isPrivateIpv6(a.address)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type LinkPreview = {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
};

export function extractFirstUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return null;
  let url = m[0].replace(/[)\].,!?;:]+$/, "");
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    // Skip image-only URLs (already shown inline as imageUrl)
    if (/\.(png|jpe?g|gif|webp|svg|bmp)(\?|$)/i.test(u.pathname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function pickMeta(html: string, names: string[]): string | null {
  for (const name of names) {
    // property="og:title" content="..." (either order)
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`,
      "i",
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`,
      "i",
    );
    const m = html.match(re1) ?? html.match(re2);
    if (m && m[1]) return decodeEntities(m[1]).trim();
  }
  return null;
}

function pickTitle(html: string): string | null {
  const og = pickMeta(html, ["og:title", "twitter:title"]);
  if (og) return og;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m && m[1] ? decodeEntities(m[1]).trim().slice(0, 200) : null;
}

function resolveUrl(base: string, ref: string | null): string | null {
  if (!ref) return null;
  try {
    return new URL(ref, base).toString();
  } catch {
    return null;
  }
}

async function safeFetch(initialUrl: string, signal: AbortSignal): Promise<Response | null> {
  let current = initialUrl;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(parsed.protocol)) return null;
    if (!(await isHostnameSafe(parsed.hostname))) return null;
    const res = await fetch(current, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: {
        "user-agent": "GroupChatBot/1.0 (+link-preview)",
        accept: "text/html,application/xhtml+xml",
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return null;
      try {
        current = new URL(loc, current).toString();
      } catch {
        return null;
      }
      continue;
    }
    return res;
  }
  return null;
}

async function fetchPreview(url: string): Promise<LinkPreview | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await safeFetch(url, controller.signal);
    if (!res || !res.ok) return null;
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("text/html") && !ct.includes("xhtml")) return null;
    const reader = res.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
        if (total >= MAX_BYTES) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
    }
    const buf = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      buf.set(c, off);
      off += c.length;
    }
    const html = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    const title = pickTitle(html);
    const description = pickMeta(html, ["og:description", "twitter:description", "description"]);
    const image = pickMeta(html, ["og:image", "twitter:image", "twitter:image:src"]);
    const siteName = pickMeta(html, ["og:site_name", "application-name"]);
    if (!title && !description && !image) return null;
    let resolvedImage = resolveUrl(url, image);
    if (resolvedImage) {
      try {
        const imgUrl = new URL(resolvedImage);
        if (!/^https?:$/.test(imgUrl.protocol)) resolvedImage = null;
        else if (!(await isHostnameSafe(imgUrl.hostname))) resolvedImage = null;
      } catch {
        resolvedImage = null;
      }
    }
    return {
      url,
      title: title ? title.slice(0, 200) : null,
      description: description ? description.slice(0, 400) : null,
      imageUrl: resolvedImage,
      siteName: siteName ? siteName.slice(0, 80) : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function rowToPreview(r: LinkPreviewRow): LinkPreview {
  return {
    url: r.url,
    title: r.title,
    description: r.description,
    imageUrl: r.imageUrl,
    siteName: r.siteName,
  };
}

export async function getLinkPreview(url: string): Promise<LinkPreview | null> {
  const [cached] = await db
    .select()
    .from(linkPreviewsTable)
    .where(eq(linkPreviewsTable.url, url));
  if (cached && Date.now() - cached.fetchedAt.getTime() < CACHE_TTL_MS) {
    if (!cached.title && !cached.description && !cached.imageUrl) return null;
    return rowToPreview(cached);
  }
  const preview = await fetchPreview(url);
  if (!preview) {
    // Cache negative result briefly so we don't hammer dead links
    await db
      .insert(linkPreviewsTable)
      .values({ url, title: null, description: null, imageUrl: null, siteName: null, fetchedAt: new Date() })
      .onConflictDoUpdate({
        target: linkPreviewsTable.url,
        set: { fetchedAt: new Date() },
      });
    return null;
  }
  await db
    .insert(linkPreviewsTable)
    .values({
      url: preview.url,
      title: preview.title,
      description: preview.description,
      imageUrl: preview.imageUrl,
      siteName: preview.siteName,
      fetchedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: linkPreviewsTable.url,
      set: {
        title: preview.title,
        description: preview.description,
        imageUrl: preview.imageUrl,
        siteName: preview.siteName,
        fetchedAt: new Date(),
      },
    });
  return preview;
}
