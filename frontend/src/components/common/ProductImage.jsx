import { useState } from "react";
import placeholder from "../../assets/placeholder.svg";

const ProductImage = ({ src, alt = "", className = "", ...props }) => {
  const [failedSrc, setFailedSrc] = useState(null);
  const imageSrc = !src || failedSrc === src ? placeholder : src;

  return (
    <img
      src={imageSrc}
      alt={alt}
      className={className}
      onError={() => setFailedSrc(src)}
      {...props}
    />
  );
};

export default ProductImage;
