import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarUrl, initials } from "@/lib/avatars";
import { cn } from "@/lib/utils";

const sizes = { sm: "size-6 text-[0.625rem]", md: "size-8 text-xs", lg: "size-16 text-lg", xl: "size-24 text-2xl" };

/** Person avatar with an initials fallback. The image is decorative: the name is always shown beside it. */
export function MemberAvatar({
  name,
  avatarKey,
  size = "md",
  className,
}: {
  name: string;
  avatarKey?: string | null;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const src = avatarUrl(avatarKey);
  return (
    <Avatar className={cn(sizes[size], className)}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback aria-hidden className="font-medium">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
