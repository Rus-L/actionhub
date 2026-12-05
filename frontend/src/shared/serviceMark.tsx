import jazzMark from "./salutejazz.png";

export function ServiceMark({ kind }: { kind: "zoom" | "salutejazz" }) {
  if (kind === "zoom") {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <rect width="16" height="16" rx="4" fill="#2D8CFF" />
        <path fill="#fff" d="M3.2 5.2h6.2c.5 0 .9.4.9.9v3.8c0 .5-.4.9-.9.9H3.2c-.5 0-.9-.4-.9-.9V6.1c0-.5.4-.9.9-.9z" />
        <path fill="#fff" d="M10.6 6.7 13.2 5.2v5.6l-2.6-1.5z" />
      </svg>
    );
  }
  return <img src={jazzMark} width={16} height={16} alt="" draggable={false} style={{ display: "block" }} />;
}
