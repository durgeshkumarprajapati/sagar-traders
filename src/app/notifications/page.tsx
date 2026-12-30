import Link from "next/link";
import { redirect } from "next/navigation";
import { markAllRead } from "@/app/actions/auth";
import { ActionButton } from "@/components/form";
import { PushToggle } from "@/components/pwa";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, Page } from "@/components/ui";
import { getProfile } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { env } from "@/lib/env";
import { dateTime } from "@/lib/format";
import type { Key, Params } from "@/lib/i18n";
import { getT } from "@/lib/locale";

export const generateMetadata = async () => ({ title: (await getT()).t("notifications") });
export default async function Notifications() {
  const [me, { t, l }] = await Promise.all([getProfile(), getT()]);
  if (!me) redirect("/login?next=/notifications");
  const list = await run<{ id: number; kind: string; params: Params; url: string; read_at: string | null; created_at: string }[]>(db().from("notifications").select("*").eq("user_id", me.id).order("id", { ascending: false }).limit(60));
  return (
    <Page title={t("notifications")} wide={false} side={list.some((n) => !n.read_at) && <ActionButton className="btn btn-small" action={markAllRead}>{t("mark_all_read")}</ActionButton>}>
      <AutoRefresh />
      <PushToggle publicKey={env.vapid.publicKey} compact />
      {list.length ? <ul className="rows panel py-0">{list.map((n) => <li key={n.id}><Link href={n.read_at ? n.url : `${n.url}?n=${n.id}`} prefetch={false} className={`-mx-4 block border-l-4 px-4 py-3.5 hover:bg-lift ${n.read_at ? "border-transparent" : "border-white"}`}>{!n.read_at && <span className="sr-only">{t("unread")}. </span>}<b className="block">{t(`n_${n.kind}_title` as Key, n.params)}</b><span className="block">{t(`n_${n.kind}_body` as Key, n.params)}</span><span className="num">{dateTime(n.created_at, l)}</span></Link></li>)}</ul> : <Empty text={t("no_notifications")} />}
    </Page>
  );
}
