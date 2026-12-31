/** Business rules in the database. Needs a scratch Postgres: PGURL=postgres://postgres@localhost:5432 npm test */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

const url = process.env.PGURL;
describe.skipIf(!url)("database rules", () => {
  let pool: pg.Pool, client: string, other: string, admin: string, driver: string, sup: string, cement: string;
  const one = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows[0] as T;
  const user = async (role: string, phone: string, supplier: string | null = null) => {
    const { id } = await one<{ id: string }>("insert into auth.users default values returning id");
    await pool.query("insert into profiles (id, role, full_name, phone, supplier_id) values ($1,$2,$2,$3,$4)", [id, role, phone, supplier]);
    return id;
  };
  // 20 bags x 286 + 300 delivery = 6,020
  const body = (over: object = {}) => ({ supplier_id: sup, items: [{ offer_id: cement, qty: 20 }], expected_total: 602000, payment_mode: "cod", pay_now: 120400, delivery_type: "normal",
    contact_name: "Client", contact_phone: "9000000009", address: "Some site address", pincode: "492001", idempotency_key: randomUUID(), ...over });
  const place = async (over: object = {}, who = client) => (await one<{ id: string }>("select place_order($1,$2) id", [who, body(over)])).id;
  const order = (id: string) => one<Record<string, never>>("select *, paid::int, refund_due::int, refunded::int, total::int, supplier_total::int, commission_total::int, cash_with_supplier::int from orders where id=$1", [id]);
  let n = 0;
  const pay = async (id: string, amount?: number) => {
    const next = (await one<{ p: { kind: string; amount: number } }>("select next_payment($1,(select customer_id from orders where id=$1)) p", [id])).p, r = `order_${++n}`;
    await pool.query("insert into payments (order_id, kind, amount, rzp_order_id) values ($1,$2,$3,$4)", [id, next.kind, next.amount, r]);
    return (await one<{ r: Record<string, unknown> }>("select record_payment($1,$2,$3,'upi',100) r", [r, `pay_${n}`, amount ?? next.amount])).r;
  };
  const move = async (id: string, who: string, to: string, o: { note?: string; code?: string; cash?: string; trip?: boolean } = {}) =>
    (await one<{ r: { error?: string } }>("select transition_order($1,$2,$3,$4,$5,$6,$7,$8,$9) r", [id, who, to, o.note ?? "", o.code ?? null, o.cash ?? null, ...(to === "dispatched" && o.trip !== false ? ["cg04ab1234", "Ravi", "9000000001"] : [null, null, null])])).r;
  const deliver = async (id: string) => { await move(id, driver, "accepted"); await move(id, driver, "dispatched"); return move(id, driver, "delivered", { code: (await order(id)).delivery_code }); };

  beforeAll(async () => {
    execFileSync("scripts/test-db.sh", { env: { ...process.env, PGURL: url }, stdio: "pipe" });
    pool = new pg.Pool({ connectionString: `${url}/sagar_test` });
    sup = (await one<{ id: string }>("select id from suppliers where name='Demo Cement House'")).id;
    cement = (await one<{ id: string }>("select o.id from offers o join materials m on m.id=o.material_id where o.supplier_id=$1 and m.name_en like 'UltraTech%'", [sup])).id;
    client = await user("customer", "9000000009"); other = await user("customer", "9000000008"); admin = await user("admin", "9000000007"); driver = await user("supplier", "9000000001", sup);
  });
  afterAll(() => pool?.end());

  it("prices an order as supplier rate + commission", async () => {
    const o = await order(await place());
    expect([o.supplier_total, o.commission_total]).toEqual([570000, 2000]);
  });
  it("gives one order when the same checkout is sent twice at once", async () => {
    const key = randomUUID();
    const ids = await Promise.all([1, 2, 3].map(() => place({ idempotency_key: key })));
    expect(new Set(ids).size).toBe(1);
  });
  it.each<[string, Record<string, unknown>]>([
    ["ADVANCE_TOO_LOW", { pay_now: 120300 }], ["ADVANCE_TOO_HIGH", { pay_now: 700000 }], ["PRICE_CHANGED", { expected_total: 1 }], ["OUT_OF_AREA", { pincode: "110001" }],
    ["BAD_QUANTITY", { items: "HALF" }], ["BELOW_MIN_QTY", { items: "ONE" }], ["ITEM_UNAVAILABLE", { items: "OTHER" }], ["EMPTY_CART", { items: [] }],
  ])("refuses with %s", async (code, over) => {
    const elsewhere = (await one<{ id: string }>("select id from offers where supplier_id<>$1 limit 1", [sup])).id;
    const items = { HALF: [{ offer_id: cement, qty: 20.5 }], ONE: [{ offer_id: cement, qty: 1 }], OTHER: [{ offer_id: elsewhere, qty: 5000 }] }[String(over.items)] ?? over.items;
    await expect(place({ ...over, ...(items ? { items } : {}) })).rejects.toThrow(code);
  });
  it("records a payment once even when browser and webhook both report it", async () => {
    const id = await place(), r = await pay(id);
    expect(r).toMatchObject({ first_time: true, newly_placed: true });
    const again = await Promise.all([1, 2].map(() => one<{ r: object }>("select record_payment($1,$2,120400,'upi',100) r", [`order_${n}`, `pay_${n}`])));
    for (const a of again) expect(a.r).toMatchObject({ first_time: false, newly_placed: false });
    expect(await order(id)).toMatchObject({ status: "placed", paid: 120400 });
  });
  it("refuses a payment of the wrong amount", async () => { await expect(pay(await place(), 100)).rejects.toThrow("AMOUNT_MISMATCH"); });
  it("keeps clients and suppliers inside their own orders and steps", async () => {
    const id = await place();
    await expect(move(id, driver, "accepted")).rejects.toThrow("ORDER_NOT_FOUND"); // unpaid orders are invisible to suppliers
    await pay(id);
    await expect(move(id, other, "cancelled")).rejects.toThrow("ORDER_NOT_FOUND");
    await expect(move(id, client, "delivered")).rejects.toThrow("STATUS_CHANGED");
    await expect(move(id, driver, "delivered", { code: "0000" })).rejects.toThrow("STATUS_CHANGED");
    await expect(move(id, driver, "rejected")).rejects.toThrow("REASON_REQUIRED");
    await move(id, driver, "accepted");
    await expect(move(id, client, "cancelled")).rejects.toThrow("STATUS_CHANGED");
  });
  it("needs the vehicle and driver before dispatch", async () => {
    const id = await place(); await pay(id); await move(id, driver, "accepted");
    await expect(move(id, driver, "dispatched", { trip: false })).rejects.toThrow("DRIVER_REQUIRED");
    await move(id, driver, "dispatched");
    expect(await order(id)).toMatchObject({ vehicle_no: "CG04AB1234", driver_phone: "9000000001" });
    await move(id, admin, "cancelled", { note: "test over" });
  });
  it("stops orders to a PIN code that is switched off", async () => {
    await pool.query("update service_pincodes set is_active=false where pincode='492001'");
    await expect(place()).rejects.toThrow("OUT_OF_AREA");
    await pool.query("update service_pincodes set is_active=true where pincode='492001'");
  });
  describe("reassigning", () => {
    type Opt = { supplier_id: string; payout: number; margin: number };
    const options = async (id: string) => (await pool.query("select supplier_id, payout::int, margin::int from reassign_options($1)", [id])).rows as Opt[];
    const give = (id: string, o: Opt, who = admin) => one("select reassign_order($1,$2,$3,$4)", [id, who, o.supplier_id, o.payout]);
    const refused = async () => { const id = await place(); await pay(id); await move(id, driver, "rejected", { note: "No stock" }); return id; };
    it("moves a refused order, keeps the client's price and fixes the supplier's payout", async () => {
      const id = await refused(), before = await order(id), list = await options(id);
      // steel shop: 20 x 289 + free delivery = 5,780 (margin 240); building supply: 20 x 292 + 500 = 6,340 (margin −320)
      expect(list.map((o) => [o.payout, o.margin])).toEqual([[578000, 24000], [634000, -32000]]);
      await expect(give(id, list[0], client)).rejects.toThrow("NOT_ALLOWED");
      await expect(give(id, { ...list[0], payout: 1 })).rejects.toThrow("REASSIGN_CHANGED");
      await give(id, list[0]);
      const o = await order(id);
      expect(o).toMatchObject({ status: "placed", supplier_id: list[0].supplier_id, total: before.total, paid: before.paid, refund_due: 0, supplier_total: 578000, commission_total: 24000, cancel_reason: "" });
      await expect(move(id, driver, "accepted")).rejects.toThrow("ORDER_NOT_FOUND"); // the first supplier is out
      const steel = await user("supplier", "9000000002", list[0].supplier_id);
      await move(id, steel, "accepted"); await move(id, steel, "dispatched"); await move(id, steel, "delivered", { code: String(o.delivery_code) });
      const due = await one("select net_amount::int, delivery_amount::int from settlement_due((now() at time zone 'Asia/Kolkata')::date) where supplier_id=$1", [list[0].supplier_id]);
      expect(due).toEqual({ net_amount: 578000 - 481600, delivery_amount: 0 });
      await one("select create_settlement($1,$2,(now() at time zone 'Asia/Kolkata')::date,$3,'upi','UTR0','')", [admin, list[0].supplier_id, 96400]);
    });
    it("gives an order to a supplier with no listed rate, at the agreed rate, without showing that rate to clients", async () => {
      const id = await place(); await pay(id); const before = await order(id); // still waiting: the supplier never answered
      const fresh = (await one<{ id: string }>("insert into suppliers (name, phone) values ('New Yard', '9000000077') returning id")).id;
      expect((await options(id)).some((x) => x.supplier_id === fresh)).toBe(false);
      const item = (await one<{ id: string }>("select id from order_items where order_id=$1", [id])).id;
      const to = (rates: object, delivery: number | null = 10000, sup_ = fresh, who = admin) => one<{ was: string }>("select reassign_order_to($1,$2,$3,$4,$5) was", [id, who, sup_, rates, delivery]);
      await expect(to({ [item]: 28000 }, 10000, fresh, client)).rejects.toThrow("NOT_ALLOWED");
      await expect(to({})).rejects.toThrow("RATE_REQUIRED"); await expect(to({ [item]: 28000 }, null)).rejects.toThrow("RATE_REQUIRED");
      await expect(to({ [item]: 28000 }, 0, sup)).rejects.toThrow("SUPPLIER_NOT_FREE");
      expect((await to({ [item]: 28000 })).was).toBe(sup);
      expect(await order(id)).toMatchObject({ status: "placed", supplier_id: fresh, total: before.total, paid: before.paid, supplier_total: 20 * 28000, commission_total: before.total - 20 * 28000 - 10000 });
      expect((await one<{ n: number }>("select count(*)::int n from public_offers where supplier_id=$1", [fresh])).n).toBe(0);
      expect((await one<{ w: string | null }>("select waiting_since w from order_list where id=$1", [id])).w).not.toBeNull();
      // and on to another supplier afterwards, at listed rates
      await give(id, (await options(id))[0]); await move(id, client, "cancelled");
    });
    it("allows a loss the admin accepted, and never after a refund", async () => {
      const id = await refused(); await give(id, (await options(id))[1]);
      expect(await order(id)).toMatchObject({ commission_total: -32000, status: "placed" });
      await move(id, client, "cancelled"); expect((await order(id)).refund_due).toBe(120400);
      const back = await refused(), list = await options(back);
      await one("select begin_refund($1,$2) r", [back, admin]);
      await expect(give(back, list[0])).rejects.toThrow("STATUS_CHANGED");
    });
    it("lets a client take a refund instead of waiting", async () => { const id = await refused(); await move(id, client, "cancelled"); expect(await order(id)).toMatchObject({ status: "cancelled", refund_due: 120400 }); });
    it("offers nobody who lacks the material", async () => {
      const id = await refused(); await pool.query("update offers set in_stock=false where supplier_id<>$1", [sup]);
      expect(await options(id)).toEqual([]); await pool.query("update offers set in_stock=true");
    });
  });
  it("locks the delivery code after five wrong tries, and the admin can still finish", async () => {
    const id = await place(); await pay(id); await move(id, driver, "accepted"); await move(id, driver, "dispatched");
    const code = String((await order(id)).delivery_code), wrong = code === "1111" ? "2222" : "1111";
    for (let i = 0; i < 5; i++) expect(await move(id, driver, "delivered", { code: wrong })).toEqual({ error: "WRONG_CODE" });
    await expect(move(id, driver, "delivered", { code })).rejects.toThrow("CODE_LOCKED");
    await expect(move(id, admin, "delivered")).rejects.toThrow("CASH_HOLDER_REQUIRED");
    await move(id, admin, "delivered", { cash: "admin" });
    expect(await order(id)).toMatchObject({ status: "delivered", paid: 602000, cash_with_supplier: 0 });
    await pool.query("update orders set status='cancelled', paid=refunded where id=$1", [id]); // keep it out of the settlement test
  });
  it("refunds a cancelled order once, and money that arrives late", async () => {
    const id = await place(); await pay(id); await move(id, client, "cancelled");
    expect((await order(id)).refund_due).toBe(120400);
    const a = (await one<{ r: { id: string }[] }>("select begin_refund($1,$2) r", [id, admin])).r, b = (await one<{ r: { id: string }[] }>("select begin_refund($1,$2) r", [id, admin])).r;
    expect(a).toHaveLength(1); expect(b[0].id).toBe(a[0].id); // a retry reuses the same key
    await pool.query("select finish_refund($1,false,null)", [a[0].id]);
    expect((await order(id)).refund_due).toBe(120400); // a failed refund is owed again
    const c = (await one<{ r: { id: string }[] }>("select begin_refund($1,$2) r", [id, admin])).r;
    await pool.query("select finish_refund($1,true,'rfnd_1')", [c[0].id]); await pool.query("select finish_refund($1,true,'rfnd_1')", [c[0].id]);
    expect(await order(id)).toMatchObject({ refund_due: 0, refunded: 120400 });
    await expect(one("select begin_refund($1,$2) r", [id, client])).rejects.toThrow("NOT_ALLOWED");
    const late = await place();
    await pool.query("insert into payments (order_id, kind, amount, rzp_order_id) values ($1,'advance',120400,'late')", [late]);
    await move(late, client, "cancelled"); await one("select record_payment('late','pay_late',120400,'upi',0) r");
    expect(await order(late)).toMatchObject({ status: "cancelled", refund_due: 120400 });
  });
  it("settles the day: goods + delivery − cash the supplier holds, once only", async () => {
    const cod = await place(), full = await place({ payment_mode: "full" });
    await pay(cod); await pay(full); await deliver(cod); await deliver(full);
    const due = () => one<{ goods_amount: number; cash_with_supplier: number; net_amount: number }>("select goods_amount::int, cash_with_supplier::int, net_amount::int from settlement_due((now() at time zone 'Asia/Kolkata')::date)");
    // goods 2 x 5,700 + delivery 2 x 300 − cash 4,816
    expect(await due()).toEqual({ goods_amount: 1140000, cash_with_supplier: 481600, net_amount: 718400 });
    const settle = (amt: number) => one("select create_settlement($1,$2,(now() at time zone 'Asia/Kolkata')::date,$3,'upi','UTR1','')", [admin, sup, amt]);
    await expect(settle(1)).rejects.toThrow("SETTLEMENT_CHANGED");
    const both = await Promise.allSettled([settle(718400), settle(718400)]);
    expect(both.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await due()).toBeUndefined();
  });
  describe("supplier products", () => {
    const send = (over: object = {}, who = driver) => one<{ id: string }>("select submit_offer_request($1,$2) id", [who, { supplier_rate: 30000, min_qty: 5, ...over }]).then((r) => r.id);
    const approve = (id: string, commission: number | null, p: object = {}, who = admin) => one("select approve_offer_request($1,$2,$3,$4)", [who, id, commission, p]);
    const seen = (name: string) => one<{ sell_price: number; min_qty: string }>("select sell_price::int, min_qty from public_offers where supplier_id=$1 and name_en=$2", [sup, name]);
    const fresh = async () => { const c = await one<{ id: string }>("select id from categories where slug='tiles'"); return { category_id: c.id, name_en: "Floor tile 2x2", unit: "piece" }; };
    it("keeps a new product from clients until it is approved with a commission", async () => {
      const cat = await fresh(), id = await send(cat);
      expect(await seen("Floor tile 2x2")).toBeUndefined();
      await expect(approve(id, 500, { ...cat, gst_rate: 18 }, driver)).rejects.toThrow("NOT_ALLOWED");
      await expect(approve(id, null, { ...cat, gst_rate: 18 })).rejects.toThrow("COMMISSION_REQUIRED");
      const twice = await Promise.allSettled([approve(id, 500, { ...cat, gst_rate: 18 }), approve(id, 900, { ...cat, gst_rate: 18 })]);
      expect(twice.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect([30500, 30900]).toContain((await seen("Floor tile 2x2")).sell_price);
      expect((await one<{ n: number }>("select count(*)::int n from materials where name_en='Floor tile 2x2'")).n).toBe(1);
    });
    it("keeps the old rate live during a rate change, and after a refusal", async () => {
      const m = await one<{ material_id: string }>("select material_id from offers where id=$1", [cement]), name = "UltraTech PPC cement 50 kg", before = (await seen(name)).sell_price;
      await expect(send({ material_id: m.material_id, supplier_rate: 28500, min_qty: 10 })).rejects.toThrow("NO_CHANGE");
      const id = await send({ material_id: m.material_id });
      await expect(send({ material_id: m.material_id })).rejects.toThrow("REQUEST_PENDING");
      expect((await seen(name)).sell_price).toBe(before);
      await expect(one("select reject_offer_request($1,$2,'')", [admin, id])).rejects.toThrow("REASON_REQUIRED");
      await one("select reject_offer_request($1,$2,'Too high')", [admin, id]);
      expect((await seen(name)).sell_price).toBe(before);
      await expect(approve(id, 100)).rejects.toThrow("REQUEST_DONE");
      const next = await send({ material_id: m.material_id, supplier_rate: 28000 }); await approve(next, 800);
      expect(await seen(name)).toMatchObject({ sell_price: 28800, min_qty: "5.00" });
      await pool.query("update offers set supplier_rate=28500, commission=100, min_qty=10 where id=$1", [cement]); // the tests below expect the usual rate
    });
    it("adds a photo to a listed product only after approval, and keeps the live rate", async () => {
      const m = await one<{ material_id: string }>("select material_id from offers where id=$1", [cement]), name = "UltraTech PPC cement 50 kg";
      const photo = async () => (await one<{ image_url: string }>("select image_url from public_offers where supplier_id=$1 and name_en=$2", [sup, name])).image_url;
      const only = (image_url: string) => send({ material_id: m.material_id, supplier_rate: 28500, min_qty: 10, image_url });
      const a = await only("https://x/1.jpg"); expect(await photo()).toBe("");
      await pool.query("update offers set supplier_rate=28600, in_stock=false where id=$1", [cement]); // the admin changes the rate meanwhile
      await approve(a, 100, { use_photo: true }); expect(await photo()).toBe("https://x/1.jpg");
      expect(await one("select supplier_rate::int, in_stock from offers where id=$1", [cement])).toEqual({ supplier_rate: 28600, in_stock: false });
      await pool.query("update offers set supplier_rate=28500, in_stock=true where id=$1", [cement]);
      await approve(await only("https://x/2.jpg"), 100, { use_photo: false }); expect(await photo()).toBe("https://x/1.jpg");
      await approve(await only("https://x/3.jpg"), 100, { use_photo: false, image_url: "https://x/admin.jpg" }); expect(await photo()).toBe("https://x/admin.jpg");
      await expect(only("")).rejects.toThrow("NO_CHANGE");
    });
    it("matches a product to one already listed, but never across units", async () => {
      const cat = await fresh(), acc = await one<{ id: string }>("select id from materials where name_en like 'ACC Gold%'"), a = await send({ ...cat, name_en: "acc gold", unit: "bag", supplier_rate: 29000 }), b = await send({ ...cat, name_en: "acc loose", unit: "kg" });
      await expect(approve(b, 100, { use_material_id: acc.id })).rejects.toThrow("UNIT_MISMATCH");
      await approve(a, 200, { use_material_id: acc.id });
      expect((await seen("ACC Gold cement 50 kg")).sell_price).toBe(29200);
      expect((await one<{ n: number }>("select count(*)::int n from materials where name_en='acc gold'")).n).toBe(0);
      const rival = await user("supplier", "9000000003", (await one<{ id: string }>("select id from suppliers where name='Demo Building Supply'")).id);
      await expect(one("select withdraw_offer_request($1,$2)", [rival, b])).rejects.toThrow("REQUEST_DONE");
      await one("select withdraw_offer_request($1,$2)", [driver, b]);
      await expect(approve(b, 100, { ...cat, gst_rate: 18 })).rejects.toThrow("REQUEST_DONE");
      await expect(send({ ...cat, min_qty: 1.5 })).rejects.toThrow("BAD_QUANTITY"); await expect(send(cat, client)).rejects.toThrow("NOT_ALLOWED");
    });
  });
  it("reports commission by day and by supplier, with matching totals", async () => {
    type R = { orders: number; value: number; delivered: number; refused: number; commission: number; fee: number; online: number; cash: number; settled: number; by_day: { day: string; commission: number; orders: number }[]; by_supplier: { id: string; orders: number; delivered: number; refused: number; commission: number }[] };
    const report = async (from: string | null, supplier: string | null = null) => (await one<{ r: R }>("select admin_report($1, (now() at time zone 'Asia/Kolkata')::date, $2) r", [from, supplier])).r;
    // spread the two settled orders over two days
    await pool.query("update orders set delivered_at = delivered_at - interval '3 days' where id = (select id from orders where status='delivered' and payment_mode='full' limit 1)");
    const all = await report(null), sum = (rows: Record<string, unknown>[], k: string) => rows.reduce((n, x) => n + Number(x[k]), 0);
    const real = await one<{ c: number; n: number; p: number }>("select sum(commission_total)::int c, count(*)::int n, (select count(*)::int from orders where placed_at is not null) p from orders where status='delivered'");
    expect([all.commission, all.delivered, all.orders]).toEqual([real.c, real.n, real.p]);
    expect(all.by_day.length).toBe(2);
    for (const k of ["commission", "orders", "delivered"]) { expect(sum(all.by_day, k)).toBe(all[k as "orders"]); expect(sum(all.by_supplier, k)).toBe(all[k as "orders"]); }
    const one_ = await report(null, sup), row = all.by_supplier.find((x) => x.id === sup)!;
    expect(one_.by_supplier).toHaveLength(1); expect([one_.commission, one_.orders]).toEqual([row.commission, row.orders]);
    // refusals stay with the supplier who refused, though some of those orders moved to others
    const refusals = await one<{ n: number }>("select count(*)::int n from order_events where status='rejected'");
    expect(row.refused).toBe(refusals.n); expect(refusals.n).toBeGreaterThan(0);
    const today = (await one<{ d: string }>("select ((now() at time zone 'Asia/Kolkata')::date)::text d")).d, now_ = await report(today);
    expect(now_.delivered).toBe(all.delivered - 1);
    expect(all.settled).toBe(Number((await one<{ s: string }>("select sum(net_amount) s from settlements")).s));
  });
  describe("easier orders", () => {
    const day = async (n: number) => (await one<{ d: string }>("select ((now() at time zone 'Asia/Kolkata')::date + $1::int)::text d", [n])).d;
    it("accepts a delivery day the supplier can meet, and nothing sooner or stranger", async () => {
      await pool.query("update suppliers set normal_hours=24 where id=$1", [sup]);
      const id = await place({ deliver_on: await day(3), deliver_slot: "morning" });
      expect(await one("select deliver_on::text, deliver_slot from order_list where id=$1", [id])).toEqual({ deliver_on: await day(3), deliver_slot: "morning" });
      for (const bad of [{ deliver_on: await day(0) }, { deliver_on: await day(31) }, { deliver_on: await day(3), deliver_slot: "night" }, { deliver_on: await day(-5) }]) await expect(place(bad)).rejects.toThrow("BAD_DELIVERY_DAY");
      expect(await one("select deliver_on, deliver_slot from orders where id=$1", [await place({ deliver_on: "", deliver_slot: "evening" })])).toEqual({ deliver_on: null, deliver_slot: "" });
      expect(await one("select deliver_on, deliver_slot from orders where id=$1", [await place()])).toEqual({ deliver_on: null, deliver_slot: "" }); // the earlier app version sends neither
    });
    it("stops new orders while a supplier is closed, and lets open ones carry on", async () => {
      const open = await place(); await pay(open);
      const seen = () => one<{ n: number; c: number }>("select count(*) filter (where in_stock)::int n, count(*) filter (where supplier_closed)::int c from public_offers where supplier_id=$1", [sup]);
      const before = await seen(); await pool.query("update suppliers set paused_at=now() where id=$1", [sup]);
      await expect(place()).rejects.toThrow("SUPPLIER_CLOSED");
      const shut = await seen(); expect(shut.n).toBe(0); expect(shut.c).toBeGreaterThan(0);
      expect((await one<{ n: number }>("select supplier_count n from search_materials('ultratech') limit 1")).n).toBe(2);
      await move(open, driver, "accepted"); await move(open, admin, "cancelled", { note: "Client asked" });
      await pool.query("update suppliers set paused_at=null where id=$1", [sup]); expect(await seen()).toEqual(before);
      await place();
    });
    it("keeps the rate date when only the stock changes", async () => {
      const at = async () => (await one<{ u: string }>("select updated_at::text u from offers where id=$1", [cement])).u, was = await at();
      await pool.query("update offers set in_stock=false where id=$1", [cement]); await pool.query("update offers set in_stock=true where id=$1", [cement]); expect(await at()).toBe(was);
      await pool.query("update offers set supplier_rate=supplier_rate+1 where id=$1", [cement]); expect(await at()).not.toBe(was); await pool.query("update offers set supplier_rate=supplier_rate-1 where id=$1", [cement]);
    });
    it("shows a supplier only their own money, never the commission", async () => {
      type D = { earned: number; delivered: number; by_day: { earned: number; delivered: number }[]; materials: { value: number }[]; refused: number };
      const d = (await one<{ d: D }>("select supplier_dashboard($1, null, (now() at time zone 'Asia/Kolkata')::date) d", [sup])).d;
      const real = await one<{ e: number; n: number; g: number }>("select coalesce(sum(supplier_total + supplier_delivery_fee),0)::int e, count(*)::int n, coalesce(sum(supplier_total),0)::int g from orders where supplier_id=$1 and status='delivered'", [sup]);
      expect([d.earned, d.delivered]).toEqual([real.e, real.n]); expect(real.n).toBeGreaterThan(0);
      expect(d.by_day.reduce((n, x) => n + x.earned, 0)).toBe(real.e); expect(d.materials.reduce((n, x) => n + x.value, 0)).toBe(real.g);
      expect(d.refused).toBeGreaterThan(0); expect(JSON.stringify(d)).not.toMatch(/commission|sell|total/);
      expect((await one<{ d: D }>("select supplier_dashboard($1, '2020-01-01', '2020-01-02') d", [sup])).d).toMatchObject({ earned: 0, delivered: 0, by_day: [], materials: [] });
    });
  });
  describe("bulk rates, problems and alerts", () => {
    const today = "(now() at time zone 'Asia/Kolkata')::date";
    const ask = async (qty = 500, who = client) => (await one<{ id: string }>("insert into bulk_requests (customer_id, material_id, qty, pincode) values ($1,(select material_id from offers where id=$2),$3,'492001') returning id", [who, cement, qty])).id;
    const quote = async (r: string, rate = 27000, fee = 100000, days = 3, who = driver) => (await one<{ id: string }>("select send_bulk_quote($1,$2,$3,$4,$5,'') id", [who, r, rate, fee, days])).id;
    const share = (q: string, c: number | null = 50, why = "", who = admin) => pool.query("select answer_bulk_quote($1,$2,$3,$4)", [who, q, c, why]);
    const take = async (q: string, over: object = {}, who = client) => (await one<{ id: string }>("select place_bulk_order($1,$2) id", [who, { ...body(), items: undefined, quote_id: q, expected_total: 500 * 27050 + 100000, payment_mode: "full", ...over }])).id;
    it("turns an agreed bulk rate into an order that pays, delivers and settles like any other", async () => {
      const r = await ask(), q = await quote(r);
      await expect(take(q)).rejects.toThrow("QUOTE_CHANGED"); // the admin has not shown it yet
      await expect(share(q, 50, "", client)).rejects.toThrow("NOT_ALLOWED"); await share(q);
      await expect(take(q, {}, other)).rejects.toThrow("BULK_CLOSED"); await expect(take(q, { expected_total: 1 })).rejects.toThrow("QUOTE_CHANGED"); await expect(take(q, { pincode: "492004" })).rejects.toThrow("BULK_PIN");
      await expect(take(q, { payment_mode: "cod", pay_now: 100 })).rejects.toThrow("ADVANCE_TOO_LOW");
      const key = randomUUID(), id = await take(q, { idempotency_key: key }); expect(await take(q, { idempotency_key: key })).toBe(id);
      expect(await order(id)).toMatchObject({ status: "pending_payment", total: 13625000, supplier_total: 500 * 27000, commission_total: 500 * 50 });
      expect((await one<{ s: number }>("select supplier_rate::int s from offers where id=$1", [cement])).s).not.toBe(27000); // the listed rate is untouched
      await expect(take(q)).rejects.toThrow("BULK_ORDERED"); await expect(quote(r)).rejects.toThrow("BULK_CLOSED");
      await move(id, client, "cancelled"); const again = await take(q); await pay(again); // cancelled, so the request is free again
      await move(again, driver, "accepted"); await move(again, driver, "dispatched"); await move(again, driver, "delivered", { code: (await one<{ c: string }>("select delivery_code c from orders where id=$1", [again])).c });
      expect((await one<{ order_status: string }>("select order_status from bulk_request_list where id=$1", [r])).order_status).toBe("delivered");
    });
    it("takes the same accept pressed twice at once as one order", async () => {
      const q = await quote(await ask()); await share(q); const key = randomUUID();
      const [a, b] = await Promise.all([take(q, { idempotency_key: key }), take(q, { idempotency_key: key })]); expect(a).toBe(b);
      const two = await quote(await ask()); await share(two);
      const res = await Promise.allSettled([take(two), take(two)]); expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      await pool.query("update orders set status='cancelled' where status='pending_payment'");
    });
    it("sends a changed quote back to the admin, and lets old ones run out", async () => {
      const r = await ask(), q = await quote(r); await share(q); expect(await quote(r, 26500)).toBe(q);
      expect(await one("select status, commission from bulk_quotes where id=$1", [q])).toEqual({ status: "sent", commission: null });
      await expect(share(q, null, "")).rejects.toThrow("REASON_REQUIRED"); await share(q, null, "Too high"); await quote(r); await share(q);
      await pool.query(`update bulk_quotes set valid_until=${today}-1 where id=$1`, [q]); await expect(take(q)).rejects.toThrow("QUOTE_EXPIRED");
      await expect(quote(r, 27000, 0, 99)).rejects.toThrow("BAD_VALID_DAYS"); await expect(quote(r, 27000, 0, 3, client)).rejects.toThrow("NOT_ALLOWED");
    });
    it("takes one open problem per order, within a day of delivery", async () => {
      const id = await place(); await pay(id); const say = (who = client) => one<{ id: string }>("select report_problem($1,$2,'short','2 bags less',array['a.jpg']) id", [who, id]);
      await expect(say()).rejects.toThrow("STATUS_CHANGED"); await move(id, driver, "accepted"); await move(id, driver, "dispatched"); await expect(say(other)).rejects.toThrow("ORDER_NOT_FOUND");
      const p = (await say()).id; await expect(say()).rejects.toThrow("PROBLEM_OPEN"); await expect(pool.query("select resolve_problem($1,$2,'refund','x')", [client, p])).rejects.toThrow("NOT_ALLOWED");
      await pool.query("select resolve_problem($1,$2,'replacement','Sending 2 bags')", [admin, p]); await expect(pool.query("select resolve_problem($1,$2,'refund','x')", [admin, p])).rejects.toThrow("STATUS_CHANGED");
      await pool.query("update orders set status='delivered', delivered_at=now()-interval '25 hours' where id=$1", [id]); await expect(say()).rejects.toThrow("PROBLEM_LATE");
    });
    it("tells followers only when the lowest rate goes down", async () => {
      const m = (await one<{ m: string }>("select material_id m from offers where id=$1", [cement])).m, low = async () => (await one<{ p: number }>("select min(sell_price)::int p from public_offers where material_id=$1 and in_stock", [m])).p;
      const start = await low(), drops = async () => (await pool.query("select * from take_rate_drops($1)", [m])).rows as { old_price: string; new_price: string }[];
      await pool.query("insert into price_alerts (customer_id, material_id, last_price) values ($1,$2,$3)", [client, m, start]); expect(await drops()).toHaveLength(0);
      await pool.query("update offers set supplier_rate=supplier_rate-500 where id=$1", [cement]); const d = await drops(), now = await low();
      if (now < start) expect(d.map((x) => [Number(x.old_price), Number(x.new_price)])).toEqual([[start, now]]);
      expect(now).toBeLessThan(start); expect(await drops()).toHaveLength(0);
      await pool.query("update offers set supplier_rate=supplier_rate+500 where id=$1", [cement]); expect(await drops()).toHaveLength(0);
    });
    it("adds up a client's spending by site, and never shows another client's", async () => {
      type S = { total: number; delivery_fee: number; site_label: string | null; items: { amount: number }[] }[];
      const spent = async (who: string) => (await one<{ s: S }>(`select client_spending($1,null,${today}) s`, [who])).s, all = await spent(client);
      const real = await one<{ t: number; n: number }>("select sum(total)::int t, count(*)::int n from orders where customer_id=$1 and status='delivered'", [client]);
      expect([all.reduce((n, x) => n + x.total, 0), all.length]).toEqual([real.t, real.n]); for (const x of all) expect(x.items.reduce((n, i) => n + i.amount, x.delivery_fee)).toBe(x.total);
      await pool.query("insert into client_sites (customer_id,label,contact_name,contact_phone,address,pincode) values ($1,'Home','C','9000000009','Some site address','492001')", [client]);
      expect((await spent(client)).every((x) => x.site_label === "Home")).toBe(true); expect(await spent(other)).toEqual([]);
    });
  });
  it("lists every active material for search, and counts searches that found nothing", async () => {
    type C = { id: string; in_stock: boolean; min_price: number | null }[];
    const list = (await one<{ c: C }>("select search_catalogue() c")).c, n = (await one<{ n: number }>("select count(*)::int n from materials where is_active")).n;
    expect(list).toHaveLength(n);
    const old = (await pool.query("select id, min_price::int p from search_materials('',null,200)")).rows as { id: string; p: number }[];
    expect(list.filter((x) => x.in_stock).map((x) => [x.id, x.min_price]).sort()).toEqual(old.map((x) => [x.id, x.p]).sort());
    await pool.query("select log_search_miss('birla cement','close',true)"); await pool.query("select log_search_miss('birla cement','none',false)");
    expect(await one("select kind, times, by_voice from search_misses where query='birla cement'")).toEqual({ kind: "none", times: 2, by_voice: 1 });
  });
  it("gives the dashboard numbers that agree with the reports", async () => {
    type A = { by_status: Record<string, number>; modes: Record<string, number>; speeds: Record<string, number>; areas: { orders: number; value: number }[]; materials: { value: number }[]; clients: number; new_clients: number; ratings: number };
    const at = "(now() at time zone 'Asia/Kolkata')::date", a = (await one<{ a: A }>(`select admin_analytics(null, ${at}) a`)).a, r = (await one<{ r: { orders: number; value: number } }>(`select admin_report(null, ${at}) r`)).r;
    const sum = (o: Record<string, number>) => Object.values(o).reduce((n, x) => n + x, 0), live = r.orders - (a.by_status.cancelled ?? 0) - (a.by_status.rejected ?? 0);
    expect(sum(a.by_status)).toBe(r.orders); expect(sum(a.modes)).toBe(live); expect(sum(a.speeds)).toBe(live);
    expect(a.areas.reduce((n, x) => n + x.orders, 0)).toBe(live); expect(a.areas.reduce((n, x) => n + x.value, 0)).toBe(r.value);
    const goods = await one<{ g: number }>("select sum(items_total)::int g from orders where placed_at is not null and status not in ('cancelled','rejected')");
    expect(a.materials.reduce((n, x) => n + x.value, 0)).toBe(goods.g); expect([a.clients, a.new_clients, a.ratings]).toEqual([1, 1, 0]);
    expect((await one<{ a: A }>("select admin_analytics('2020-01-01','2020-01-02') a")).a).toMatchObject({ by_status: {}, materials: [], clients: 0 });
  });
  it("numbers invoices without gaps and freezes their contents", async () => {
    const rows = (await pool.query("select invoice_no, snapshot from invoices order by invoice_no")).rows;
    expect(rows.map((r) => Number(r.invoice_no.split("/")[2]))).toEqual(rows.map((_, i) => i + 1));
    expect(rows[0].invoice_no).toMatch(/^ST\/20\d\d-\d\d\/0001$/); expect(rows[0].snapshot.total).toBe(602000); expect(rows[0].invoice_no.length).toBeLessThanOrEqual(16);
  });
  it("allows one review per delivered order", async () => {
    const { id } = await one<{ id: string }>("select id from orders where status='delivered' limit 1"), open = await place();
    await one("select add_review($1,$2,5,'Good')", [id, client]); await one("select add_review($1,$2,4,'Good')", [id, client]);
    await expect(one("select add_review($1,$2,5,'')", [open, client])).rejects.toThrow("REVIEW_NOT_ALLOWED");
    expect((await one<{ c: number }>("select count(*)::int c from reviews")).c).toBe(1);
  });
  describe("offers", () => {
    let shop: string, sand: string, thin: string, k = 0;
    type D = { code: string; amount: number; note: string; more: number; more_off: number };
    const fresh = () => user("customer", `91000000${String(10 + ++k)}`);
    // sand 50 + 5 a unit, delivery 600 (urgent 300 more)
    const ask = (qty: number, over: object = {}) => ({ supplier_id: shop, items: [{ offer_id: sand, qty }], delivery_type: "normal", contact_phone: `92000000${String(10 + k)}`, address: `Plot ${k}, Offer road`, pincode: "492001", ...over });
    const deal = async (who: string, qty: number, over: object = {}) => (await one<{ d: D }>("select preview_offer($1,$2) d", [who, ask(qty, over)])).d;
    const buy = async (who: string, qty: number, over: Record<string, unknown> = {}) => {
      const d = await deal(who, qty, over), gross = (over.gross as number) ?? qty * 5500 + 60000;
      return place({ ...ask(qty, over), payment_mode: "full", pay_now: 0, expected_total: gross - d.amount, expected_discount: d.amount, ...over }, who);
    };
    beforeAll(async () => {
      shop = (await one<{ id: string }>("insert into suppliers (name, phone, delivery_fee, urgent_fee, offers_urgent) values ('Offer shop','9000000055',60000,30000,true) returning id")).id;
      const add = async (rate: number, comm: number, unit: string) => (await one<{ id: string }>("insert into offers (supplier_id, material_id, supplier_rate, commission, min_qty) select $1, id, $2, $3, 1 from materials where name_en like $4 returning id", [shop, rate, comm, unit])).id;
      sand = await add(5000, 500, "River sand%"); thin = await add(28500, 100, "UltraTech%");
    });
    it("takes the first-order offer out of the commission only", async () => {
      const c = await fresh(), d = await deal(c, 200); // goods 11,000, commission 1,000, total 11,600, fee 273.76: room is 75% of 726.24
      expect(d).toMatchObject({ code: "first", amount: 50000 });
      expect((await deal(c, 100)).amount).toBe(Math.floor((50000 - Math.ceil(610000 * 0.0236)) * 0.75 / 100) * 100); // a smaller order: less than the highest amount
      const o = await order(await buy(c, 200));
      expect(o).toMatchObject({ total: 1110000, supplier_total: 1000000, commission_total: 50000, offer_code: "first" }); expect(Number(o.supplier_delivery_fee)).toBe(60000);
    });
    it("gives nothing where the commission does not cover the payment fee", async () => {
      expect(await deal(await fresh(), 40, { items: [{ offer_id: thin, qty: 40 }] })).toMatchObject({ code: "", amount: 0, note: "none" });
    });
    it("gives the first-order offer once to a client, a phone number and an address", async () => {
      const c = await fresh(), mine = ask(200), id = await buy(c, 200);
      expect((await deal(c, 200)).note).toBe("held"); await move(id, c, "cancelled"); expect((await deal(c, 200)).code).toBe("first");
      const again = await buy(c, 200); await pay(again); expect(await deal(c, 200)).toMatchObject({ code: "", amount: 0, note: "" });
      const d = await fresh(); expect((await deal(d, 200)).code).toBe("first");
      expect((await deal(d, 200, { contact_phone: mine.contact_phone })).code).toBe(""); expect((await deal(d, 200, { address: mine.address.toUpperCase().replace(",", " -") })).code).toBe("");
    });
    it("does not give one offer to two orders sent at the same moment", async () => {
      const c = await fresh(), amount = (await deal(c, 200)).amount, b = { ...ask(200), payment_mode: "full", pay_now: 0, expected_total: 1160000 - amount, expected_discount: amount };
      expect(amount).toBe(50000); const r = await Promise.allSettled([1, 2, 3, 4, 5].map(() => place(b, c)));
      expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1); for (const x of r) if (x.status === "rejected") expect(String(x.reason)).toContain("OFFER_CHANGED");
    });
    it("covers normal delivery on a large order, not the extra for urgent", async () => {
      const c = await fresh(); await pay(await buy(c, 200));
      expect(await deal(c, 700)).toMatchObject({ code: "", more: 5000000 - 700 * 5500, more_off: 60000 });
      expect(await deal(c, 910)).toMatchObject({ code: "big", amount: 60000 });
      const o = await order(await buy(c, 910, { delivery_type: "urgent", gross: 910 * 5500 + 90000 })); expect(o.total).toBe(910 * 5500 + 30000);
    });
    it("gives the regular client offer once, after five delivered orders in the month", async () => {
      const c = await fresh(), done = async () => { const id = await buy(c, 200); await pay(id); await pool.query("update orders set status='delivered', delivered_at=now() where id=$1", [id]); };
      for (let i = 0; i < 4; i++) await done(); expect((await deal(c, 200)).code).toBe("");
      await done(); expect(await deal(c, 200)).toMatchObject({ code: "loyal", amount: 20000 }); await done(); expect((await deal(c, 200)).code).toBe("");
    });
    it("keeps the discount and the full supplier amount through payment, invoice and refund", async () => {
      const c = await fresh(), id = await buy(c, 200); await pay(id); expect(await order(id)).toMatchObject({ paid: 1110000, refund_due: 0, status: "placed" });
      await move(id, admin, "accepted"); await move(id, admin, "dispatched"); await move(id, admin, "delivered");
      expect((await one<{ s: object }>("select snapshot s from invoices where order_id=$1", [id])).s).toMatchObject({ total: 1110000, discount: 50000, offer: "first", delivery_fee: 60000, paid_online: 1110000 });
      const e = await fresh(), gone = await buy(e, 200); await pay(gone); await move(gone, e, "cancelled"); expect((await order(gone)).refund_due).toBe(1110000);
    });
    it("refuses a made-up discount, and charges an older app version the normal price", async () => {
      const c = await fresh(), b = { ...ask(200), payment_mode: "full", pay_now: 0 };
      await expect(place({ ...b, expected_total: 1160000 - 90000, expected_discount: 90000 }, c)).rejects.toThrow("OFFER_CHANGED");
      expect((await order(await place({ ...b, expected_total: 1160000 }, c))).total).toBe(1160000);
    });
    it("stops with the switch and after the last day", async () => {
      const c = await fresh();
      await pool.query("update settings set offers_until=(now() at time zone 'Asia/Kolkata')::date - 1"); expect((await deal(c, 200)).amount).toBe(0);
      await pool.query("update settings set offers_until=null, offer_first_on=false"); expect((await deal(c, 200)).amount).toBe(0); await pool.query("update settings set offer_first_on=true");
    });
    it("never leaves less than our share after the payment fee, whatever the rates and amounts", async () => {
      const bad = await one<{ n: number; given: number }>(`select count(*) filter (where d.amount > 0 and d.amount > (x.c - ceil(x.t * 0.0236)) * 0.75)::int n, count(*) filter (where d.amount > 0)::int given from
        (select g, f, c, g + f as t from (select (1000 + random() * 20000000)::bigint g, (random() * 300000)::bigint f, (random() * 600000)::bigint c from generate_series(1, 5000)) r) x
        cross join lateral (select (order_offer($1, x.g, x.f, x.c, x.t, '9299999999', 'Nowhere at all 1', '492001')->>'amount')::bigint amount) d`, [await fresh()]);
      expect(bad.n).toBe(0); expect(bad.given).toBeGreaterThan(500);
      expect((await one<{ n: number }>("select count(*)::int n from orders where offer_code <> '' and commission_total < ceil((total + discount) * 0.0236)")).n).toBe(0);
    });
  });
  it("gives browsers no access to any table, view or function", async () => {
    const t = (await pool.query("select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','v') and (has_table_privilege('anon',c.oid,'select,insert,update,delete') or has_table_privilege('authenticated',c.oid,'select,insert,update,delete'))")).rows;
    const f = (await pool.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))")).rows;
    const open = (await pool.query("select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not relrowsecurity")).rows;
    expect([t, f, open]).toEqual([[], [], []]);
    expect((await pool.query("select column_name from information_schema.columns where table_name='public_offers' and column_name in ('supplier_rate','commission')")).rows).toEqual([]);
  });
});
