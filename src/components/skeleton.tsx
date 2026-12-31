"use client";
import { usePathname } from "next/navigation";
import { useT } from "./i18n";

/** Grey shapes in the place of what is coming, so a tap answers at once. */
const B = ({ c }: { c: string }) => <span className={`bone block ${c}`} />;
const Many = ({ n, children }: { n: number; children: React.ReactNode }) => <>{Array.from({ length: n }, (_, i) => <div key={i}>{children}</div>)}</>;

export const BoardBones = ({ n = 6 }: { n?: number }) => (
  <div className="rows rounded-md border-2 border-line bg-board"><Many n={n}><div className="flex items-center gap-3 px-3 py-3 sm:gap-4 sm:px-5"><B c="size-12 shrink-0 sm:size-14" /><span className="flex-1 space-y-2"><B c="h-5 w-3/5" /><B c="h-4 w-1/4" /></span><B c="h-8 w-20 shrink-0" /></div></Many></div>
);
export const RowBones = ({ n = 6 }: { n?: number }) => (
  <div className="rows panel py-0"><Many n={n}><div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2.5 py-4"><B c="h-6 w-40 max-w-full" /><B c="h-6 w-20" /><B c="h-4 w-4/5" /><B c="h-4 w-24" /></div></Many></div>
);
const Panel = ({ n = 3 }: { n?: number }) => <div className="panel space-y-3"><B c="h-7 w-2/5" /><Many n={n}><B c="h-5 w-full" /></Many></div>;
export const DashBones = () => (
  <><div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"><Many n={4}><div className="panel space-y-2.5"><B c="h-4 w-3/5" /><B c="h-8 w-4/5" /></div></Many></div>
    <div className="mt-4 grid gap-4 lg:grid-cols-2"><Many n={2}><div className="panel"><B c="mb-4 h-6 w-2/5" /><B c="h-52 w-full" /></div></Many></div></>
);
const DetailBones = () => <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start"><div className="space-y-6"><Panel n={4} /><Panel /></div><div className="space-y-6"><Panel n={4} /><Panel n={2} /></div></div>;
const FormBones = () => <div className="panel max-w-2xl space-y-5"><Many n={4}><B c="mb-2 h-5 w-1/3" /><B c="h-12 w-full" /></Many><B c="h-12 w-32" /></div>;
const FilterBones = () => <div className="panel mb-6 grid grid-cols-2 gap-4 lg:grid-cols-[1fr_1fr_8rem]"><B c="h-12 w-full" /><B c="h-12 w-full" /><B c="col-span-2 h-12 lg:col-span-1" /></div>;
const SearchBones = () => <><B c="h-14 w-full" /><div className="my-5 flex gap-2 overflow-hidden"><Many n={6}><B c="h-10 w-24" /></Many></div></>;

const Said = ({ children }: { children: React.ReactNode }) => { const { t } = useT(); return <div role="status" aria-busy="true"><span className="sr-only">{t("loading")}</span>{children}</div>; };
/** For the part of a page that changes with a filter, a tab or a new search. */
export const Bones = ({ kind }: { kind: "board" | "rows" | "dash" }) => <Said>{kind === "board" ? <BoardBones /> : kind === "rows" ? <RowBones /> : <DashBones />}</Said>;

/** The shape of the page being opened, chosen by its address. */
export function PageBones() {
  const path = usePathname(), p = path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "[id]");
  if (p === "/") return <Said><div className="mx-auto max-w-6xl px-4 py-6 md:py-10"><div className="grid gap-8 lg:grid-cols-[5fr_6fr] lg:gap-12"><div><B c="h-28 w-4/5" /><B c="mt-5 h-14 w-full" /></div><div className="min-w-0"><B c="mb-3 h-11 w-1/2" /><div className="flex gap-3 overflow-hidden"><Many n={3}><B c="h-96 w-68" /></Many></div></div><div><B c="mb-3 h-8 w-1/2" /><div className="grid grid-cols-3 gap-2"><Many n={9}><B c="h-22 w-full" /></Many></div></div><div><B c="mb-3 h-8 w-1/2" /><BoardBones n={8} /></div></div></div></Said>;
  const body = p === "/search" ? <><SearchBones /><BoardBones /></>
    : p === "/material/[id]" ? <><B c="mb-4 h-6 w-3/5" /><div className="space-y-3"><Many n={3}><Panel /></Many></div></>
    : /^\/((admin|supplier)\/)?orders\/\[id\]$|^\/(checkout|bulk)\/|^\/cart$/.test(p) ? <DetailBones />
    : /dashboard$|^\/spending$|^\/admin\/reports$/.test(p) ? <><FilterBones /><DashBones /></>
    : /^\/(login|signup|forgot|account)$|\/new$|^\/admin\/(settings|offers|materials\/\[id\]|suppliers\/\[id\])$/.test(p) ? <FormBones />
    : p === "/calculator" ? <div className="grid gap-6 lg:grid-cols-[22rem_1fr]"><Panel n={5} /><div className="space-y-3"><Panel /><Panel /></div></div>
    : /^\/(about|legal\/.+)$/.test(p) ? <Panel n={9} />
    : p === "/admin/orders" ? <><B c="mb-4 h-12 w-full" /><RowBones /></> : <RowBones />;
  return <Said><div className={`mx-auto px-4 py-6 md:py-9 ${/^\/(account|sites|alerts)$/.test(p) ? "max-w-2xl" : "max-w-6xl"}`}><B c="mb-7 h-9 w-52 max-w-full" />{body}</div></Said>;
}
