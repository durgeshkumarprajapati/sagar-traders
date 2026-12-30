/** The Sagar Traders mark, an S laid in brick courses, on a 24 x 24 grid. */
export const LOGO = "M2 2h12v3.600H2zM15 2h7v3.600h-7zM2 6.600h8.500v3.600H2zM2 11.200h7v3.600H2zM10 11.200h12v3.600H10zM13.500 15.800H22v3.600h-8.500zM2 20.400h12V24H2zM15 20.400h7V24h-7z";

type P = { className?: string };
const S = ({ className = "size-6", children }: P & { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`${className} shrink-0`} aria-hidden="true">{children}</svg>
);
export const SearchIcon = (p: P) => <S {...p}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></S>;
export const MicIcon = (p: P) => <S {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" /></S>;
export const CartIcon = (p: P) => <S {...p}><path d="M3 5h3l2.2 10.5h9.6L20.5 8H7" /><circle cx="9.5" cy="19.5" r="1.3" /><circle cx="16.5" cy="19.5" r="1.3" /></S>;
export const OrdersIcon = (p: P) => <S {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></S>;
export const UserIcon = (p: P) => <S {...p}><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1-4 4-5.5 7.5-5.5s6.500 1.500 7.500 5.500" /></S>;
export const BellIcon = (p: P) => <S {...p}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15z" /><path d="M10 20.500h4" /></S>;
export const HomeIcon = (p: P) => <S {...p}><path d="M4 11 12 4l8 7v9H4z" /><path d="M10 20v-5h4v5" /></S>;
export const WarnIcon = (p: P) => <S {...p}><path d="M12 4 2.800 20h18.400z" /><path d="M12 10v4.500M12 17.200v.1" /></S>;
export const CheckIcon = (p: P) => <S {...p}><path d="m5 12.500 4.500 4.500L19 7.500" /></S>;
export const TruckIcon = (p: P) => <S {...p}><path d="M2.500 6h11v10h-11zM13.500 9.500h4l4 3.500v3h-8z" /><circle cx="7" cy="18" r="1.800" /><circle cx="17" cy="18" r="1.800" /></S>;
export const RupeeIcon = (p: P) => <S {...p}><path d="M7 4h10M7 8.500h10M7 4h3.500a4.500 4.500 0 0 1 0 9H7l7.500 7.500" /></S>;
export const TagIcon = (p: P) => <S {...p}><path d="M4 4h8l8 8-8 8-8-8z" /><circle cx="8.500" cy="8.500" r="1.200" /></S>;
export const ChartIcon = (p: P) => <S {...p}><path d="M4 20h16M7 20v-7M12 20V5M17 20v-10" /></S>;
export const CloseIcon = (p: P) => <S {...p}><path d="m6 6 12 12M18 6 6 18" /></S>;
export const SunIcon = (p: P) => <S {...p}><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400" /></S>;
export const MoonIcon = (p: P) => <S {...p}><path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z" /></S>;
export const MenuIcon = (p: P) => <S {...p}><path d="M4 7h16M4 12h16M4 17h16" /></S>;
export const ShareIcon = (p: P) => <S {...p}><path d="M12 15V3.500M8 7l4-3.500L16 7M7 11H5v10h14V11h-2" /></S>;
export const Star = ({ on, className = "size-5" }: P & { on: boolean }) => (
  <svg viewBox="0 0 24 24" className={`${className} shrink-0`} fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.900l-5.300 2.800 1.100-5.900L3.500 9.700l5.900-.8z" /></svg>
);

const art: Record<string, React.ReactNode> = {
  cement: <><path d="M8 7c4-1.500 12-1.500 16 0l1.500 19c-5 1.500-14 1.500-19 0z" /><path d="M8 7c-1-1 0-2.500 1-2.500h14c1 0 2 1.500 1 2.500M11 14h10M12 19h8" /></>,
  steel: <><path d="M4 24 22 6M9 27 27 9M14 29 29 14" /><path d="m7 19 2 2m2-6 2 2m2-6 2 2m2-6 2 2" /></>,
  sand: <><path d="M3 26 13 11l6 8 3-4 7 11z" /><path d="M11 20v.1M15 23v.1M20 22v.1M8 24v.1M24 24v.1" /></>,
  bricks: <><path d="M4 8h24v16H4zM4 13.300h24M4 18.600h24M12 8v5.300M20 8v5.300M8 13.300v5.300M16 13.300v5.300M24 13.300v5.300M12 18.600V24M20 18.600V24" /></>,
  plumbing: <><path d="M4 9h13a6 6 0 0 1 6 6v13M4 17h9a2 2 0 0 1 2 2v9" /><path d="M4 7v12M13 28h12" /></>,
  paint: <><path d="M7 11h16v16H7z" /><path d="M7 14h16M9 11a6 6 0 0 1 12 0M19 14v5a1.500 1.500 0 0 1-3 0v-5" /></>,
  tiles: <><path d="M5 5h22v22H5zM16 5v22M5 16h22" /><path d="m5 10 5-5M16 10l5-5M5 21l5-5M16 21l5-5" /></>,
  electrical: <><path d="M12 24h8M13 28h6M11 20c-3-2-4-4.500-4-7a9 9 0 0 1 18 0c0 2.500-1 5-4 7z" /><path d="M16 20v-6m-3-1 3 1 3-1" /></>,
  hardware: <><path d="m6 26 11-11M14 8l10 10 3-3-4-4 1-3-5-4-3 1z" /></>,
};
export function MaterialArt({ slug, src, className = "size-14" }: { slug: string; src?: string; className?: string }) {
  // Photos come from the shop's own storage, already sized on upload.
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt="" loading="lazy" decoding="async" className={`${className} shrink-0 rounded-md object-cover`} />;
  return (
    <span className={`${className} grid shrink-0 place-items-center rounded-md bg-deep`} aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="size-3/5">{art[slug] ?? art.hardware}</svg>
    </span>
  );
}
