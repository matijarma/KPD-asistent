/**
 *  KPD Asistent - Chrome Ekstenzija
 * ---------------------------------------------------
 * Ovaj kod je dio besplatnog alata za hrvatske poduzetnike i računovođe.
 * Projekt razvijen za: Aning Usluge d.o.o. (aning.hr)
 * Razvoj i strategija: Matija Radeljak
 * 
 * Svrha datoteke: Mock podaci za lokalni razvoj.
 * Omogućuje testiranje funkcionalnosti sučelja direktno u browseru (file:// protokol)
 * bez potrebe za instalacijom ekstenzije ili CORS problemima.
 */

// Simulacija Chrome Extension API-ja ako nije prisutan
if (!window.chrome || !window.chrome.runtime || !window.chrome.runtime.id) {
    window.chrome = {
        runtime: {
            getURL: (path) => path,
            onMessage: { addListener: () => {} }
        }
    };
}

// Mock Podaci
window.MOCK_KPD_DATA = {
    "sectors": {
        "A": "POLJOPRIVREDA, ŠUMARSTVO I RIBARSTVO",
        "C": "PRERAĐIVAČKA INDUSTRIJA",
        "J": "INFORMACIJE I KOMUNIKACIJE"
    },
    "data": [
        { "c": "62.01.11", "s": "J", "n": "Usluge projektiranja i razvoja informacijskih sustava" },
        { "c": "62.02.20", "s": "J", "n": "Usluge savjetovanja u vezi s računalima" },
        { "c": "01.11.11", "s": "A", "n": "Tvrda pšenica" },
        { "c": "01.11.12", "s": "A", "n": "Pšenica, osim tvrde" }
    ]
};

// Mock Sinonimi
window.MOCK_SYNONYMS = {
    "62.01.11": ["programiranje", "web dizajn", "aplikacije"],
    "01.11.11": ["žito"]
};

console.log("%c KPD Debug Environment Active ", "background: #222; color: #bada55; font-size: 14px;");