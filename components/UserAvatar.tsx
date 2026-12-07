/** Creator avatar: the user's photo when one is stored, otherwise a
 *  neutral initial tile. No emoji. */
export default function UserAvatar({
  photoUrl,
  name,
  className,
}: {
  photoUrl?: string | null;
  name: string;
  className?: string;
}) {
  const initial = (name.replace("@", "").charAt(0) || "U").toUpperCase();
  const size = className ?? "h-8 w-8 text-xs";
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        className={`shrink-0 rounded-full object-cover ${size}`}
      />
    );
  }
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#853beb] to-[#a66bff] font-bold text-white ${size}`}
      aria-hidden
    >
      {initial}
    </span>
  );
}
