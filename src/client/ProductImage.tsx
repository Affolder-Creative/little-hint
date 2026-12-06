import { useEffect, useRef, useState } from "react";
import { useApp } from "./context";
import {
  cachedProductImage,
  forgetProductImage,
  loadProductImage,
  onProductImageRevoked,
} from "./image-store";

export function ProductImage({
  url,
  title,
  full,
  onError,
}: {
  url: string;
  title: string;
  full: boolean;
  onError: () => void;
}) {
  const { world } = useApp();
  const ref = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState<{ key: string; src: string }>();
  const [near, setNear] = useState(full);
  const key = `${world.me.id}|${url}|${full}|${world.imageDelivery?.cacheEnabled}`;
  const [failed, setFailed] = useState<string>();
  const [revoked, setRevoked] = useState<string>();
  const [grantVersion, setGrantVersion] = useState(0);
  const webpUrl = `${full ? url : `${url}?size=card`}${full ? "?" : "&"}format=webp`;
  const cache = world.imageDelivery?.cacheEnabled === true;
  useEffect(() => {
    const element = ref.current;
    if (!element || full) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [full]);
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    const show = async (blob: Blob) => {
      if (!live) return;
      const src = URL.createObjectURL(blob);
      urls.push(src);
      const image = new Image();
      image.src = src;
      await image.decode();
      if (live) setReady({ key, src });
    };
    const dispose = () => {
      live = false;
      for (const src of urls) URL.revokeObjectURL(src);
      urls.length = 0;
    };
    const clear = () => {
      dispose();
      setReady(undefined);
      setFailed(undefined);
      setRevoked(key);
    };
    const unsubscribe = onProductImageRevoked(
      url,
      () => {
        clear();
        setRevoked(key);
      },
      () => {
        setRevoked(undefined);
        setGrantVersion((version) => version + 1);
      },
    );
    window.addEventListener("product-images-cleared", clear);
    const thumbnail = cachedProductImage(`${url}?size=card`);
    const task = async () => {
      let showingThumbnail = false;
      if (full && thumbnail)
        await show(thumbnail)
          .then(() => {
            showingThumbnail = true;
          })
          .catch(() => {
            if (live) return forgetProductImage(`${url}?size=card`);
          });
      if (!live) return;
      let downloaded: Blob | undefined;
      try {
        downloaded = await loadProductImage(full ? url : `${url}?size=card`);
        await show(downloaded);
      } catch {
        if (live) {
          void forgetProductImage(full ? url : `${url}?size=card`);
          if (!showingThumbnail || downloaded?.type === "image/avif")
            setReady({ key, src: webpUrl });
        }
      }
    };
    if (cache && near)
      void task().catch(() => {
        if (live) onError();
      });
    return () => {
      dispose();
      unsubscribe();
      window.removeEventListener("product-images-cleared", clear);
    };
  }, [key, near, cache, url, full, grantVersion]);
  return (
    <img
      ref={ref}
      src={
        revoked === key
          ? undefined
          : failed === key
            ? webpUrl
            : cache
              ? ready?.key === key
                ? ready.src
                : undefined
              : full
                ? url
                : `${url}?size=card`
      }
      alt={title}
      loading={full || near ? "eager" : "lazy"}
      fetchPriority={full ? "high" : "auto"}
      onError={() => {
        if (revoked === key || !ref.current?.getAttribute("src")) return;
        if (failed !== key && ref.current?.getAttribute("src") !== webpUrl) {
          void forgetProductImage(full ? url : `${url}?size=card`);
          setFailed(key);
        } else onError();
      }}
      data-product-image={url}
      data-image-size={full ? "full" : "card"}
      data-image-ready={!!(ready?.key === key) || !cache}
    />
  );
}
