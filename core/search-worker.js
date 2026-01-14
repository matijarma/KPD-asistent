/**
 *  KPD Asistent - Chrome Ekstenzija
 * ---------------------------------------------------
 * Ovaj kod je dio besplatnog alata za hrvatske poduzetnike i računovođe.
 * Projekt razvijen za: Aning Usluge d.o.o. (aning.hr)
 * Razvoj i strategija: Matija Radeljak
 * 
 * Svrha datoteke: Web Worker za pretragu.
 * Izvršava teške operacije pretraživanja u pozadinskoj dretvi (threadu),
 * osiguravajući da korisničko sučelje ostane fluidno i responzivno čak i
 * pri pretraživanju tisuća zapisa.
 */

// Učitavanje logike tražilice u Worker kontekst
// 'self' je globalni objekt u Web Workeru
self.importScripts('/core/search-engine.js');

const engine = new KPDSearchEngine();
let isLoaded = false;

// Slušanje poruka iz glavne dretve (popup.js)
self.onmessage = async (e) => {
    const { type, payload } = e.data;

    if (type === 'load') {
        if (isLoaded) {
            self.postMessage({ type: 'load_complete' });
            return;
        }
        
        // Glavna dretva šalje ispravne URL-ove resursa
        const { kpdUrl, synUrl } = payload;

        try {
            await engine.loadData(kpdUrl, synUrl);
            isLoaded = true;
            self.postMessage({ type: 'load_complete' });
        } catch (error) {
            console.error("Worker failed to load data:", error);
            self.postMessage({ type: 'load_error', error: error.message });
        }
        
    } else if (type === 'get_sectors') {
        // (Opcionalno) Vraća popis sektora ako je potrebno
        if (isLoaded) {
            self.postMessage({ type: 'sectors_data', payload: { sectors: engine.getSectors() } });
        }
    } else if (type === 'search') {
        if (!isLoaded) {
            console.warn("Search called before data was loaded.");
            return;
        }
        const { term, sector } = payload;
        const results = engine.search(term, sector);
        
        // Šalje rezultate natrag u glavnu dretvu za prikaz
        self.postMessage({ type: 'search_results', payload: { results, term } });
    } else if (type === 'search_batch') {
        if (!isLoaded) return;
        const { terms, id } = payload;
        const results = engine.searchBatch(terms);
        self.postMessage({ type: 'batch_results', payload: { results, id } });
    }
};