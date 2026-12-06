import { Search, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type FormEvent } from "react";
import { normalizeGiphyUrl } from "@/lib/avatar";
import { Button } from "./Button";

interface GiphyGif {
  id: string;
  title: string;
  previewUrl: string;
  selectUrl: string;
}

interface GiphyPickerModalProps {
  onCancel: () => void;
  onSelect: (gifUrl: string) => void;
}

const GIPHY_API_KEY = (
  import.meta.env.VITE_GIPHY_API_KEY as string | undefined
)?.trim();

export function GiphyPickerModal({
  onCancel,
  onSelect,
}: GiphyPickerModalProps) {
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<GiphyGif[]>([]);
  const [loading, setLoading] = useState(Boolean(GIPHY_API_KEY));
  const [apiError, setApiError] = useState<string | null>(null);

  const [pasteUrl, setPasteUrl] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  useEffect(() => {
    if (!GIPHY_API_KEY) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setApiError(null);

      try {
        const trimmed = query.trim();
        const endpoint = trimmed
          ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(GIPHY_API_KEY)}&q=${encodeURIComponent(trimmed)}&limit=18&rating=pg-13`
          : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(GIPHY_API_KEY)}&limit=18&rating=pg-13`;

        const response = await fetch(endpoint, { signal: controller.signal });
        if (!response.ok) {
          throw new Error("Could not load GIPHY results.");
        }

        const json = (await response.json()) as {
          data?: Array<{
            id: string;
            title?: string;
            images?: {
              fixed_width?: { url?: string };
              downsized?: { url?: string };
              original?: { url?: string };
            };
          }>;
        };

        const mapped: GiphyGif[] = (json.data ?? [])
          .map((item) => {
            const previewUrl =
              item.images?.fixed_width?.url ??
              item.images?.downsized?.url ??
              "";
            const selectUrl =
              item.images?.downsized?.url ??
              item.images?.fixed_width?.url ??
              item.images?.original?.url ??
              "";
            return {
              id: item.id,
              title: item.title || "GIPHY GIF",
              previewUrl,
              selectUrl,
            };
          })
          .filter((item) => Boolean(item.previewUrl && item.selectUrl));

        setGifs(mapped);
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
        setApiError(
          err instanceof Error ? err.message : "Could not reach GIPHY.",
        );
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handlePasteSubmit(e: FormEvent) {
    e.preventDefault();
    const normalized = normalizeGiphyUrl(pasteUrl);
    if (!normalized) {
      setPasteError("Paste a valid giphy.com GIF link.");
      return;
    }
    setPasteError(null);
    onSelect(normalized);
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 4 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col space-y-5 border border-border-strong bg-surface p-5 sm:p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text">
            Choose from GIPHY
          </h2>
          <button
            type="button"
            aria-label="Close GIPHY picker"
            onClick={onCancel}
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-muted hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {GIPHY_API_KEY ? (
          <>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search GIPHY..."
                aria-label="Search GIPHY"
                autoFocus
                className="min-h-[44px] w-full rounded-base border border-border bg-bg py-2 pr-3.5 pl-10 text-base text-text placeholder:text-muted focus:border-text focus:outline-none sm:min-h-0 sm:text-sm"
              />
            </div>

            <div className="min-h-[220px] flex-1 overflow-y-auto border border-border bg-bg p-2">
              {loading ? (
                <p className="p-4 text-center text-xs text-muted">
                  Loading GIFs...
                </p>
              ) : apiError ? (
                <p role="alert" className="p-4 text-center text-xs text-danger">
                  {apiError}
                </p>
              ) : gifs.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted">
                  No GIFs found.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {gifs.map((gif) => (
                    <button
                      key={gif.id}
                      type="button"
                      onClick={() => onSelect(gif.selectUrl)}
                      className="group aspect-square cursor-pointer overflow-hidden border border-border bg-surface transition-colors duration-150 hover:border-accent"
                    >
                      <img
                        src={gif.previewUrl}
                        alt={gif.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="border border-border bg-bg p-4 text-xs leading-5 text-muted">
            To browse GIPHY directly here, add a free{" "}
            <code className="font-mono text-text">VITE_GIPHY_API_KEY</code> in
            Vercel / <code className="font-mono text-text">.env</code>. You can
            still paste any GIPHY link below right now.
          </div>
        )}

        <form onSubmit={handlePasteSubmit} className="space-y-2 border-t border-border pt-4">
          <label
            htmlFor="giphy-link-input"
            className="block text-xs font-medium text-muted"
          >
            Or paste a GIPHY link
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="giphy-link-input"
              type="url"
              value={pasteUrl}
              onChange={(e) => {
                setPasteUrl(e.target.value);
                setPasteError(null);
              }}
              placeholder="https://giphy.com/gifs/..."
              className="min-h-[44px] flex-1 rounded-base border border-border bg-bg px-3 py-2 text-base text-text placeholder:text-muted focus:border-text focus:outline-none sm:min-h-0 sm:text-sm"
            />
            <Button type="submit" variant="secondary" className="w-full sm:w-auto">
              Use GIF
            </Button>
          </div>
          {pasteError ? (
            <p role="alert" className="text-xs text-danger">
              {pasteError}
            </p>
          ) : null}
        </form>

        <p className="text-right font-mono text-[11px] text-muted">
          Powered by GIPHY
        </p>
      </motion.div>
    </motion.div>
  );
}
