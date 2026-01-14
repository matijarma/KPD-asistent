/**
 *  KPD Asistent - Chrome Ekstenzija
 * ---------------------------------------------------
 * Ovaj kod je dio besplatnog alata za hrvatske poduzetnike i računovođe. 
 * Projekt razvijen za: Aning Usluge d.o.o. (aning.hr)
 * Razvoj i strategija: Matija Radeljak
 * 
 * Svrha datoteke: Pozadinska logika (Service Worker).
 * Upravlja kontekstnim izbornicima i dugotrajnim procesima (bulk processing).
 */

// Import Search Engine Logic directly into Service Worker
try {
    importScripts('/core/search-engine.js');
} catch (e) {
    console.error("Failed to import search engine:", e);
}

// --- CONTEXT MENUS ---

chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
        id: "searchKPD",
        title: "Pronađi KPD oznaku za \"%s\"",
        contexts: ["selection"]
    });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === "searchKPD" && tab.id) {
        chrome.tabs.sendMessage(tab.id, {
            type: "OPEN_KPD_MODAL_WITH_TERM",
            term: info.selectionText
        });
    }
});

// --- BULK PROCESSING MANAGER ---

class BulkProcessor {
    constructor() {
        this.engine = null;
        this.engineReady = false;
        this.pendingStart = null;
        this.keepAliveInterval = null;

        this.state = {
            status: 'idle', // idle, processing, paused, done, error
            total: 0,
            processedCount: 0,
            results: [],
            startTime: 0,
            error: null,
            currentTerm: '',
            terms: null
        };
        this.chunkSize = 50;
    }

    async initEngine() {
        if (this.engine) return;

        this.engine = new KPDSearchEngine();
        
        const kpdUrl = chrome.runtime.getURL('data/kpd.json');
        const synUrl = chrome.runtime.getURL('data/synonyms.json');

        try {
            await this.engine.loadData(kpdUrl, synUrl);
            console.log('Background Search Engine loaded.');
            this.engineReady = true;
            if (this.pendingStart) {
                this.startProcessing(this.pendingStart);
                this.pendingStart = null;
            }
        } catch (err) {
            console.error("Failed to load background engine data:", err);
            this.state.error = err.message;
            this.state.status = 'error';
        }
    }

    async start(payload) {
        // payload: { terms: string[] }
        if (!this.engine) this.initEngine();

        if (!this.engineReady) {
            this.pendingStart = payload;
            return;
        }

        this.startProcessing(payload);
    }

    startProcessing(payload) {
        this.state = {
            status: 'processing',
            total: payload.terms.length,
            processedCount: 0,
            results: [],
            startTime: Date.now(),
            error: null,
            currentTerm: '',
            terms: payload.terms
        };

        // Keep-Alive Mechanism
        if (this.keepAliveInterval) clearInterval(this.keepAliveInterval);
        this.keepAliveInterval = setInterval(() => {
            // Calling an async API resets the SW idle timer
            chrome.runtime.getPlatformInfo(() => { 
                // console.log('Keep-alive ping'); 
            });
        }, 20000);

        // Start loop (async to not block too much)
        this.processNextChunk();
    }

    async processNextChunk() {
        if (this.state.status !== 'processing') {
            if (this.keepAliveInterval) clearInterval(this.keepAliveInterval);
            return;
        }

        const { processedCount, total, terms } = this.state;

        if (processedCount >= total) {
            this.state.status = 'done';
            this.state.terms = null; // Cleanup memory
            if (this.keepAliveInterval) clearInterval(this.keepAliveInterval);
            return;
        }

        const nextChunkSize = Math.min(this.chunkSize, total - processedCount);
        const chunk = terms.slice(processedCount, processedCount + nextChunkSize);
        
        this.state.currentTerm = chunk[0] || '';

        // Run search directly
        try {
            // Use setTimeout to yield back to event loop briefly
            await new Promise(r => setTimeout(r, 0)); 
            
            const chunkResults = this.engine.searchBatch(chunk);
            
            this.state.results = this.state.results.concat(chunkResults);
            this.state.processedCount += chunkResults.length;
            
            // Continue
            this.processNextChunk();
        } catch (err) {
            console.error("Error during batch processing:", err);
            this.state.status = 'error';
            this.state.error = err.message;
            if (this.keepAliveInterval) clearInterval(this.keepAliveInterval);
        }
    }

    getStatus() {
        // Calculate ETA
        let eta = 0;
        if (this.state.status === 'processing' && this.state.processedCount > 0) {
            const elapsed = (Date.now() - this.state.startTime) / 1000;
            const speed = this.state.processedCount / elapsed;
            const remaining = this.state.total - this.state.processedCount;
            eta = remaining / speed;
        }

        return {
            status: this.state.status,
            processedCount: this.state.processedCount,
            total: this.state.total,
            eta: eta,
            currentTerm: this.state.currentTerm,
            resultCount: this.state.results.length
        };
    }

    getResults() {
        return this.state.results;
    }

    reset() {
        this.state.status = 'idle';
        this.state.results = [];
        this.state.processedCount = 0;
        this.state.total = 0;
        this.state.terms = null;
        if (this.keepAliveInterval) clearInterval(this.keepAliveInterval);
    }
}

const processor = new BulkProcessor();

// --- MESSAGE LISTENERS ---

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Return true from the listener to indicate we wish to send a response asynchronously
    // (Though for simple sync responses it's not strictly required, it's good practice for complex ones)
    
    (async () => {
        try {
            if (message.type === 'START_BULK_PROCESS') {
                await processor.start(message.payload);
                sendResponse({ success: true });
            } else if (message.type === 'GET_BULK_STATUS') {
                sendResponse(processor.getStatus());
            } else if (message.type === 'GET_BULK_RESULTS') {
                sendResponse({ results: processor.getResults() });
            } else if (message.type === 'RESET_BULK') {
                processor.reset();
                sendResponse({ success: true });
            }
        } catch (e) {
             console.error("Message handler error:", e);
             sendResponse({ error: e.message });
        }
    })();

    return true; 
});