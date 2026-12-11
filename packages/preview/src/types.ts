export const PREVIEW_PLATFORMS = [
  "x",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "bluesky",
  "threads",
  "linkedin",
  "pinterest",
  "telegram",
  "forem",
] as const;

export type PreviewPlatform = (typeof PREVIEW_PLATFORMS)[number];
export type PreviewPlatformInput = PreviewPlatform | "twitter";
export const PREVIEW_THEMES = ["dark", "light"] as const;
export type PreviewTheme = (typeof PREVIEW_THEMES)[number];

export interface PreviewAccount {
  id?: string;
  platform: PreviewPlatformInput | (string & {});
  displayName?: string | null;
  username?: string | null;
  profilePicture?: string | null;
}

export interface PreviewMedia {
  id?: string;
  type: "image" | "video";
  url: string;
  thumbnailUrl?: string | null;
  /** Optional source dimensions, used for media layout before images load. */
  width?: number;
  height?: number;
  filename?: string;
  alt?: string;
}

export interface PreviewThreadItem {
  message: string;
  media?: PreviewMedia[];
}

/** Another post shown as context: a reply parent or a quoted post. */
export interface PreviewEmbeddedPost {
  account: PreviewAccount;
  message?: string;
  media?: PreviewMedia[];
  /** When this post was published. Shown as a platform-style age or timestamp. */
  publishedAt?: Date | string | number;
  /** A post quoted by a reply parent. Nested quotes inside a quote card are not rendered. */
  quote?: PreviewEmbeddedPost;
  /** Render the platform's placeholder for a deleted, private or blocked post. */
  unavailable?: boolean;
}

export interface PostPreviewData {
  /** BCP 47 language for preview controls and placeholders; never translates post content. */
  locale?: string;
  platform?: PreviewPlatformInput | (string & {});
  theme?: PreviewTheme;
  /** X is rolling out swipeable media; select grid for its classic feed layout. */
  xMediaLayout?: "carousel" | "grid";
  account: PreviewAccount;
  message?: string;
  media?: PreviewMedia[];
  options?: Record<string, unknown>;
  thread?: PreviewThreadItem[];
  /**
   * Conversation this post replies to, oldest ancestor first; the last entry is the direct parent.
   * Rendered on X, Threads, Bluesky, Telegram, Facebook and LinkedIn.
   */
  replyTo?: PreviewEmbeddedPost | PreviewEmbeddedPost[];
  /** Post embedded by this quote post, repost with comment or share. Rendered on the same platforms as replyTo. */
  quote?: PreviewEmbeddedPost;
  /**
   * Render an already published post: its timestamp and age come from this date instead of
   * the draft placeholders ("1m", "Just now"). Defaults to previewDate when omitted.
   */
  publishedAt?: Date | string | number;
  /** Scroll within maxHeight (default), or expand to fit the complete post/thread. */
  threadLayout?: "scroll" | "expand";
  /** Maximum preview height in CSS pixels in scroll mode. Defaults to 720. */
  maxHeight?: number;
  previewDate?: Date | string | number;
}

export interface RenderPostPreviewOptions {
  shadow?: boolean;
}
