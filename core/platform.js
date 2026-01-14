/**
 *  KPD Asistent - Chrome Ekstenzija
 * ---------------------------------------------------
 * Ovaj kod je dio besplatnog alata za hrvatske poduzetnike i računovođe.
 * Projekt razvijen za: Aning Usluge d.o.o. (aning.hr)
 * Razvoj i strategija: Matija Radeljak
 * 
 * Svrha datoteke: Apstrakcijski sloj za platformu.
 * Omogućuje da isti kod radi i kao Chrome Ekstenzija i kao obična web stranica (PWA).
 * Rješava razlike u API-jima (npr. chrome.runtime vs window.location).
 */

class Platform {
    // Detektira radi li se o ekstenziji ili web stranici
    static getType() {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
            return 'extension';
        }
        return 'web';
    }

    // Vraća ispravan URL za statičke resurse (slike, JSON podaci) ovisno o okruženju
    static getResourceURL(path) {
        if (this.getType() === 'extension') {
            return chrome.runtime.getURL(path);
        }
        // Za PWA/Web, putanje su relativne u odnosu na root
        return path; 
    }

    // Univerzalna funkcija za kopiranje teksta u međuspremnik
    static async copyToClipboard(text) {
        // Moderni API (Radi u oba okruženja ako kontekst dopušta)
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text);
        }
        // Fallback mehanizam
        return Promise.reject(new Error("Clipboard API nedostupan"));
    }

    // Otvara vanjske poveznice u novom tabu, koristeći odgovarajući API
    static openExternalLink(url) {
        if (this.getType() === 'extension') {
            chrome.tabs.create({ url });
        } else {
            window.open(url, '_blank');
        }
    }
}

// Izvoz modula za korištenje u Node.js (testiranje) ili Browser okruženju
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Platform;
} else {
    window.Platform = Platform;
}