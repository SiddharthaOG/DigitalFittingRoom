-- Idempotent mock/demo catalogue seed. Provider image IDs intentionally remain NULL.
INSERT INTO garments (garment_id,title,image_url,provider_image_id,style_tag,size_chart,sizes,active,display_order)
VALUES
('garment-001','The Everyday Tee','https://digital-fitting-room.vercel.app/editorial/tshirt-front.webp',NULL,'everyday',
 '{"unit":"cm","sizes":{"S":{"shoulder":42,"waist":96,"hem":98},"M":{"shoulder":44,"waist":102,"hem":104},"L":{"shoulder":46,"waist":108,"hem":110},"XL":{"shoulder":48,"waist":114,"hem":116}}}'::jsonb,
 ARRAY['S','M','L','XL'],TRUE,10),
('garment-002','The Oversized Tee','https://digital-fitting-room.vercel.app/editorial/tshirt-hanger.webp',NULL,'oversized',
 '{"unit":"cm","sizes":{"S":{"shoulder":48,"waist":108,"hem":110},"M":{"shoulder":50,"waist":114,"hem":116},"L":{"shoulder":52,"waist":120,"hem":122},"XL":{"shoulder":54,"waist":126,"hem":128}}}'::jsonb,
 ARRAY['S','M','L','XL'],TRUE,20)
ON CONFLICT (garment_id) DO UPDATE SET title=EXCLUDED.title,image_url=EXCLUDED.image_url,
 style_tag=EXCLUDED.style_tag,size_chart=EXCLUDED.size_chart,sizes=EXCLUDED.sizes,
 active=TRUE,display_order=EXCLUDED.display_order,updated_at=NOW();
