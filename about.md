# KPD Asistent – Pametna KPD tražilica + Auto-Fill + CSV Bulk Mapper

KPD Asistent je besplatna Chrome ekstenzija koja hrvatskim poduzetnicima, računovođama i administraciji omogućuje:
✅ brzo pronalaženje KPD oznaka  
✅ upis šifre i opisa direktno u e-račun / ERP / web forme  
✅ masovno mapiranje (CSV paste/upload) uz progress + ETA  
✅ rad 100% lokalno (privatnost)

---

## Kako radi (u praksi)

1) Otvorite web aplikaciju za izdavanje računa (e-račun, portal, ERP).  
2) Fokusirate polje za **KPD šifru / oznaku** ili **naziv/opis stavke**.  
3) Pojavi se diskretna 👻 ikonica uz polje.  
4) Klik → otvara se tražilica unutar stranice (modal).  
5) Odaberete rezultat → ekstenzija može automatski popuniti **šifru + naziv** (ovisno o poljima).

Bez pretraživanja PDF-ova. Bez prebacivanja tabova. Bez gubljenja vremena.

---

## Ključne značajke

🔍 **Pametna pretraga (fuzzy + sinonimi)**  
- razumije kolokvijalne izraze i industrijski “žargon”  
- brza i fluidna (pretraga se izvršava u Web Workeru)

👻 **Ghost icon integracija**  
- automatski prepoznaje relevantna polja  
- modal se otvara unutar stranice

✍️ **Inteligentno popunjavanje (row-aware Auto-Fill)**  
- prepoznaje parove polja (šifra + opis) u istom retku/tablici  
- ne pregazi vaše postojeće podatke slučajno

📋 **Bulk (CSV) mapiranje**  
- paste/upload CSV → izlaz: Original | KPD Šifra | KPD Naziv  
- auto-detekcija stupca s nazivom/opisom  
- preview + progress + ETA

🧠 **Bulk obrada u pozadini**  
- velike liste se mogu obrađivati kroz background (service worker) bez “freeze-a”

🖱️ **Desni klik (Context menu)**  
- označite tekst → desni klik → “Find KPD code…” (brza pretraga)

🛠️ **Whitelist/Blacklist po domenama**  
- uključivanje/isključivanje po web stranicama  
- načini rada: “blokiraj odabrane” ili “dopusti samo odabrane”

🌗 **Tema: Auto / Svijetla / Tamna**  
🔒 **Privatnost: sve lokalno, bez servera**

---

## Tko stoji iza projekta?

🏢 **Aning Usluge d.o.o.** (aning.hr)  
🧩 **Razvoj i strategija:** Matija Radeljak
