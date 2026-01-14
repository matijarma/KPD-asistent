/**
 *  KPD Asistent - Chrome Ekstenzija
 * ---------------------------------------------------
 * Ovaj kod je dio besplatnog alata za hrvatske poduzetnike i računovođe.
 * Projekt razvijen za: Aning Usluge d.o.o. (aning.hr)
 * Razvoj i strategija: Matija Radeljak
 * 
 * Svrha datoteke: Pametna tražilica ("Mozak" aplikacije).
 * Sadrži napredni algoritam za fuzzy pretragu koji rangira rezultate
 * na temelju KPD šifri, službenih naziva i kolokvijalnih sinonima.
 */

class KPDSearchEngine {
    constructor() {
        this.data = [];      // Službeni podaci
        this.sectors = {};   // Popis sektora (A, B, C...)
        this.synonyms = {};  // Mapa sinonima: Šifra -> [sinonim1, sinonim2...]
        this.isLoaded = false;
    }

    /**
     * Učitava službene podatke (kpd.json) i AI-generirane sinonime (synonyms.json).
     * Ova metoda je agnostična prema okruženju i koristi samo fetch API.
     * @param {string} kpdUrl - URL do kpd.json
     * @param {string} synonymsUrl - URL do synonyms.json
     */
    async loadData(kpdUrl, synonymsUrl) {
        try {
            const [kpdRes, synRes] = await Promise.all([
                fetch(kpdUrl),
                fetch(synonymsUrl)
            ]);

            if (!kpdRes.ok) throw new Error(`Greška pri učitavanju KPD podataka: ${kpdRes.status}`);
            const kpdJson = await kpdRes.json();
            
            let synJson = {};
            if (synRes.ok) {
                synJson = await synRes.json();
            } else {
                console.warn(`Nije moguće učitati sinonime, nastavljam bez njih.`);
            }

            this.data = kpdJson.data || [];
            this.sectors = kpdJson.sectors || {};
            this.synonyms = synJson || {};
            this.isLoaded = true;
            return true;
        } catch (error) {
            console.error("KPDSearchEngine Fetch Error:", error);
            this.isLoaded = false;
            throw error;
        }
    }

    getSectors() {
        return this.sectors;
    }

    normalize(str) {
        return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    }

    /**
     * Advanced Fuzzy Search
     * @param {string} query - User input
     * @param {string} sectorFilter - 'all' or specific sector code
     * @param {number} minScore - Minimum score threshold to return a result (default 0)
     * @returns {Array} Sorted results
     */
    search(query, sectorFilter = 'all', minScore = 0) {
        if (!this.isLoaded) return [];

        const termRaw = query.trim();
        const term = this.normalize(termRaw);
        
        // 1. Filter by Sector first (Performance)
        let candidates = this.data;
        if (sectorFilter && sectorFilter !== 'all') {
            candidates = candidates.filter(item => item.s === sectorFilter);
        }

        if (!term) return []; // Return empty if no query

        // Stop Words (Croatian common words to ignore)
        const STOP_WORDS = new Set(['i', 'u', 'na', 's', 'sa', 'za', 'od', 'do', 'po', 'ili', 'te', 'a', 'o', 'k', 'ka']);

        // 2. Tokenize Query
        // Split, remove stop words, remove short tokens (length < 2) unless they are digits
        const queryTokens = term.split(/[\s,.-]+/)
            .filter(t => t.length > 0)
            .filter(t => !STOP_WORDS.has(t));

        // If no tokens remain (e.g. query was just "za"), return empty or search original term if minScore is low
        if (queryTokens.length === 0) {
             if (minScore > 0) return [];
             // Fallback for interactive: treat original term as token
             queryTokens.push(term);
        }

        // 3. Score and Filter
        const results = candidates.reduce((acc, item) => {
            const nameNormalized = this.normalize(item.n);
            const codeNormalized = this.normalize(item.c);
            const itemSynonyms = this.synonyms[item.c] || []; 
            
            let score = 0;

            // --- SCORING RULES ---

            // A. Exact Code Match
            if (codeNormalized === term) score += 500;
            // B. Starts with Code
            else if (codeNormalized.startsWith(term)) score += 200;

            // C. Exact Name Match (Normalized)
            if (nameNormalized === term) score += 200;

            // D. Name Word Matching
            const nameWords = nameNormalized.split(/[\s,.-]+/);
            let nameTokenMatches = 0;
            
            queryTokens.forEach(token => {
                // Find if this token matches the start of ANY word in the name
                if (nameWords.some(w => w.startsWith(token))) {
                    nameTokenMatches++;
                }
            });

            if (nameTokenMatches > 0) {
                // 20 points per matched word
                score += (nameTokenMatches * 20); 
                // Huge Bonus if all query tokens are found in the name
                if (nameTokenMatches === queryTokens.length) score += 50; 
            }

            // E. Synonym/Metadata Matching
            let bestSynonymScore = 0;
            itemSynonyms.forEach(syn => {
                const synNormalized = this.normalize(syn);
                let currentSynScore = 0;

                // Check how many query tokens match this synonym
                let synTokenMatches = 0;
                queryTokens.forEach(token => {
                     // Check if token exists as a substring in the synonym
                     if (synNormalized.includes(token)) {
                         synTokenMatches++;
                     }
                });

                if (synTokenMatches > 0) {
                    currentSynScore += (synTokenMatches * 15);
                    // Bonus for full token set match (even if out of order)
                    if (synTokenMatches === queryTokens.length) {
                        currentSynScore += 40;
                        // Extra bonus for exact string match
                        if (synNormalized === term) currentSynScore += 50;
                    }
                }
                
                if (currentSynScore > bestSynonymScore) {
                    bestSynonymScore = currentSynScore;
                }
            });
            score += bestSynonymScore;
            
            // F. Fallback: Simple substring in name (only if score is low and minScore is low)
            if (score === 0 && minScore === 0 && nameNormalized.includes(term)) {
                score = 10;
            }

            if (score > 0 && score >= minScore) {
                acc.push({ ...item, score });
            }

            return acc;
        }, []);

        // 4. Sort by score (descending)
        return results.sort((a, b) => b.score - a.score);
    }

    /**
     * Batch Search for multiple terms
     * @param {Array<string>} terms - List of terms to search
     * @param {number} minScore - Minimum score threshold (default 40 for strictness)
     * @returns {Array<Object>} Array of best matches for each term
     */
    searchBatch(terms, minScore = 40) {
        return terms.map(term => {
            const results = this.search(term, 'all', minScore);
            return {
                term,
                match: results.length > 0 ? results[0] : null
            };
        });
    }
}
