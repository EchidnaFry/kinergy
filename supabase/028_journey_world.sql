-- 028: cesta z Bratislavy až do Tokia, rozdelená na 5 etáp. Spusti raz, po 022.
begin;
alter table journey_stops add route text not null default 'Európa';
update journey set title='Z Bratislavy do Tokia';
insert into journey_stops(km,name,reward,route) values
 (250,'Linz','Domáce palacinky','Európa'),
 (660,'Innsbruck','Spoločný výlet do prírody','Európa'),
 (1210,'Verona','Večer spoločenských hier','Európa'),
 (1900,'Neapol','Domáca pizza','Stredomorie'),
 (2160,'Bari','Piknik','Stredomorie'),
 (2900,'Atény','Grécky večer','Stredomorie'),
 (3400,'Solún','Zákusok podľa výberu','Stredomorie'),
 (4000,'Istanbul','Turecké sladkosti','Stredomorie'),
 (4450,'Ankara','Filmový večer','Hodvábna cesta'),
 (5700,'Tbilisi','Spoločné varenie','Hodvábna cesta'),
 (6300,'Baku','Kúpalisko alebo wellness','Hodvábna cesta'),
 (8000,'Samarkand','Večera podľa výberu','Hodvábna cesta'),
 (8300,'Taškent','Deň bez upratovania','Hodvábna cesta'),
 (9100,'Almaty','Rodinná túra','Hodvábna cesta'),
 (10100,'Urumči','Zmrzlinový pohár','Čína'),
 (11200,'Tun-chuang','Večer pod hviezdami','Čína'),
 (12900,'Si-an','Čínske jedlo','Čína'),
 (14000,'Peking','Veľký rodinný výlet','Čína'),
 (14700,'Šen-jang','Spoločné raňajky','Kórea a Japonsko'),
 (15500,'Soul','Kórejský večer','Kórea a Japonsko'),
 (15900,'Pusan','Deň pri vode','Kórea a Japonsko'),
 (16400,'Hirošima','Výlet vlakom','Kórea a Japonsko'),
 (16750,'Osaka','Sushi večer','Kórea a Japonsko'),
 (17300,'Tokio','Veľká rodinná oslava','Kórea a Japonsko')
on conflict(km) do nothing;
commit;
