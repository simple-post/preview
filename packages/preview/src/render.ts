import { previewI18n, type PreviewI18n } from "./i18n";
import { musicIcon } from "./icons";
import { emptyMedia, mediaAsset, platformMedia, initializeMedia } from "./media";
import { previewStyles } from "./styles";
import type { PostPreviewData, PreviewAccount, PreviewEmbeddedPost, PreviewMedia, PreviewPlatform, PreviewTheme, PreviewThreadItem } from "./types";
import { escapeHtml as h, normalizePreviewPlatform, normalizePreviewTitle, safeUrl } from "./utils";

export const POST_PREVIEW_RUNTIME_EVENT = "simple-post-preview:runtime-update";
const runtimeKey = Symbol.for("@simple-post/preview/runtime");

interface PostPreviewRuntime {
  render(target: HTMLElement | ShadowRoot, data: PostPreviewData): void;
}

interface NormalizedPreviewData {
  i18n: PreviewI18n;
  platform?: PreviewPlatform;
  theme: PreviewTheme;
  xMediaLayout: "carousel" | "grid";
  account: PreviewAccount;
  message: string;
  media: PreviewMedia[];
  options: Record<string, unknown>;
  thread: PreviewThreadItem[];
  replyTo: PreviewEmbeddedPost[];
  quote?: PreviewEmbeddedPost;
  /** Set for already published posts, which show real ages instead of draft placeholders. */
  published?: Date;
  previewDate: Date;
}

function validDate(value: Date | string | number | undefined): Date | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function embeddedPost(value: unknown): value is PreviewEmbeddedPost {
  return typeof value === "object" && value !== null && typeof (value as PreviewEmbeddedPost).account === "object" && (value as PreviewEmbeddedPost).account !== null;
}

function normalizeData(data: PostPreviewData): NormalizedPreviewData {
  const published = validDate(data.publishedAt);
  const date = published ?? new Date(data.previewDate ?? Date.now());
  const replyTo = Array.isArray(data.replyTo) ? data.replyTo : data.replyTo ? [data.replyTo] : [];
  return {
    i18n: previewI18n(data.locale),
    platform: normalizePreviewPlatform(data.platform || data.account.platform),
    theme: data.theme === "light" ? "light" : "dark",
    xMediaLayout: data.xMediaLayout === "grid" ? "grid" : "carousel",
    account: data.account,
    message: data.message || "",
    media: Array.isArray(data.media) ? data.media : [],
    options: data.options || {},
    thread: Array.isArray(data.thread) ? data.thread : [],
    replyTo: replyTo.filter(embeddedPost),
    quote: embeddedPost(data.quote) ? data.quote : undefined,
    published,
    previewDate: Number.isNaN(date.getTime()) ? new Date() : date,
  };
}

function accountName(account: PreviewAccount, i18n: PreviewI18n): string {
  return account.displayName || account.username || i18n.t("account");
}

function accountHandle(account: PreviewAccount): string {
  const value = account.username || account.displayName || "youraccount";
  return `@${value.replace(/^@/, "").replaceAll(/\s+/g, "").toLowerCase()}`;
}

function avatar(account: PreviewAccount, modifier = "", i18n: PreviewI18n): string {
  const image = safeUrl(account.profilePicture);
  const fallback = accountName(account, i18n).match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() || "S";
  return `<span class="sp-avatar ${modifier}">${image ? `<img src="${h(image)}" alt="" />` : h(fallback)}</span>`;
}

function optionString(options: Record<string, unknown>, key: string): string | undefined {
  const value = options[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function firstLine(value: string, fallback: string): string {
  return value.split("\n").map((line) => line.trim()).find(Boolean) || fallback;
}

function formatXTimestamp(date: Date, locale: string): string {
  const time = new Intl.DateTimeFormat(locale === "en" ? "en-US" : locale, { hour: "numeric", minute: "2-digit" }).format(date);
  const day = new Intl.DateTimeFormat(locale === "en" ? "en-US" : locale, { day: "numeric", month: "short", year: "numeric" }).format(date);
  return `${time} · ${day}`;
}

function formatCompactTimestamp(date: Date, locale: string): string {
  const time = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, { hour: "2-digit", minute: "2-digit" }).format(date);
  const day = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, { day: "numeric", month: "short", year: "numeric" }).format(date);
  return `${time} · ${day}`;
}

const AGE_UNITS = [["second", 60], ["minute", 60], ["hour", 24], ["day", 7]] as const;

/** Compact feed age such as "5m", "3h" or "2d"; older posts show a short date. */
function relativeAge(date: Date, i18n: PreviewI18n): string {
  const now = Date.now();
  let value = Math.max(0, (now - date.getTime()) / 1000);
  for (const [unit, size] of AGE_UNITS) {
    if (value < size) return new Intl.NumberFormat(i18n.locale, { style: "unit", unit, unitDisplay: "narrow" }).format(Math.floor(value));
    value /= size;
  }
  const sameYear = new Date(now).getFullYear() === date.getFullYear();
  return new Intl.DateTimeFormat(i18n.locale === "en" ? "en-US" : i18n.locale, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" as const }) }).format(date);
}

function postAge(data: NormalizedPreviewData): string {
  return data.published ? relativeAge(data.published, data.i18n) : data.i18n.minuteAgo;
}

function embeddedAge(post: PreviewEmbeddedPost, i18n: PreviewI18n): string {
  const date = validDate(post.publishedAt);
  return date ? relativeAge(date, i18n) : "";
}

function replyingTo(data: NormalizedPreviewData): string {
  const parent = data.replyTo[data.replyTo.length - 1];
  if (!parent) return "";
  const template = h(data.i18n.t("replyingTo"));
  return `<p class="sp-replying">${template.replace("{account}", `<span class="sp-link">${h(accountHandle(parent.account))}</span>`)}</p>`;
}

/** Embedded quote, repost-with-comment or share card. Quotes never nest further. */
function quoteCard(post: PreviewEmbeddedPost | undefined, platform: PreviewPlatform, i18n: PreviewI18n): string {
  if (!post) return "";
  if (post.unavailable) return `<div class="sp-quote sp-quote--${platform} sp-quote--unavailable" role="note">${h(i18n.t("postUnavailable"))}</div>`;
  const age = embeddedAge(post, i18n);
  const head = `<div class="sp-row sp-embed-head">${avatar(post.account, "sp-avatar--20", i18n)}<p class="sp-truncate"><b>${h(accountName(post.account, i18n))}</b><span class="sp-muted">${h(accountHandle(post.account))}${age ? ` · ${h(age)}` : ""}</span></p></div>`;
  const copy = post.message ? `<p dir="auto" class="sp-copy sp-quote-copy">${h(post.message)}</p>` : "";
  const media = platformMedia(Array.isArray(post.media) ? post.media : [], platform, "sp-quote-media", "grid", i18n);
  return `<div class="sp-quote sp-quote--${platform}" role="group" aria-label="${h(i18n.t("quotedPost"))}">${head}${copy}${media}</div>`;
}

/** Reply ancestors joined to the focal post by a conversation line, as on X and Bluesky. */
function parentRows(data: NormalizedPreviewData, platform: "x" | "bluesky"): string {
  if (!data.replyTo.length) return "";
  const rows = data.replyTo.map((post) => {
    const age = embeddedAge(post, data.i18n);
    const body = post.unavailable
      ? `<p class="sp-muted sp-parent-copy">${h(data.i18n.t("postUnavailable"))}</p>`
      : `${post.message ? `<p dir="auto" class="sp-copy sp-parent-copy">${h(post.message)}</p>` : ""}${platformMedia(Array.isArray(post.media) ? post.media : [], platform, "sp-parent-media", data.xMediaLayout, data.i18n)}${quoteCard(post.quote, platform, data.i18n)}`;
    return `<div class="sp-parent"><div class="sp-parent-rail">${avatar(post.account, "", data.i18n)}<span class="sp-parent-line"></span></div><div class="sp-parent-body"><p class="sp-inline-meta sp-truncate"><b>${h(accountName(post.account, data.i18n))}</b><span class="sp-muted">${h(accountHandle(post.account))}${age ? ` · ${h(age)}` : ""}</span></p>${body}</div></div>`;
  });
  return `<div class="sp-parents sp-${platform}-parents">${rows.join("")}</div>`;
}

/** Facebook and LinkedIn have no reply posts; show the direct parent as context above the post. */
function contextCard(data: NormalizedPreviewData, platform: PreviewPlatform): string {
  const parent = data.replyTo[data.replyTo.length - 1];
  if (!parent) return "";
  return `<div class="sp-context">${replyingTo(data)}${quoteCard(parent, platform, data.i18n)}</div>`;
}

function xPreview(data: NormalizedPreviewData): string {
  const { account, message, media, previewDate } = data;
  const mediaHtml = platformMedia(media, "x", "sp-x-media", data.xMediaLayout, data.i18n);
  const thread = data.thread.map((item) => `<div class="sp-x-thread"><div class="sp-row">${avatar(account, "", data.i18n)}<div class="sp-grow"><p class="sp-inline-meta sp-truncate"><b>${h(accountName(account, data.i18n))}</b><span class="sp-muted">${h(accountHandle(account))} · ${h(postAge(data))}</span></p><p dir="auto" class="sp-copy sp-x-thread-copy">${h(item.message)}</p>${platformMedia(item.media || [], "x", "sp-x-media", data.xMediaLayout, data.i18n)}</div></div></div>`).join("");
  return `<div class="sp-root sp-x">${parentRows(data, "x")}<div class="sp-x-main${data.replyTo.length ? " sp-x-main--reply" : ""}"><div class="sp-row sp-x-head">${avatar(account, "sp-avatar--48", data.i18n)}<div class="sp-grow"><p class="sp-x-name sp-truncate">${h(accountName(account, data.i18n))}</p><p class="sp-x-handle sp-truncate">${h(accountHandle(account))}</p></div></div>${replyingTo(data)}<p dir="auto" class="sp-copy sp-x-copy">${message ? h(message) : `<span class="sp-muted">${h(data.i18n.t("postPlaceholder"))}</span>`}</p>${mediaHtml}${quoteCard(data.quote, "x", data.i18n)}<p class="sp-x-time">${h(formatXTimestamp(previewDate, data.i18n.locale))}</p></div>${thread}</div>`;
}

function instagramPreview(data: NormalizedPreviewData): string {
  const { account, message, media } = data;
  const first = media[0];
  return `<div class="sp-root sp-instagram"><div class="sp-row sp-instagram-head">${avatar(account, "sp-avatar--32", data.i18n)}<div class="sp-truncate">${h(accountHandle(account).slice(1))}</div></div><div class="sp-media--natural">${first ? platformMedia(media, "instagram", "", "carousel", data.i18n) : `<div class="sp-instagram-blank">${emptyMedia(data.i18n.t("addPhotoVideo"))}</div>`}</div><p dir="auto" class="sp-copy sp-instagram-copy"><b>${h(accountHandle(account).slice(1))}</b>${message ? h(message) : `<span class="sp-muted">${h(data.i18n.t("captionPlaceholder"))}</span>`}</p></div>`;
}

function facebookPreview(data: NormalizedPreviewData): string {
  const { account, message, media } = data;
  return `<div class="sp-root sp-facebook">${contextCard(data, "facebook")}<div class="sp-row sp-facebook-head">${avatar(account, "", data.i18n)}<div class="sp-grow"><p class="sp-facebook-name sp-truncate">${h(accountName(account, data.i18n))}</p><p class="sp-facebook-meta">${h(data.published ? postAge(data) : data.i18n.t("justNowPublic"))}</p></div></div><p dir="auto" class="sp-copy sp-facebook-copy">${message ? h(message) : `<span class="sp-muted">${h(data.i18n.t("postPlaceholder"))}</span>`}</p>${platformMedia(media, "facebook", "", "carousel", data.i18n)}${quoteCard(data.quote, "facebook", data.i18n)}</div>`;
}

function tiktokPreview(data: NormalizedPreviewData): string {
  const { account, media, options } = data;
  const caption = optionString(options, "title") || data.message || data.i18n.t("captionPlaceholder");
  return `<div class="sp-root sp-tiktok">${media[0] ? platformMedia(media, "tiktok", "sp-tiktok-media", "carousel", data.i18n) : `<div class="sp-tiktok-fallback"></div>`}<div class="sp-tiktok-shade"></div><div class="sp-avatar sp-tiktok-avatar">${safeUrl(account.profilePicture) ? `<img src="${h(safeUrl(account.profilePicture))}" alt="" />` : h(accountName(account, data.i18n)[0] || "S")}</div><div class="sp-tiktok-copy"><p class="sp-handle">${h(accountHandle(account))}</p><p dir="auto" class="sp-copy sp-caption">${h(caption)}</p><p class="sp-sound">${musicIcon} ${h(data.i18n.t("originalSound", { account: accountHandle(account).slice(1) }))}</p></div></div>`;
}

function youtubePreview(data: NormalizedPreviewData): string {
  const { account, media, options } = data;
  const title = optionString(options, "title") || firstLine(data.message, data.i18n.t("videoTitle"));
  const description = optionString(options, "description") || data.message;
  return `<div class="sp-root sp-youtube">${media[0] ? mediaAsset(media[0], true, true, data.i18n) : `<div class="sp-youtube-empty">${emptyMedia(data.i18n.t("addVideo"))}</div>`}<div class="sp-youtube-info"><p class="sp-youtube-title">${h(title)}</p><p class="sp-youtube-meta">${h(data.published ? postAge(data) : data.i18n.t("justNow"))}</p><div class="sp-row sp-youtube-channel">${avatar(account, "sp-avatar--36", data.i18n)}<div class="sp-grow"><p class="sp-truncate" style="font-size:12px;font-weight:600">${h(accountName(account, data.i18n))}</p><p class="sp-youtube-meta">${h(accountHandle(account))}</p></div></div>${description && description !== title ? `<p dir="auto" class="sp-copy sp-youtube-description">${h(description)}</p>` : ""}</div></div>`;
}

function telegramReference(post: PreviewEmbeddedPost | undefined, i18n: PreviewI18n): string {
  if (!post) return "";
  const summary = post.unavailable ? i18n.t("postUnavailable") : firstLine(post.message || "", post.media?.length ? i18n.t("postMedia") : "");
  return `<div class="sp-bubble-ref"><b class="sp-truncate">${h(accountName(post.account, i18n))}</b><span class="sp-truncate">${h(summary)}</span></div>`;
}

function telegramPreview(data: NormalizedPreviewData): string {
  const items = [{ message: data.message, media: data.media }, ...data.thread.map((item) => ({ message: item.message, media: item.media || [] }))];
  const reference = telegramReference(data.replyTo[data.replyTo.length - 1], data.i18n) + telegramReference(data.quote, data.i18n);
  return `<div class="sp-root sp-telegram">${items.map((item, index) => `<div class="sp-bubble">${index === 0 ? reference : ""}${item.media.length ? platformMedia(item.media, "telegram", "sp-bubble-media", "carousel", data.i18n) : ""}<div class="sp-bubble-copy"><p dir="auto" class="sp-copy">${item.message ? h(item.message) : `<span class="sp-muted">${h(data.i18n.t("messagePlaceholder"))}</span>`}</p><p class="sp-bubble-time">${h(new Intl.DateTimeFormat(data.i18n.locale, { hour: "2-digit", minute: "2-digit" }).format(data.previewDate))}</p></div></div>`).join("")}</div>`;
}

function blueskyPreview(data: NormalizedPreviewData): string {
  const items = [{ message: data.message, media: data.media }, ...data.thread.map((item) => ({ message: item.message, media: item.media || [] }))];
  return `<div class="sp-root sp-bluesky">${parentRows(data, "bluesky")}${items.map((item, index) => `<div class="sp-bluesky-post${index === 0 && data.replyTo.length ? " sp-bluesky-post--reply" : ""}"><div class="sp-row sp-bluesky-head">${avatar(data.account, "", data.i18n)}<div class="sp-grow"><p class="sp-bluesky-name sp-truncate">${h(accountName(data.account, data.i18n))}</p><p class="sp-bluesky-handle sp-truncate">${h(accountHandle(data.account))}</p></div></div>${index === 0 ? replyingTo(data) : ""}<p dir="auto" class="sp-copy sp-bluesky-copy">${item.message ? h(item.message) : `<span class="sp-muted">${h(data.i18n.t("postPlaceholder"))}</span>`}</p>${platformMedia(item.media, "bluesky", "sp-bluesky-media", "carousel", data.i18n)}${index === 0 ? quoteCard(data.quote, "bluesky", data.i18n) : ""}<p class="sp-bluesky-time">${h(formatCompactTimestamp(data.previewDate, data.i18n.locale))}</p></div>`).join("")}</div>`;
}

function threadsPreview(data: NormalizedPreviewData): string {
  interface ThreadsItem { account: PreviewAccount; message: string; media: PreviewMedia[]; age: string; quote?: PreviewEmbeddedPost; unavailable?: boolean; placeholder: boolean }
  const parents: ThreadsItem[] = data.replyTo.map((post) => ({ account: post.account, message: post.message || "", media: Array.isArray(post.media) ? post.media : [], age: embeddedAge(post, data.i18n), quote: post.quote, unavailable: post.unavailable, placeholder: false }));
  const own: ThreadsItem[] = [{ message: data.message, media: data.media, quote: data.quote }, ...data.thread.map((item) => ({ message: item.message, media: item.media || [] }))].map((item) => ({ ...item, account: data.account, age: postAge(data), placeholder: true }));
  const items = [...parents, ...own];
  return `<div class="sp-root sp-threads">${items.map((item, index) => `<div class="sp-thread-item"><div class="sp-row sp-thread-row"><div class="sp-thread-avatar">${avatar(item.account, "", data.i18n)}${index < items.length - 1 ? `<span class="sp-thread-line"></span>` : ""}</div><div class="sp-grow"><p class="sp-thread-meta"><b>${h(accountHandle(item.account).slice(1))}</b><span class="sp-thread-age">${h(item.age)}</span></p>${item.unavailable ? `<p class="sp-copy sp-thread-copy sp-muted">${h(data.i18n.t("postUnavailable"))}</p>` : `<p dir="auto" class="sp-copy sp-thread-copy">${item.message ? h(item.message) : item.placeholder ? `<span class="sp-muted">${h(data.i18n.t("startThread"))}</span>` : ""}</p>${platformMedia(item.media, "threads", "sp-thread-media", "carousel", data.i18n)}${quoteCard(item.quote, "threads", data.i18n)}`}</div></div></div>`).join("")}</div>`;
}

function linkedinPreview(data: NormalizedPreviewData): string {
  const { account, message, media } = data;
  return `<div class="sp-root sp-linkedin">${contextCard(data, "linkedin")}<div class="sp-row sp-linkedin-head">${avatar(account, "", data.i18n)}<div class="sp-grow"><p class="sp-linkedin-name sp-truncate">${h(accountName(account, data.i18n))} <span class="sp-muted" style="font-weight:400">• ${h(data.i18n.t("thirdConnection"))}</span></p><p class="sp-linkedin-meta">${h(postAge(data))} •</p></div><span class="sp-follow">${h(data.i18n.t("follow"))}</span></div><p dir="auto" class="sp-copy sp-linkedin-copy">${message ? h(message) : `<span class="sp-muted">${h(data.i18n.t("postPlaceholder"))}</span>`}</p>${platformMedia(media, "linkedin", "", "carousel", data.i18n)}${quoteCard(data.quote, "linkedin", data.i18n)}</div>`;
}

function pinterestPreview(data: NormalizedPreviewData): string {
  const title = optionString(data.options, "title") || firstLine(data.message, data.i18n.t("pinTitle"));
  const description = optionString(data.options, "description") || data.message || data.i18n.t("descriptionPlaceholder");
  return `<div class="sp-root sp-pinterest"><div class="sp-pin-media">${data.media[0] ? platformMedia(data.media, "pinterest", "", "carousel", data.i18n) : `<div class="sp-pin-empty">${emptyMedia(data.i18n.t("addPinMedia"))}</div>`}</div><div class="sp-pin-info"><p class="sp-pin-title">${h(title)}</p><p class="sp-pin-description">${h(description)}</p><div class="sp-row sp-pin-account">${avatar(data.account, "sp-avatar--32", data.i18n)}<p class="sp-truncate">${h(accountName(data.account, data.i18n))}</p></div></div></div>`;
}

function foremPreview(data: NormalizedPreviewData): string {
  const title = normalizePreviewTitle(optionString(data.options, "title") || data.message, data.i18n.t("articleTitle"));
  const tags = Array.isArray(data.options.tags) ? data.options.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 4) : [];
  return `<div class="sp-root sp-forem">${data.media[0] ? `<div class="sp-forem-cover">${mediaAsset(data.media[0], false, true, data.i18n)}</div>` : ""}<div class="sp-forem-info"><div class="sp-row sp-forem-head">${avatar(data.account, "sp-avatar--32", data.i18n)}<div><p>${h(accountName(data.account, data.i18n))}</p><p class="sp-forem-meta">${h(data.i18n.t("postedJustNow"))}</p></div></div><p class="sp-forem-title">${h(title)}</p>${tags.length ? `<div class="sp-tags">${tags.map((tag) => `<span>#${h(tag)}</span>`).join("")}</div>` : ""}<p class="sp-forem-copy">${h(data.message || data.i18n.t("articlePlaceholder"))}</p></div></div>`;
}

const renderers: Record<PreviewPlatform, (data: NormalizedPreviewData) => string> = {
  x: xPreview,
  instagram: instagramPreview,
  facebook: facebookPreview,
  tiktok: tiktokPreview,
  youtube: youtubePreview,
  telegram: telegramPreview,
  bluesky: blueskyPreview,
  threads: threadsPreview,
  linkedin: linkedinPreview,
  pinterest: pinterestPreview,
  forem: foremPreview,
};

export function renderPostPreviewHtml(data: PostPreviewData): string {
  const normalized = normalizeData(data);
  const html = normalized.platform
    ? renderers[normalized.platform](normalized)
    : `<div class="sp-root sp-unsupported">${h(normalized.i18n.t("unsupported"))}</div>`;
  const layout = data.threadLayout === "expand" ? "expand" : "scroll";
  const height = typeof data.maxHeight === "number" && Number.isFinite(data.maxHeight) && data.maxHeight > 0 ? data.maxHeight : 720;
  const content = html.replace("class=\"sp-root", `class="sp-root sp-theme-${normalized.theme}`);
  return `<div lang="${normalized.i18n.locale}" dir="${normalized.i18n.direction}" class="sp-viewport sp-viewport--${layout}"${layout === "scroll" ? ` style="max-height:var(--simple-post-preview-max-height,${height}px)" tabindex="0" role="region" aria-label="${h(normalized.i18n.t("postPreview"))}"` : ""}>${content}</div>`;
}

export function renderPostPreview(target: HTMLElement | ShadowRoot, data: PostPreviewData): void {
  target.innerHTML = `<style>${previewStyles}</style>${renderPostPreviewHtml(data)}`;
  initializePostPreview(target);
}

/** Enhance server-rendered HTML, or call renderPostPreview for automatic setup. */
export function initializePostPreview(target: HTMLElement | ShadowRoot): void {
  initializeMedia(target);
  target.querySelectorAll<HTMLVideoElement>("video").forEach((video) => {
    if (video.dataset.initialized || !video.getAttribute("src")) return;
    video.dataset.initialized = "true";
    // Seeking decodes a full-resolution frame without canvas, autoplay, or CORS requirements.
    const seek = () => {
      if (video.paused && video.currentTime === 0 && Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.min(0.1, video.duration / 2);
      }
    };
    video.addEventListener("loadedmetadata", seek, { once: true });
    video.addEventListener("seeked", () => video.removeAttribute("poster"), { once: true });
    if (video.readyState >= 1) seek();
  });
}

export function getPostPreviewRuntime(): PostPreviewRuntime {
  const runtime = (globalThis as Record<PropertyKey, unknown>)[runtimeKey];
  return (runtime as PostPreviewRuntime | undefined) || { render: renderPostPreview };
}

(globalThis as Record<PropertyKey, unknown>)[runtimeKey] = { render: renderPostPreview } satisfies PostPreviewRuntime;
if (typeof document !== "undefined" && typeof Event !== "undefined") {
  document.dispatchEvent(new Event(POST_PREVIEW_RUNTIME_EVENT));
}
