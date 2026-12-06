import { describe, expect, it } from "vitest";
import {
  getAvatarImageStyle,
  normalizeGiphyUrl,
  parseAvatarCrop,
  withAvatarCrop,
} from "./avatar";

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

describe("avatar crop helpers", () => {
  it("encodes and parses crop parameters in URL fragments", () => {
    const url = withAvatarCrop("https://i.giphy.com/media/abc/giphy.gif", {
      zoom: 1.75,
      x: 25,
      y: 80,
    });
    expect(url).toBe(
      "https://i.giphy.com/media/abc/giphy.gif#crop=1.75,25.0,80.0",
    );
    expect(parseAvatarCrop(url)).toEqual({ zoom: 1.75, x: 25, y: 80 });
  });

  it("replaces an existing crop hash cleanly", () => {
    const updated = withAvatarCrop(
      "https://example.com/avatar.jpg?v=123#crop=1.50,10.0,20.0",
      { zoom: 2, x: 50, y: 50 },
    );
    expect(updated).toBe(
      "https://example.com/avatar.jpg?v=123#crop=2.00,50.0,50.0",
    );
  });

  it("produces matching CSS objectPosition and scale styles", () => {
    const style = getAvatarImageStyle(
      "https://i.giphy.com/media/abc/giphy.gif#crop=1.50,30.0,70.0",
    );
    expect(style).toEqual({
      objectPosition: "30% 70%",
      transform: "scale(1.5)",
      transformOrigin: "30% 70%",
    });
  });
});
