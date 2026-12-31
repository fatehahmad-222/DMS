-- Change pack_size from numeric to text to allow alphanumeric values
alter table products alter column pack_size type text;
update products set pack_size = pack_size::text where pack_size is not null;
-- Remove not null constraint since text can be empty initially, will be set in API
alter table products alter column pack_size drop not null;
comment on column products.pack_size is 'Pack size (alphanumeric, e.g. "12", "box", "2x")';