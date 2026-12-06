import { describe, expect, it } from "vitest";
import { normalizeGiphyUrl } from "./avatar";

describe("normalizeGiphyUrl", () => {
  it("accepts direct giphy.com GIF URLs", () => {
    expect(
      normalizeGiphyUrl("https://media.giphy.com/media/abc123/giphy.gif"),
    ).toBe("https://media.giphy.com/media/abc123/giphy.gif");
  });

  it("converts giphy.com share links to direct GIF URLs", () => {
    expect(
      normalizeGiphyUrl("https://giphy.com/gifs/funny-cat-xT9IgG50Fb7Mi0prBC"),
    ).toBe("https://i.giphy.com/media/xT9IgG50Fb7Mi0prBC/giphy.gif");
  });

  it("rejects non-giphy URLs", () => {
    expect(normalizeGiphyUrl("https://example.com/pic.png")).toBeNull();
    expect(normalizeGiphyUrl("not-a-url")).toBeNull();
  });
});
