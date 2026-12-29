-- DEMO ONLY. Made-up suppliers and rates so the app looks alive in a client demo.
-- Never run this on the live project.
insert into public.suppliers (name, name_hi, contact_name, phone, address, delivery_fee, urgent_fee, normal_hours, urgent_hours, upi_id)
select * from (values
 ('Demo Cement House','डेमो सीमेंट हाउस','Demo contact 1','9000000001','Demo address, Raipur',30000::bigint,20000::bigint,24,6,'demo1@upi'),
 ('Demo Steel and Cement','डेमो स्टील एंड सीमेंट','Demo contact 2','9000000002','Demo address, Raipur',0::bigint,50000::bigint,48,12,'demo2@upi'),
 ('Demo Building Supply','डेमो बिल्डिंग सप्लाई','Demo contact 3','9000000003','Demo address, Raipur',50000::bigint,30000::bigint,36,8,'demo3@upi')
) v where not exists (select 1 from public.suppliers where name like 'Demo %');

insert into public.offers (supplier_id, material_id, supplier_rate, commission, min_qty)
select s.id, m.id, v.rate, v.comm, v.minq from (values
 ('Demo Cement House','UltraTech PPC cement 50 kg',28500,100,10),('Demo Steel and Cement','UltraTech PPC cement 50 kg',28900,100,5),
 ('Demo Building Supply','UltraTech PPC cement 50 kg',29200,200,1),
 ('Demo Cement House','ACC Gold cement 50 kg',30200,200,10),('Demo Building Supply','ACC Gold cement 50 kg',29800,300,1),
 ('Demo Cement House','Ambuja Plus cement 50 kg',29500,200,10),
 ('Demo Steel and Cement','TMT bar Fe 500D 8 mm',5650,150,50),('Demo Building Supply','TMT bar Fe 500D 8 mm',5720,180,25),
 ('Demo Steel and Cement','TMT bar Fe 500D 12 mm',5500,150,50),
 ('Demo Building Supply','River sand',5200,300,100),('Demo Building Supply','Crushed stone 20 mm',4100,300,100),
 ('Demo Building Supply','Red clay brick',620,30,1000),('Demo Building Supply','Fly ash brick',480,30,1000),
 ('Demo Cement House','White wall putty 40 kg',76000,2000,1),('Demo Building Supply','CPVC pipe 1 inch, 3 metre',41000,1500,1),
 ('Demo Steel and Cement','Binding wire',7200,300,5)
) v(sup,mat,rate,comm,minq) join public.suppliers s on s.name = v.sup join public.materials m on m.name_en = v.mat
on conflict (supplier_id, material_id) do nothing;
