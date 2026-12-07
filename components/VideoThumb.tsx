// Shared video thumbnail: the real thumbnailUrl when the video
// has one, otherwise a neutral inline-SVG placeholder (no emoji).
// Images come from Cloudinary and need no extra auth.

import { PlayIcon } from "./icons";

export default function VideoThumb({
  src,
  className,
}: {
  src?: string;
  className?: string;
}) {
  const size = className ?? "h-9 w-14";
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        loading="lazy"
        className={`${size} shrink-0 rounded-lg object-cover`}
      />
    );
  }
  return (
    <span
      className={`${size} flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-purple-500 text-white`}
    >
      <PlayIcon className="h-4 w-4" />
    </span>
  );
}
