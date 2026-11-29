import { useState, useEffect } from "react";
import { User as UserIcon } from "lucide-react";

const SafeAvatar = ({ src, alt = "avatar", className = "", iconClassName = "w-5 h-5", fallback = null }) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return fallback || <UserIcon className={iconClassName} strokeWidth={1.8} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setHasError(true)}
      className={className}
    />
  );
};

export default SafeAvatar;
