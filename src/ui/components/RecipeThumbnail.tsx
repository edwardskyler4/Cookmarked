import { useRef, useState } from "react";
import type { RecipeMetadataService } from "../../services/recipeMetadataService";

type ThumbnailProps = {
  thumbnailUrl?: string;
  sourceUrl?: string;
  recipeMetadataService?: RecipeMetadataService;
  fallback?: string;
  className?: string;
  alt: string;
};

function httpUrl(value?: string | null): URL | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url;
  } catch {
    return undefined;
  }
}

function ThumbnailImage({
  thumbnailUrl,
  sourceUrl,
  recipeMetadataService,
  fallback,
  className,
  alt,
}: ThumbnailProps) {
  const [image, setImage] = useState(httpUrl(thumbnailUrl)?.href ?? fallback);
  const retried = useRef(false);

  async function recoverImage() {
    if (image === fallback) {
      setImage(undefined);
      return;
    }
    setImage(fallback);

    const source = httpUrl(sourceUrl);
    const host = httpUrl(image)?.hostname;
    const importedImage =
      host &&
      ["cdninstagram.com", "fbcdn.net", "pinimg.com"].some(
        (domain) => host === domain || host.endsWith(`.${domain}`),
      );
    if (!source || !importedImage || retried.current || !recipeMetadataService)
      return;
    retried.current = true;

    try {
      const metadata = await recipeMetadataService.getMetadata(source.href);
      const fresh = httpUrl(metadata.thumbnailUrl)?.href;
      if (metadata.sourceUrl === source.href && fresh && fresh !== image)
        setImage(fresh);
    } catch {
      // The local fallback remains visible if the provider is unavailable.
    }
  }

  return image ? (
    <img
      src={image}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => void recoverImage()}
    />
  ) : null;
}

export default function RecipeThumbnail(props: ThumbnailProps) {
  // Discard pending refresh results when the displayed recipe or image changes.
  return (
    <ThumbnailImage
      key={JSON.stringify([
        props.sourceUrl,
        props.thumbnailUrl,
        props.fallback,
      ])}
      {...props}
    />
  );
}
