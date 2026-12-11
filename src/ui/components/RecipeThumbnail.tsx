import { useRef, useState } from "react";
import {
  thumbnailPreview,
  type RecipeMetadataService,
} from "../../services/recipeMetadataService";

type ThumbnailProps = {
  thumbnailUrl?: string;
  sourceUrl?: string;
  recipeMetadataService?: RecipeMetadataService;
  fallback?: string;
  className?: string;
  alt: string;
};

function ThumbnailImage({
  thumbnailUrl,
  sourceUrl,
  recipeMetadataService,
  fallback,
  className,
  alt,
}: ThumbnailProps) {
  const preview =
    recipeMetadataService?.thumbnailPreview?.(sourceUrl, thumbnailUrl) ??
    thumbnailPreview(recipeMetadataService, sourceUrl, thumbnailUrl);
  const [image, setImage] = useState(() => preview.url ?? fallback);
  const retried = useRef(false);

  async function recoverImage() {
    if (!image || image === fallback) {
      setImage(undefined);
      return;
    }
    setImage(fallback);
    preview.discard(image);
    if (retried.current) return;
    retried.current = true;
    try {
      const fresh = await preview.refresh(image);
      if (fresh) setImage(fresh);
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
