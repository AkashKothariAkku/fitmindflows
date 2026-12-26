import Image from "next/image";

/** The bundled brand SVGs are 35KB CorelDRAW exports; they are swapped for ~4KB WebP twins (same artwork) so the header does not spend a request/bandwidth budget on them. Custom logos from settings pass through untouched. */
const OPTIMISED: Record<string, string> = { "/images/FMFwhitelogo.svg": "/images/logo-white.webp", "/images/FMFBlacklogo.svg": "/images/logo-black.webp" };
const pick = (src: string | undefined, fallback: string) => OPTIMISED[src || fallback] ?? src ?? fallback;

/** Brand mark for both themes: the white logo (dark theme) and the dark logo (light theme). CSS shows one; the hidden one is lazy so it costs nothing until the theme is switched. */
export function Logo({ light, dark, className = "h-10 w-auto", priority }: { light?: string; dark?: string; className?: string; priority?: boolean }) {
  return (
    <>
      <Image src={pick(light, "/images/FMFwhitelogo.svg")} alt="" width={49} height={40} className={`${className} theme-when-dark`} priority={priority} unoptimized />
      <Image src={pick(dark, "/images/FMFBlacklogo.svg")} alt="" width={49} height={40} className={`${className} theme-when-light`} loading="lazy" unoptimized />
    </>
  );
}
