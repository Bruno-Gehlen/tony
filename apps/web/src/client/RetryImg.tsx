import { useState, type ImgHTMLAttributes } from 'react';

interface Props extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'onError'> {
  src: string;
  alt: string;
  /** Chamado uma única vez quando a imagem falha (URL assinada vencida): pede a consulta de novo. */
  onRetry?(): void;
}

/** Imagem de URL assinada: na primeira falha pede a consulta de novo; depois disso, desiste. */
export function RetryImg({ onRetry, ...img }: Props) {
  const [retried, setRetried] = useState(false);
  return (
    <img
      loading="lazy"
      {...img}
      onError={() => {
        if (retried || !onRetry) return;
        setRetried(true);
        onRetry();
      }}
    />
  );
}
