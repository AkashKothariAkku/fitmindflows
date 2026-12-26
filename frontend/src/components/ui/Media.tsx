import Image from "next/image";
import { cn } from "./cn";

/** URL for next/image's built-in optimizer endpoint, for the rare case a photo is used as a CSS `background-image` (decorative, not an `<img>`)
 *  instead of through the `<Image>`/`<Media>` components — e.g. a hero backdrop that must not be an LCP candidate. Local `/images/...` paths pass
 *  through unoptimized (next/image only optimizes remote or `/public` files it can re-encode; local static files still route through the endpoint fine).
 *  `w` MUST be one of next.config.mjs's `images.deviceSizes`/`imageSizes` (defaults: 640/750/828/1080/1200/1920/2048/3840 and 16/32/48/64/96/128/256/384) —
 *  any other value 400s (the `<Image>` component picks a valid size for you via `sizes`; this bypasses that, so the caller must pick one). */
export const imageUrl = (src: string, w: number, q = 60) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=${q}`;

/** next/image inside an aspect-ratio box: explicit geometry => zero CLS. Renders a branded gradient if there is no src. */
export function Media({ src, alt, ratio = "aspect-[4/3]", sizes = "(max-width: 768px) 100vw, 50vw", priority, className, imgClassName, rounded = "rounded-2xl" }: {
  src?: string | null; alt: string; ratio?: string; sizes?: string; priority?: boolean; className?: string; imgClassName?: string; rounded?: string
}) {
  return (
    <div className={cn("relative overflow-hidden bg-ink-700", ratio, rounded, className)}>
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} fetchPriority={priority ? "high" : undefined} quality={priority ? 70 : 60} className={cn("object-cover", imgClassName)} unoptimized={src.endsWith(".svg")} />
      ) : (
        <div role="img" aria-label={alt} className="absolute inset-0 bg-gradient-to-br from-ink-600 via-ink-800 to-brand/30" />
      )}
    </div>
  );
}
