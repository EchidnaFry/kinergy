# Budúce integrácie
Tok: natívna vrstva alebo serverová funkcia načíta aktivitu -> preview_activity() -> používateľ potvrdí náhľad -> server (service_role) vloží riadok so source, provider, external_id, synced_at, sync_status='synced'.
- Body, denný strop, kontrola hodnôt a prekrytia platia automaticky.
- Importovaný typ treba premapovať na Gym, Running, Walking, Cycling, Hiking alebo Other.
- Server musí sám overiť, komu aktivita patrí. Nikdy neveriť author od klienta.
- Odpojenie: zmazať riadok v external_accounts a zrušiť token; aktivity zostávajú.
- HealthKit a Health Connect vyžadujú natívnu mobilnú aplikáciu.
