import { useEffect, useRef, useState } from "react";
import {
  isFacebookShareUrl,
  matchingSocialEmbed,
  socialPostTarget,
  type SocialEmbed,
} from "../../../supabase/functions/_shared/domain/SocialEmbed";
import type { RecipeMetadataService } from "../../services/recipeMetadataService";

function frameSource(embed: SocialEmbed): string {
  if (embed.platform === "Instagram") return `${embed.postUrl}embed/`;
  const kind = socialPostTarget(embed.postUrl)?.kind;
  const frame = new URL(
    `https://www.facebook.com/plugins/${kind === "video" ? "video" : "post"}.php`,
  );
  frame.searchParams.set("href", embed.postUrl);
  return frame.href;
}

const previewActions = {
  shown: "Hide preview",
  hidden: "Show preview",
  unavailable: "Retry preview",
};

function PostFrame({ embed, src }: { embed: SocialEmbed; src: string }) {
  const [visibility, setVisibility] =
    useState<keyof typeof previewActions>("shown");
  const [loading, setLoading] = useState(true);
  const [postReady, setPostReady] = useState(false);
  const waitingForInstagram = embed.platform === "Instagram" && !postReady;
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    if (embed.platform !== "Instagram" || visibility !== "shown") return;

    const timeout = window.setTimeout(
      () => setVisibility("unavailable"),
      8_000,
    );
    function postMounted(event: MessageEvent) {
      if (
        event.origin !== "https://www.instagram.com" ||
        event.source !== frame.current?.contentWindow ||
        typeof event.data !== "string"
      )
        return;

      // A blocked iframe still fires load. Instagram's widget reports MOUNTED.
      try {
        if (JSON.parse(event.data)?.type !== "MOUNTED") return;
        window.clearTimeout(timeout);
        setPostReady(true);
        setLoading(false);
      } catch {
        // Messages that are not from the embed protocol have no effect.
      }
    }
    window.addEventListener("message", postMounted);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("message", postMounted);
    };
  }, [embed.platform, visibility]);

  return (
    <>
      <button
        type="button"
        className="filter-chip"
        aria-expanded={visibility === "shown"}
        onClick={() => {
          setVisibility(visibility === "shown" ? "hidden" : "shown");
          setLoading(true);
          setPostReady(false);
        }}
      >
        {previewActions[visibility]}
      </button>
      {visibility === "unavailable" && (
        <p role="status">In-app preview unavailable.</p>
      )}
      {visibility === "shown" && (
        <>
          {loading && <p role="status">Loading post…</p>}
          <iframe
            ref={frame}
            className={
              waitingForInstagram
                ? "social-post-frame social-post-frame-pending"
                : "social-post-frame"
            }
            aria-hidden={waitingForInstagram || undefined}
            tabIndex={waitingForInstagram ? -1 : undefined}
            src={src}
            title={`${embed.platform} post`}
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="fullscreen; encrypted-media; picture-in-picture"
            onLoad={() => setLoading(false)}
          />
        </>
      )}
    </>
  );
}

function FacebookShareFrame({
  sourceUrl,
  recipeMetadataService,
}: {
  sourceUrl: string;
  recipeMetadataService: RecipeMetadataService;
}) {
  const [resolved, setResolved] = useState<SocialEmbed | null>();
  useEffect(() => {
    let active = true;
    void recipeMetadataService
      .getMetadata(sourceUrl)
      .then((result) => {
        if (!active) return;
        const target =
          result.sourceUrl === sourceUrl && result.resolvedPostUrl
            ? socialPostTarget(result.resolvedPostUrl)?.reference
            : undefined;
        setResolved(
          target?.platform === "Facebook" && !isFacebookShareUrl(target.postUrl)
            ? target
            : null,
        );
      })
      .catch(() => {
        if (active) setResolved(null);
      });
    return () => {
      active = false;
    };
  }, [sourceUrl, recipeMetadataService]);

  if (resolved === undefined) return <p role="status">Loading post…</p>;
  if (!resolved) return <p role="status">In-app preview unavailable.</p>;
  return <PostFrame embed={resolved} src={frameSource(resolved)} />;
}

export default function SocialPostEmbed({
  sourceUrl,
  embed,
  recipeMetadataService,
  linkLabel = "Open original post",
}: {
  sourceUrl?: string | null;
  embed?: SocialEmbed | null;
  recipeMetadataService?: RecipeMetadataService;
  linkLabel?: string;
}) {
  if (!sourceUrl) return null;
  let normalizedUrl: string;
  try {
    const url = new URL(sourceUrl);
    if (!/^(https?):$/.test(url.protocol) || url.username || url.password)
      return null;
    normalizedUrl = url.href;
  } catch {
    return null;
  }
  const reference = matchingSocialEmbed(embed, sourceUrl);
  const src = reference && frameSource(reference);
  const facebookShare = reference && isFacebookShareUrl(reference.postUrl);
  return (
    <div className="social-post-preview">
      <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
        {linkLabel}
      </a>
      {facebookShare && recipeMetadataService && (
        <FacebookShareFrame
          key={normalizedUrl}
          sourceUrl={normalizedUrl}
          recipeMetadataService={recipeMetadataService}
        />
      )}
      {!facebookShare && src && reference && (
        <PostFrame key={src} embed={reference} src={src} />
      )}
    </div>
  );
}
