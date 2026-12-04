import { useState } from "react";
import {
  matchingSocialEmbed,
  socialPostTarget,
  type SocialEmbed,
} from "../../../supabase/functions/_shared/domain/SocialEmbed";

function frameSource(embed: SocialEmbed): string {
  if (embed.platform === "Instagram") return `${embed.postUrl}embed/`;
  const kind = socialPostTarget(embed.postUrl)?.kind;
  const frame = new URL(
    `https://www.facebook.com/plugins/${kind === "video" ? "video" : "post"}.php`,
  );
  frame.searchParams.set("href", embed.postUrl);
  return frame.href;
}

function PostFrame({ embed, src }: { embed: SocialEmbed; src: string }) {
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  return (
    <>
      <button
        type="button"
        className="filter-chip"
        aria-expanded={!hidden}
        onClick={() => {
          setHidden(!hidden);
          setLoading(true);
        }}
      >
        {hidden ? "Show preview" : "Hide preview"}
      </button>
      {!hidden && (
        <>
          {loading && <p role="status">Loading post…</p>}
          <iframe
            className="social-post-frame"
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

export default function SocialPostEmbed({
  sourceUrl,
  embed,
  linkLabel = "Open original post",
}: {
  sourceUrl?: string | null;
  embed?: SocialEmbed | null;
  linkLabel?: string;
}) {
  if (!sourceUrl) return null;
  try {
    const url = new URL(sourceUrl);
    if (!/^(https?):$/.test(url.protocol) || url.username || url.password)
      return null;
  } catch {
    return null;
  }
  const reference = matchingSocialEmbed(embed, sourceUrl);
  const src = reference && frameSource(reference);
  return (
    <div className="social-post-preview">
      <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
        {linkLabel}
      </a>
      {src && reference && <PostFrame key={src} embed={reference} src={src} />}
    </div>
  );
}
