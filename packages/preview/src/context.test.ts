import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { catalogs } from "./locales/catalogs";
import { renderPostPreviewHtml } from "./render";
import type { PostPreviewData, PreviewEmbeddedPost } from "./types";

const now = new Date("2026-12-11T12:00:00Z");
const author = { platform: "x", displayName: "Ada Lovelace", username: "ada" };
const parent: PreviewEmbeddedPost = {
  account: { platform: "x", displayName: "Charles Babbage", username: "@babbage" },
  message: "The Analytical Engine weaves <patterns>",
  publishedAt: "2026-12-11T09:00:00Z",
};
const quote: PreviewEmbeddedPost = {
  account: { platform: "x", displayName: "Grace Hopper", username: "grace" },
  message: "It is easier to ask forgiveness",
  media: [{ type: "image", url: "https://example.com/quoted.jpg" }],
  publishedAt: "2026-12-09T12:00:00Z",
};
const base: PostPreviewData = {
  account: author,
  message: "Agreed!",
  publishedAt: "2026-12-11T11:55:00Z",
};

function render(data: Partial<PostPreviewData>) {
  const container = document.createElement("div");
  container.innerHTML = renderPostPreviewHtml({ ...base, ...data });
  return container;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
});
afterEach(() => vi.useRealTimers());

describe("reply context", () => {
  it("renders X ancestors in order before the reply with a conversation line", () => {
    const root = { ...parent, message: "Root post", account: { platform: "x", username: "root" } };
    const container = render({ platform: "x", replyTo: [root, parent] });
    const rows = [...container.querySelectorAll(".sp-x-parents .sp-parent")];
    expect(rows.map((row) => row.querySelector(".sp-parent-copy")?.textContent)).toEqual([
      "Root post",
      "The Analytical Engine weaves <patterns>",
    ]);
    expect(rows[1].textContent).toContain("@babbage · 3h");
    expect(container.querySelectorAll(".sp-parent-line")).toHaveLength(2);
    expect(container.querySelector(".sp-x-main--reply .sp-replying")?.textContent).toBe("Replying to @babbage");
    expect(container.innerHTML).not.toContain("<patterns>");
  });

  it("accepts a single parent and renders an unavailable placeholder", () => {
    const container = render({ platform: "x", replyTo: { ...parent, unavailable: true } });
    expect(container.querySelector(".sp-parent-copy")?.textContent).toBe("This post is unavailable.");
  });

  it("joins Threads parents to the reply with their own authors and ages", () => {
    const container = render({ platform: "threads", replyTo: parent });
    const items = [...container.querySelectorAll(".sp-thread-item")];
    expect(items).toHaveLength(2);
    expect(items[0].querySelector(".sp-thread-meta")?.textContent).toBe("babbage3h");
    expect(items[1].querySelector(".sp-thread-meta")?.textContent).toBe("ada5m");
    expect(items[0].querySelector(".sp-thread-line")).not.toBeNull();
  });

  it("shows Bluesky parents and the reply label", () => {
    const container = render({ platform: "bluesky", replyTo: parent });
    expect(container.querySelector(".sp-bluesky-parents .sp-parent-copy")?.textContent).toContain("Analytical Engine");
    expect(container.querySelector(".sp-bluesky-post--reply .sp-replying")).not.toBeNull();
  });

  it.each(["facebook", "linkedin"])("shows the direct parent as context on %s", (platform) => {
    const container = render({ platform, replyTo: [{ ...parent, message: "Older" }, parent] });
    const context = container.querySelector(".sp-context");
    expect(context?.textContent).toContain("Replying to @babbage");
    expect(context?.querySelectorAll(".sp-quote")).toHaveLength(1);
    expect(context?.textContent).not.toContain("Older");
  });

  it("references the parent and quote inside the first Telegram bubble", () => {
    const container = render({ platform: "telegram", replyTo: parent, quote, thread: [{ message: "Second" }] });
    const bubbles = container.querySelectorAll(".sp-bubble");
    expect(bubbles[0].querySelectorAll(".sp-bubble-ref")).toHaveLength(2);
    expect(bubbles[1].querySelector(".sp-bubble-ref")).toBeNull();
  });

  it("ignores malformed context", () => {
    const html = renderPostPreviewHtml({ ...base, platform: "x", replyTo: [null, { message: "no account" }] as never, quote: "bad" as never });
    expect(html).not.toContain("sp-parent");
    expect(html).not.toContain("sp-quote");
  });
});

describe("quote posts", () => {
  it.each(["x", "bluesky", "threads", "facebook", "linkedin"])("embeds the quoted post on %s", (platform) => {
    const container = render({ platform, quote });
    const card = container.querySelector(".sp-quote");
    expect(card?.getAttribute("aria-label")).toBe("Quoted post");
    expect(card?.textContent).toContain("Grace Hopper");
    expect(card?.textContent).toContain("@grace · 2d");
    expect(card?.querySelector(".sp-quote-copy")?.textContent).toBe("It is easier to ask forgiveness");
    expect(card?.querySelector("img[src='https://example.com/quoted.jpg']")).not.toBeNull();
  });

  it("renders a quote inside a reply parent without nesting quotes inside quotes", () => {
    const nested = { ...quote, quote: { ...parent, message: "Nested deeper" } };
    const container = render({ platform: "x", replyTo: { ...parent, quote: nested } });
    expect(container.querySelector(".sp-parent .sp-quote")?.textContent).toContain("Grace Hopper");
    expect(container.textContent).not.toContain("Nested deeper");
  });

  it("renders unavailable quotes", () => {
    const container = render({ platform: "x", quote: { ...quote, unavailable: true } });
    expect(container.querySelector(".sp-quote--unavailable")?.textContent).toBe("This post is unavailable.");
    expect(container.textContent).not.toContain("Grace Hopper");
  });

  it("localizes context labels", () => {
    const container = render({ platform: "x", locale: "de", replyTo: parent, quote });
    expect(container.querySelector(".sp-replying")?.textContent).toBe("Antwort an @babbage");
    expect(container.querySelector(".sp-quote")?.getAttribute("aria-label")).toBe(catalogs.de.quotedPost);
  });
});

describe("published posts", () => {
  it("uses publishedAt for X timestamps and Threads ages", () => {
    expect(render({ platform: "x", previewDate: "2020-01-01T00:00:00Z" }).querySelector(".sp-x-time")?.textContent).toContain("2026");
    expect(render({ platform: "threads" }).querySelector(".sp-thread-age")?.textContent).toBe("5m");
  });

  it("keeps draft placeholders without publishedAt", () => {
    const container = render({ platform: "facebook", publishedAt: undefined });
    expect(container.querySelector(".sp-facebook-meta")?.textContent).toBe("Just now · Public");
  });

  it("shows a short date for posts older than a week", () => {
    const container = render({ platform: "linkedin", publishedAt: "2026-11-02T10:00:00Z" });
    expect(container.querySelector(".sp-linkedin-meta")?.textContent).toBe("Nov 2 •");
    const older = render({ platform: "linkedin", publishedAt: "2025-11-02T10:00:00Z" });
    expect(older.querySelector(".sp-linkedin-meta")?.textContent).toBe("Nov 2, 2025 •");
  });
});
