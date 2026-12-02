// Native <img> requests advertise supported formats; fetch() does not.
// Probe decoding once so the device cache can request the same formats safely.
let accept: Promise<string> | undefined;
export function productImageAccept(): Promise<string> {
  return (accept ??= new Promise((resolve) => {
    if (typeof Image === "undefined") return resolve("image/webp");
    const image = new Image();
    const timeout = setTimeout(() => resolve("image/webp"), 1000);
    image.onload = () => {
      clearTimeout(timeout);
      resolve(
        image.naturalWidth === 1 ? "image/avif,image/webp" : "image/webp",
      );
    };
    image.onerror = () => {
      clearTimeout(timeout);
      resolve("image/webp");
    };
    image.src =
      "data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAB0AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAlbWRhdBIACgc4AAaQENBpMhAZQmMEwAA0AACQQMkcYIpq";
  }));
}
