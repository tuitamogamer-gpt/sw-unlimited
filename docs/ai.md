# AI protivnik

`server/bot.cjs` izvozi `chooseAction(view, { difficulty, memory })`. Rezultat sadrži
`action`, kratko obrazloženje `reason`, numerički rezultat, do tri alternative i
memoriju koja se može ponovno predati sljedećem pozivu. `memory` se mijenja na mjestu.
`action: null` znači da bot trenutačno nema aktivan izbor.

Bot radi isključivo nad prikazom koji vraća adapter pravila. Ne uvozi Forceteki,
ne pristupa objektu partije i ne mijenja stanje pravila. Naredbu bira iz
`legalActions`; jedini sastavljeni dio naredbe jest raspodjela štete, liječenja ili
tokena koju adapter ponovno validira.

## Razrađen sustav odluka

- **Mulligan i resursi:** traži jedinicu do cijene 2 i nastavak krivulje; pri
  resursiranju čuva rane poteze, upotrebljive karte i vrijednost ruke te smanjuje
  vrijednost preskupih ili redundantnih karata. Kasnije može preskočiti resurs.
- **Borba:** prioritet imaju vidljivi završni napad i uklanjanje jedinice koja
  odmah prijeti bazi. Procjenjuje razmjene, preživljavanje, spremnost protivnika,
  Sentinel unutar arene, Saboteur, štitove, Raid i Overwhelm.
  Ako je protivnik preuzeo inicijativu i završio akcije za ovu rundu, njegove
  spremne jedinice više se ne računaju kao neposredna prijetnja.
  Bot uzima u obzir i napad s Restore kojim može spasiti svoju bazu.
  Pri odabiru Sentinela provjerava arenu i može li protivnik i dalje zadati
  završni udarac koristeći Saboteur ili višak štete iz Overwhelma.
  Na višim težinama čuva zadnjeg Sentinela kada bi njegova pogibija otvorila
  put završnom napadu. Za napad na protivničkog Sentinela procjenjuje koliko
  dodatne štete preostale jedinice mogu nanijeti bazi nakon njegove pogibije.
- **Razvoj:** uspoređuje napad, igranje karte, deploy vođe i ostale akcije.
  Vrednuje jedinice, uklanjanje, dodatne karte, liječenje, Ambush i zaštitu baze.
  Kod poznatog iznosa izravne štete prednost daje pobjedi ili uklanjanju
  jedinice jednim udarcem. Zapovjednik i Veliki admiral mogu preskočiti
  opcionalni Ambush ako su sve vidljive razmjene nepovoljne.
- **Inicijativa:** uzima inicijativu kada preostale akcije nemaju dovoljnu vrijednost.
- **Složeni izbori:** podržava višestruke mete, potvrde, redoslijed karata,
  izbor prikazanih karata, izbornike po karti, okidače, brojeve, padajuće izbornike,
  liječenje te izravnu i indirektnu štetu. Poštuje broj ciljeva, ukupnu raspodjelu
  i zabranu viška indirektne štete na jedinici. Pamti prethodni izbor sposobnosti
  kroz sljedeće upite. Za generički izbor „Choose a unit” koristi javni tekst
  izvora kako bi razlikovao uklanjanje od pojačanja, uključujući Advantage.
  Već odabrane karte ne uključuje i isključuje u petlji. Pamti i ponavljanje
  akcije na nepromijenjenoj javnoj ploči, čak i ako engine stvori novi ID upita;
  time izbjegava ponavljanje sposobnosti bez korisnog učinka. Kada engine
  izričito upozori da događaj ili sposobnost neće imati učinka, bot odustaje
  i čuva resurse za sljedeći potez.

## Težine

| Vrijednost | Prikaz | Ponašanje |
| --- | --- | --- |
| `easy` | Cadet / Kadet | Procjenjuje pojedinačne napade i razmjene. U borbi i zaštiti Sentinelom ne zbraja više napada u završnu sekvencu ili obranu baze i ne vrednuje otvaranje arene za ostale napadače. Više varira prioritete među akcijama. |
| `normal` | Commander / Zapovjednik | Uspoređuje razvoj ploče i taktičke razmjene; procjenjuje zajednički pritisak spremnih jedinica i uklanjanje prijetnje koja prekida završni napad. |
| `hard` | Grand Admiral / Veliki admiral | Traži završni niz do tri vlastite akcije s protivničkim odgovorima. Za sljedeće poteze uspoređuje stvarne ponuđene cijene i raspoložive resurse i kredite. |

### Planiranje završnice

`server/bot-planner.cjs` prima sažetak vidljivih jedinica i baza te trenutno
dozvoljenih napada i jednostavnih događaja koji nanose štetu. Veliki admiral
prvo provjerava može li pobijediti jednom akcijom, zatim s dvije ili tri.
Između dviju svojih akcija provjerava što se događa ako protivnik propusti
potez ili napadne bilo kojom spremnom jedinicom. Nakon svakog takvog odgovora
mora postojati barem jedan nastavak koji ruši protivničku bazu. Primjerice,
ranjiva jedinica može napasti prva kako je protivnik ne bi uklonio prije napada.
Kad protivnik završi rundu, preostale akcije mogu se povezati bez odgovora.

Procjena prati iscrpljivanje, štetu u oba smjera, štitove, arene, Sentinel,
Saboteur, Restore, Raid i Overwhelm. Jednostavni događaji troše isti raspoloživi
budžet i svaka se fizička karta može upotrijebiti samo jednom u nizu. Pretraga
ne predviđa skrivene karte, složene okidače ili kasnije promjene cijena.
Najviše 1.800 koraka pretrage po odluci zadržava determinističko ponašanje
pri ponovnom učitavanju. Ako ne nađe završni niz, bot koristi redovnu procjenu.
Pamti prvi cilj, provjerava nudi li ga engine i ponovno procjenjuje ploču
na svakom novom potezu.

Kadet i dalje prepoznaje izravan završni napad, uklanja jedinicu koja sama može
odmah poraziti njegovu bazu te može odigrati Sentinel protiv takve prijetnje.
Mulligan, resursiranje, odabir prijateljskih ili protivničkih meta i obvezne
raspodjele koriste zajedničku logiku. Razlika u njegovim prioritetima određena je
javnim opažanjem i legalnim opcijama: jednako opažanje i jednaka memorija daju
jednaku odluku, uključujući nakon spremanja i učitavanja memorije. Veća varijacija
primjenjuje se na izbor akcije, a ne na pripadnost meta ili obvezne raspodjele.

`chooseAction()` koristi vrijednosti `easy`, `normal` i `hard`; prihvaća i
engleske nazive iz tablice te zadržava ranije nazive `apprentice`, `knight`,
`master` i `expert`.

Težine imaju ista pravila i iste informacije. Ovo je heuristički bot, nije
model treniran na partijama niti potpuno pretraživanje budućeg stabla igre.
Jednostavnija procjena Kadeta ne jamči pobjedu igrača ili određeni postotak
pobjeda; rezultat ovisi i o špilovima, izvlačenju karata i igračevim odlukama.
Procjena budućeg napada približna je: konačnu zakonitost meta, tekst karata,
okidače i sve iznimke uvijek određuje engine. Ne obećava optimalan potez za
svaku kombinaciju svih objavljenih karata. Semantiku neuobičajenih izbornih
efekata procjenjuje prema ponuđenom tekstu i legalnim opcijama.

## Granica informacija

`observe()` stvara dodatni eksplicitni popis dopuštenih polja. Bot vidi vlastitu
ruku, vlastite resurse, javne arene, vođe, baze, odbačene karte, broj protivničkih
karata/resursa i karte koje trenutačni efekt legalno otkriva. Nikada ne čita
protivničku ruku ili identitet resursa ni redoslijed i sadržaj skrivenog špila
bilo kojeg igrača. Nema pristup seedu generatora slučajnih brojeva. Memorija
sadrži samo vlastite prethodne odluke i javno dopuštene ID-jeve.

`tests/bot.test.cjs` provjerava završni napad, zaštitu baze, Sentinel/Saboteur,
mulligan, resurse, složene upite i legalnost raspodjele. Primjeri zajedničkog
napada i obrane provjeravaju razliku Kadeta od viših težina; zaseban test
provjerava ponovljivost nakon spremanja memorije. Test privatnosti postavlja
gettere koji bacaju iznimku na svako čitanje zabranjenih polja; drugi test mijenja
skrivene karte i potvrđuje da se odluka ne mijenja. Završni napad, izravna obrana,
privatnost i obvezne raspodjele provjeravaju se na sve tri težine. Dodatne testove
cijelih partija pokreće `npm run test:smoke`.
