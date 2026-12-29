-- Material categories and a starter material list. Safe to run on the real project.
insert into public.categories (slug, name_en, name_hi, sort) values
 ('cement','Cement','सीमेंट',1),('steel','TMT steel','सरिया',2),('sand','Sand and aggregate','रेत और गिट्टी',3),
 ('bricks','Bricks and blocks','ईंट और ब्लॉक',4),('plumbing','Pipes and plumbing','पाइप और प्लंबिंग',5),
 ('paint','Paint and putty','पेंट और पुट्टी',6),('tiles','Tiles','टाइल्स',7),('electrical','Electrical','बिजली का सामान',8),
 ('hardware','Hardware','हार्डवेयर',9)
on conflict (slug) do nothing;

insert into public.materials (category_id, name_en, name_hi, brand, unit, keywords, hsn, gst_rate)
select c.id, v.en, v.hi, v.brand, v.unit, v.kw, v.hsn, v.gst from (values
 ('cement','UltraTech PPC cement 50 kg','अल्ट्राटेक पीपीसी सीमेंट 50 किलो','UltraTech','bag','ultratech siment cement bori','2523',18),
 ('cement','ACC Gold cement 50 kg','एसीसी गोल्ड सीमेंट 50 किलो','ACC','bag','acc siment cement bori','2523',18),
 ('cement','Ambuja Plus cement 50 kg','अंबुजा प्लस सीमेंट 50 किलो','Ambuja','bag','ambuja siment cement bori','2523',18),
 ('steel','TMT bar Fe 500D 8 mm','टीएमटी सरिया Fe 500D 8 मिमी','','kg','sariya saria rod loha rebar 8mm','7214',18),
 ('steel','TMT bar Fe 500D 12 mm','टीएमटी सरिया Fe 500D 12 मिमी','','kg','sariya saria rod loha rebar 12mm','7214',18),
 ('sand','River sand','नदी की रेत','','cft','ret reti balu baalu sand','2505',5),
 ('sand','Crushed stone 20 mm','गिट्टी 20 मिमी','','cft','gitti giti aggregate stone 20mm','2517',5),
 ('bricks','Red clay brick','लाल ईंट','','piece','eent int eet brick lal','6901',12),
 ('bricks','Fly ash brick','फ्लाई ऐश ईंट','','piece','eent int fly ash brick','6815',12),
 ('paint','White wall putty 40 kg','सफेद वॉल पुट्टी 40 किलो','','bag','putti putty wall care','3214',18),
 ('plumbing','CPVC pipe 1 inch, 3 metre','सीपीवीसी पाइप 1 इंच, 3 मीटर','','piece','pipe paip cpvc plumbing nal','3917',18),
 ('hardware','Binding wire','बाइंडिंग तार','','kg','taar tar wire binding','7217',18)
) v(cat,en,hi,brand,unit,kw,hsn,gst) join public.categories c on c.slug = v.cat
where not exists (select 1 from public.materials m where m.name_en = v.en);
