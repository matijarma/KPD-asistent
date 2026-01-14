/**
 *  KPD Asistent - Chrome Ekstenzija
 * ---------------------------------------------------
 * Ovaj kod je dio besplatnog alata za hrvatske poduzetnike i računovođe.
 * Projekt razvijen za: Aning Usluge d.o.o. (aning.hr)
 * Razvoj i strategija: Matija Radeljak
 * 
 * Svrha datoteke: Glavna logika korisničkog sučelja (Popup).
 * Upravlja interakcijom korisnika, pretragom, postavkama i prikazom rezultata.
 * Radi i kao samostalni popup i unutar Iframe-a na web stranicama.
 */

(function() {
    // --- DOM ELEMENTI ---
    const searchInput = document.getElementById('searchInput');
    const resultsContainer = document.getElementById('results');
    const searchWrapper = document.querySelector('.search-wrapper');

    // Bulk Elements
    const bulkToggle = document.getElementById('bulkToggle');
    const bulkView = document.getElementById('bulkView');
    const bulkInput = document.getElementById('bulkInput');
    const bulkFileBtn = document.getElementById('bulkFileUpload');
    const bulkProcessBtn = document.getElementById('bulkProcessBtn');
    const bulkResetBtn = document.getElementById('bulkResetBtn');
    const bulkPreview = document.getElementById('bulkPreview');
    const bulkStatus = document.getElementById('bulkStatus');
    const actionGroupProcess = document.getElementById('actionGroupProcess');
    const actionGroupResults = document.getElementById('actionGroupResults');
    const bulkDownloadBtn = document.getElementById('bulkDownloadBtn');
    const bulkCopyBtn = document.getElementById('bulkCopyBtn');
    const bulkSampleLink = document.getElementById('downloadSampleLink');
    const bulkProgress = document.getElementById('bulkProgress');
    const bulkProgressBar = document.getElementById('bulkProgressBar');
    const bulkProgressPercent = document.getElementById('bulkProgressPercent');
    const bulkProgressCount = document.getElementById('bulkProgressCount');
    const bulkLiveStatus = document.getElementById('bulkLiveStatus');
    const bulkETA = document.getElementById('bulkETA');
    
    // Elementi postavki
    const themeBtn = document.getElementById('themeToggle');
    const advancedBtn = document.getElementById('advancedSettingsToggle');
    const advancedPanel = document.getElementById('advancedSettingsPanel');
    const modeSelect = document.getElementById('modeSelect');
    const siteStatusToggle = document.getElementById('siteStatusToggle');
    const siteStatusBar = document.getElementById('siteStatusBar');
    const statusTitle = document.getElementById('statusTitle');
    const currentDomainEl = document.getElementById('currentDomain');

    // --- STANJE ---
    let dataLoaded = false;
    let searchHandler; // Funkcija za pozivanje pretrage (Worker ili direktno)
    let currentHostname = '';

    // --- INICIJALIZACIJA ---

    function init() {
        try {
            resultsContainer.innerHTML = `<div class="empty-state"><p>Učitavanje podataka...</p></div>`;
            
            // Detekcija Modalnog Konteksta (unutar web stranice)
            const urlParams = new URLSearchParams(window.location.search);
            const isModal = urlParams.get('modal') === 'true' || window.location.href.includes('modal=true');
            
            if (isModal) {
                if (siteStatusBar) siteStatusBar.style.setProperty('display', 'none', 'important');
                if (advancedBtn) advancedBtn.style.setProperty('display', 'none', 'important');
            }

            initTheme();
            initSettings();

            // Event Listener za pretragu
            searchInput.addEventListener('input', (e) => {
                performSearch(e.target.value);
            });

            initSearchEngine();
            initBulkUI();

            // Check for background bulk process
            restoreBulkState();

            // Automatska pretraga ako postoji query parametar (iz Context Menu-a)
            const initialQuery = urlParams.get('q');
            if (initialQuery) {
                searchInput.value = initialQuery;
            }

            // Fokus na tražilicu
            setTimeout(() => searchInput.focus(), 100);
        } catch (e) {
            handleError(e);
        }
    }

    // --- POSTAVLJANJE TRAŽILICE ---

    // Global ref for bulk processing
    let activeWorker = null;
    let fallbackEngine = null;
    const workerCallbacks = new Map(); // ID -> {resolve, reject}

    function initSearchEngine() {
        // Provjera okruženja: Koristi Web Worker za bolje performanse u ekstenziji
        if (Platform.getType() === 'extension' && typeof Worker !== 'undefined') {
            const searchWorker = new Worker('/core/search-worker.js');
            activeWorker = searchWorker;
            
            // Komunikacija s Workerom
            searchWorker.onmessage = (e) => {
                const { type, payload, error } = e.data;
                
                if (type === 'load_complete') {
                    dataLoaded = true;
                    handleDataReady(); 
                } else if (type === 'search_results') {
                    renderResults(payload.results.slice(0, 100), payload.term);
                } else if (type === 'batch_results') {
                    const { id, results } = payload;
                    if (id && workerCallbacks.has(id)) {
                        workerCallbacks.get(id).resolve(results);
                        workerCallbacks.delete(id);
                    }
                } else if (type === 'load_error') {
                    handleError(new Error(error));
                }
            };
            
            // Handler šalje poruku workeru
            searchHandler = (term) => {
                if (dataLoaded) searchWorker.postMessage({ type: 'search', payload: { term, sector: 'all' } });
            };

            // Pokretanje učitavanja podataka
            const kpdUrl = Platform.getResourceURL('/data/kpd.json');
            const synUrl = Platform.getResourceURL('/data/synonyms.json');
            searchWorker.postMessage({ type: 'load', payload: { kpdUrl, synUrl } });

        } else {
            // Fallback za razvojno okruženje ili ako Workeri nisu dostupni
            const engine = new KPDSearchEngine();
            fallbackEngine = engine; // Expose for bulk
            searchHandler = (term) => {
                if (dataLoaded) {
                    const results = engine.search(term, 'all');
                    renderResults(results.slice(0, 100), term);
                }
            };

            // Učitavanje Mock podataka za debug
            if (window.MOCK_KPD_DATA) {
                engine.data = window.MOCK_KPD_DATA.data;
                engine.sectors = window.MOCK_KPD_DATA.sectors;
                engine.synonyms = window.MOCK_SYNONYMS || {};
                engine.isLoaded = true;
                dataLoaded = true;
                handleDataReady();
            }
        }
    }

    function performBatchSearch(terms) {
        return new Promise((resolve, reject) => {
            if (activeWorker) {
                const id = Date.now() + Math.random().toString();
                workerCallbacks.set(id, { resolve, reject });
                activeWorker.postMessage({ type: 'search_batch', payload: { terms, id } });
                
                // Timeout safety
                setTimeout(() => {
                    if (workerCallbacks.has(id)) {
                        workerCallbacks.delete(id);
                        reject(new Error("Timeout during search"));
                    }
                }, 30000); // 30s timeout for large batches

            } else if (fallbackEngine) {
                // Async simulation
                setTimeout(() => {
                    resolve(fallbackEngine.searchBatch(terms));
                }, 10);
            } else {
                reject(new Error("Tražilica nije spremna. Pričekajte trenutak."));
            }
        });
    }

    function handleDataReady() {
        if (searchInput.value) {
            performSearch(searchInput.value);
        } else {
            displayEmptyState();
        }
    }

    function performSearch(term) {
        if (searchHandler) searchHandler(term);
    }

    function initSettings() {
        if (Platform.getType() !== 'extension') {
            // Hide settings in PWA/Web mode if elements exist
            if(advancedBtn) advancedBtn.style.display = 'none';
            if(siteStatusBar) siteStatusBar.style.display = 'none';
            return;
        }
        
        // 1. Get current domain
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (!tabs[0] || !tabs[0].url) return;
            try {
                const url = new URL(tabs[0].url);
                if (url.protocol.startsWith('http')) {
                    currentHostname = url.hostname;
                    if(currentDomainEl) currentDomainEl.textContent = currentHostname;
                } else {
                    if(currentDomainEl) currentDomainEl.textContent = 'Lokalna stranica';
                    if(siteStatusToggle) siteStatusToggle.disabled = true;
                }
            } catch (e) {
                if(currentDomainEl) currentDomainEl.textContent = 'Nepoznato';
            }

            // 2. Load settings
            chrome.storage.local.get(['mode', 'blacklist', 'whitelist'], (data) => {
                let mode = data.mode || 'blacklist';
                let blacklist = data.blacklist || [];
                let whitelist = data.whitelist || [];

                if(modeSelect) modeSelect.value = mode;
                updateStatusUI(mode, blacklist, whitelist);

                // Listeners
                if(advancedBtn) {
                    advancedBtn.addEventListener('click', () => {
                        advancedPanel.hidden = !advancedPanel.hidden;
                    });
                }

                if(modeSelect) {
                    modeSelect.addEventListener('change', (e) => {
                        mode = e.target.value;
                        chrome.storage.local.set({ mode });
                        updateStatusUI(mode, blacklist, whitelist);
                    });
                }

                if(siteStatusToggle) {
                    siteStatusToggle.addEventListener('change', (e) => {
                        if (!currentHostname) return;
                        
                        const isEnabled = e.target.checked;

                        if (mode === 'blacklist') {
                            if (isEnabled) {
                                blacklist = blacklist.filter(h => h !== currentHostname);
                            } else {
                                if (!blacklist.includes(currentHostname)) blacklist.push(currentHostname);
                            }
                        } else { 
                            if (isEnabled) {
                                if (!whitelist.includes(currentHostname)) whitelist.push(currentHostname);
                            } else {
                                whitelist = whitelist.filter(h => h !== currentHostname);
                            }
                        }

                        chrome.storage.local.set({ blacklist, whitelist });
                        updateStatusUI(mode, blacklist, whitelist);
                    });
                }
            });
        });
    }

    function updateStatusUI(mode, blacklist, whitelist) {
        if (!currentHostname || !siteStatusToggle) return;

        let isActive = false;
        if (mode === 'blacklist') {
            isActive = !blacklist.includes(currentHostname);
        } else {
            isActive = whitelist.includes(currentHostname);
        }

        siteStatusToggle.checked = isActive;
        
        if (isActive) {
            if(statusTitle) statusTitle.textContent = "Ekstenzija aktivna";
            if(siteStatusBar) siteStatusBar.classList.add('active');
        } else {
            if(statusTitle) statusTitle.textContent = "Ekstenzija isključena";
            if(siteStatusBar) siteStatusBar.classList.remove('active');
        }
    }

    function initTheme() {
        const updateThemeIcon = (theme) => {
            let iconSvg = '';
            if (theme === 'auto') {
                 iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>`;
            } else if (theme === 'light') {
                iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
            } else if (theme === 'dark') {
                iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
            }
            themeBtn.innerHTML = iconSvg;
        };

        const applyTheme = (theme) => {
             const root = document.documentElement;
             const isSystemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
             let useDark = (theme === 'dark') || (theme === 'auto' && isSystemDark);
             
             if (useDark) root.setAttribute('data-theme', 'dark');
             else root.removeAttribute('data-theme');
             
             updateThemeIcon(theme);
        };

        // Učitaj i primjeni temu
        if (chrome.storage) {
            chrome.storage.local.get(['theme'], (data) => {
                applyTheme(data.theme || 'auto');
            });
        }

        // Ciklički mijenjaj temu na klik (Auto -> Light -> Dark)
        themeBtn.addEventListener('click', () => {
            chrome.storage.local.get(['theme'], (data) => {
                const current = data.theme || 'auto';
                const next = current === 'auto' ? 'light' : (current === 'light' ? 'dark' : 'auto');
                
                chrome.storage.local.set({ theme: next });
                applyTheme(next);
            });
        });
    }

    // --- POMOĆNE FUNKCIJE ---

    // Ističe traženi pojam unutar rezultata
    function highlightText(text, term) {
        if (!term || term.length < 2) return text;
        // Sigurno escape-anje regex znakova
        const safeTerm = term.trim().replace(/[.*+?^${}()|[\\]/g, '\\$&');
        const regex = new RegExp(`(${safeTerm})`, 'gi');
        return text.replace(regex, '<mark>$1</mark>');
    }

    // Prikazuje listu rezultata
    function renderResults(results, term) {
        resultsContainer.innerHTML = '';

        if (results.length === 0) {
            if (term) resultsContainer.innerHTML = `<div class="empty-state"><p>Nema rezultata za "<strong>${term}</strong>"</p></div>`;
            else displayEmptyState();
            return;
        }

        const ul = document.createElement('ul');
        ul.className = 'results-list';

        results.forEach(item => {
            const li = document.createElement('li');
            li.className = 'result-item';
            
            const highlightedName = highlightText(item.n, term);

            li.innerHTML = `
                <div class="result-main">
                    <div class="result-meta">
                        <span class="badge-code">${item.c}</span>
                        <span class="badge-sector">${item.s}</span>
                    </div>
                    <div class="result-name">${highlightedName}</div>
                </div>
                <button class="btn-copy" aria-label="Kopiraj">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                </button>
            `;

            // Logika kopiranja
            const btn = li.querySelector('.btn-copy');
            li.addEventListener('click', (e) => {
                 handleCopy(item.c, item.n, btn);
            });
            
            ul.appendChild(li);
        });

        resultsContainer.appendChild(ul);
    }

    function handleCopy(code, description, btn) {
        const originalIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
        const checkIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
        
        const doCopy = () => {
             btn.innerHTML = checkIcon;
             btn.classList.add('copied');
             setTimeout(() => {
                 btn.innerHTML = originalIcon;
                 btn.classList.remove('copied');
             }, 2000);
        };

        // Ako smo u iframe-u, šaljemo poruku roditeljskoj stranici
        if (window.self !== window.top) {
             window.parent.postMessage({ type: 'KPD_CODE_SELECTED', code, description }, '*');
             doCopy();
        } else {
            // Inače samo kopiraj u clipboard
            Platform.copyToClipboard(code).then(doCopy).catch(err => {
                console.error("Copy failed", err);
            });
        }
    }

    function displayEmptyState() {
        resultsContainer.innerHTML = `
            <div class="empty-state">
                <p>Upišite naziv usluge ili proizvoda.</p>
                <small>npr. "računovodstvo", "web", "pšenica"</small>
            </div>
        `;
    }

    function handleError(e) {
        console.error(e);
        resultsContainer.innerHTML = `
            <div class="empty-state" style="color:var(--danger)">
                <p>Došlo je do greške.</p>
                <small>${e.message}</small>
            </div>`;
    }

    // --- BULK MODE LOGIC ---

    let bulkData = [];
    let bulkSeparator = ',';
    let bulkTargetCol = -1;
    let bulkIdCol = -1;
    let bulkProcessed = null;
    let pollInterval = null;

    const TARGET_COLS = ['usluga', 'artikl', 'proizvod', 'naziv', 'opis', 'stavka', 'name', 'desc', 'item', 'product', 'service', 'rob', 'roba', 'dobro', 'vrsta'];
    const ID_COLS = ['id', 'šifra', 'sifra', 'code', 'key']; 

    function initBulkUI() {
        if (!bulkToggle) return;

        bulkToggle.addEventListener('click', () => {
            const isHidden = bulkView.hidden;
            if (isHidden) {
                bulkView.hidden = false;
                if (searchWrapper) searchWrapper.style.display = 'none';
                if (resultsContainer) resultsContainer.style.display = 'none';
                bulkToggle.style.backgroundColor = 'var(--bg-surface-hover)';
            } else {
                bulkView.hidden = true;
                if (searchWrapper) searchWrapper.style.display = 'block';
                if (resultsContainer) resultsContainer.style.display = 'block';
                bulkToggle.style.backgroundColor = '';
            }
        });

        bulkInput.addEventListener('input', (e) => {
            handleBulkText(e.target.value);
        });

        bulkFileBtn.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (ev) => {
                    bulkInput.value = ev.target.result;
                    handleBulkText(ev.target.result);
                };
                reader.readAsText(file);
            }
        });

        bulkProcessBtn.addEventListener('click', runBulkProcessing);
        
        bulkDownloadBtn.addEventListener('click', () => {
            if (!bulkProcessed) return;
            downloadCSV(bulkProcessed, "kpd-export.csv");
        });

        bulkCopyBtn.addEventListener('click', () => {
            if (!bulkProcessed) return;
            Platform.copyToClipboard(bulkProcessed).then(() => {
                showBulkStatus("Kopirano u međuspremnik!", "success");
            });
        });

        if(bulkResetBtn) {
            bulkResetBtn.addEventListener('click', () => {
                bulkInput.value = '';
                handleBulkText('');
                // Reset background as well
                chrome.runtime.sendMessage({ type: 'RESET_BULK' });
                chrome.storage.local.remove('bulkStateData');
            });
        }

        if (bulkSampleLink) {
            bulkSampleLink.addEventListener('click', (e) => {
                e.preventDefault();
                createSampleCSV();
            });
        }
    }

    function createSampleCSV() {
        const content = "Usluga,Količina,Cijena\n\"Izrada web stranice\",1,500\n\"Knjigovodstvene usluge\",1,1000\n\"Pšenica sjemenska\",100,2";
        downloadCSV(content, "primjer_kpd_import.csv");
    }

    async function handleBulkText(text) {
        // Reset State
        bulkStatus.textContent = '';
        bulkStatus.className = 'bulk-status';
        bulkPreview.hidden = true;
        
        // UI Group Logic
        if(actionGroupProcess) actionGroupProcess.hidden = false;
        if(actionGroupResults) actionGroupResults.hidden = true;
        
        bulkProcessBtn.disabled = true;
        bulkProcessBtn.textContent = "Obradi podatke";
        bulkProcessed = null;

        if (!text.trim()) return;

        const { data, separator } = parseCSV(text);
        if (data.length < 2) { 
             showBulkStatus("Nedovoljno podataka. Zalijepite CSV s zaglavljem.", "error");
             return;
        }

        const headers = data[0].map(h => h.toLowerCase());
        let targetIndex = -1;
        let idIndex = -1;
        
        targetIndex = headers.findIndex(h => TARGET_COLS.includes(h));
        if (targetIndex === -1) {
            targetIndex = headers.findIndex(h => TARGET_COLS.some(kw => h.includes(kw)));
        }

        idIndex = headers.findIndex(h => ID_COLS.includes(h));
        if (idIndex === -1) {
             idIndex = headers.findIndex(h => ID_COLS.some(kw => h.includes(kw)));
        }
        if (idIndex === targetIndex) idIndex = -1;

        if (targetIndex === -1) {
            showBulkStatus("Nije pronađen odgovarajući stupac (npr. 'usluga', 'naziv', 'artikl').", "error");
            return;
        }

        bulkData = data;
        bulkSeparator = separator;
        bulkTargetCol = targetIndex;
        bulkIdCol = idIndex;

        // Preview generation
        showBulkStatus("Generiranje pregleda...", "normal");
        const previewRows = data.slice(1, 6);
        const previewTerms = previewRows.map(row => row[targetIndex] || "");

        try {
            const results = await performBatchSearch(previewTerms);
            renderBulkPreview(previewRows, results, targetIndex);
            
            if (data.length - 1 >= 10) {
                bulkProcessBtn.disabled = false;
                showBulkStatus(`Pronađeno ${data.length - 1} redaka. Spremno za obradu.`, "success");
            } else {
                showBulkStatus(`Pronađeno samo ${data.length - 1} redaka. Minimum je 10.`, "error");
            }
        } catch (err) {
            console.error(err);
            showBulkStatus("Greška pri generiranju pregleda (Worker not ready?).", "error");
        }
    }

    function parseCSV(text) {
        const lines = text.trim().split(/\r?\n/);
        if (lines.length === 0) return { data: [], separator: ',' };

        const commaCount = (lines[0].match(/,/g) || []).length;
        const semiCount = (lines[0].match(/;/g) || []).length;
        const separator = semiCount > commaCount ? ';' : ',';

        const data = lines.map(line => {
            const row = [];
            let current = '';
            let inQuote = false;
            for (let i = 0; i < line.length; i++) {
                const char = line[i];
                if (char === '"' && line[i+1] === '"') {
                    current += '"';
                    i++;
                } else if (char === '"') {
                    inQuote = !inQuote;
                } else if (char === separator && !inQuote) {
                    row.push(current.trim());
                    current = '';
                } else {
                    current += char;
                }
            }
            row.push(current.trim());
            return row;
        });
        return { data, separator };
    }

    function renderBulkPreview(rows, results, colIndex) {
        let html = '<table class="bulk-table"><thead><tr>';
        
        html += `<th>Ulaz (${bulkData[0][colIndex]})</th><th>KPD Šifra</th><th>KPD Naziv</th>`;
        html += '</tr></thead><tbody>';

        rows.forEach((row, i) => {
            const res = results[i];
            const code = res && res.match ? res.match.c : '<span style="color:#ef4444">-</span>';
            const name = res && res.match ? res.match.n : '<span style="color:#94a3b8; font-style: italic;">Nema rezultata</span>';
            html += `<tr><td>${row[colIndex]}</td><td>${code}</td><td>${name}</td></tr>`;
        });
        html += '</tbody></table>';
        
        bulkPreview.innerHTML = html;
        bulkPreview.hidden = false;
    }

    // Restore state from background/storage
    function restoreBulkState() {
        if (Platform.getType() !== 'extension') return;

        chrome.runtime.sendMessage({ type: 'GET_BULK_STATUS' }, (status) => {
            if (!status) return;

            if (status.status === 'processing' || status.status === 'done') {
                // Restore local data
                chrome.storage.local.get(['bulkStateData'], (result) => {
                    if (result.bulkStateData) {
                        const { data, separator, targetCol, idCol } = result.bulkStateData;
                        bulkData = data;
                        bulkSeparator = separator;
                        bulkTargetCol = targetCol;
                        bulkIdCol = idCol;

                        // Switch to bulk view
                        if (bulkView.hidden) bulkToggle.click();

                        startPoll();
                    }
                });
            }
        });
    }

    async function runBulkProcessing() {
        bulkProcessBtn.disabled = true;
        bulkProcessBtn.textContent = "Priprema...";
        
        // Save state locally first
        const stateData = {
            data: bulkData,
            separator: bulkSeparator,
            targetCol: bulkTargetCol,
            idCol: bulkIdCol
        };
        
        // Use Promise wrapper for storage if needed, but callback is fine
        chrome.storage.local.set({ bulkStateData: stateData }, () => {
            
            // Extract terms
            const terms = [];
            for (let i = 1; i < bulkData.length; i++) {
                terms.push(bulkData[i][bulkTargetCol] || "");
            }

            // Start background process
            chrome.runtime.sendMessage({ 
                type: 'START_BULK_PROCESS', 
                payload: { terms } 
            }, () => {
                startPoll();
            });
        });
    }

    function startPoll() {
        if (pollInterval) clearInterval(pollInterval);
        
        bulkProgress.hidden = false;
        if(actionGroupProcess) actionGroupProcess.hidden = true;
        if(actionGroupResults) actionGroupResults.hidden = true;

        const check = () => {
            chrome.runtime.sendMessage({ type: 'GET_BULK_STATUS' }, (status) => {
                if (!status) return;
                
                const { processedCount, total, eta, currentTerm, status: state } = status;
                
                const percent = total > 0 ? Math.min(100, Math.round((processedCount / total) * 100)) : 0;
                
                updateProgress(percent, processedCount, total, eta, currentTerm);

                if (state === 'done') {
                    clearInterval(pollInterval);
                    finishBulkProcessing();
                } else if (state === 'error') {
                    clearInterval(pollInterval);
                    showBulkStatus("Greška u pozadinskoj obradi.", "error");
                }
            });
        };

        pollInterval = setInterval(check, 1000);
        check(); // Immediate check
    }

    function finishBulkProcessing() {
        chrome.runtime.sendMessage({ type: 'GET_BULK_RESULTS' }, (response) => {
            if (response && response.results) {
                handleBulkResults(response.results);
            }
        });
    }

    function updateProgress(percent, count, total, eta, liveText) {
        if (bulkProgressBar) bulkProgressBar.style.width = `${percent}%`;
        
        if (bulkProgressPercent) bulkProgressPercent.textContent = `${percent}%`;
        if (bulkProgressCount) bulkProgressCount.textContent = `${count || 0} / ${total || 0}`;
        
        if (bulkLiveStatus && liveText) {
             const display = liveText.length > 30 ? liveText.substring(0, 27) + "..." : liveText;
             bulkLiveStatus.textContent = `Analiza: ${display}`;
        }
        
        if (bulkETA) {
            if (total > 500 && count < total && eta > 0) {
                bulkETA.textContent = `Preostalo: ${Math.ceil(eta)}s`;
            } else {
                bulkETA.textContent = "";
            }
        }
    }

    function handleBulkResults(results) {
        if (!bulkData || bulkData.length === 0) {
             showBulkStatus("Greška: Izgubljeni izvorni podaci.", "error");
             return;
        }

        let csvContent = "";
        
        // Header
        let headerRow = "";
        if (bulkIdCol > -1) headerRow += `ID${bulkSeparator}`;
        headerRow += `Original${bulkSeparator}KPD Oznaka${bulkSeparator}KPD Naziv\n`;
        
        csvContent = headerRow;

        let matchCount = 0;
        const processed = results.map((res, i) => {
            // Mapping results back to bulkData (assuming order is preserved)
            // bulkData has header at 0, so result[0] corresponds to bulkData[1]
            if (!bulkData[i+1]) return null;

            const original = bulkData[i+1][bulkTargetCol] || "";
            const idVal = bulkIdCol > -1 ? (bulkData[i+1][bulkIdCol] || "") : null;
            
            const code = res.match ? res.match.c : "";
            const desc = res.match ? res.match.n : "";
            
            if (!code) return null;
            matchCount++;

            let rowStr = "";
            if (idVal !== null) rowStr += `${escapeCsv(idVal, bulkSeparator)}${bulkSeparator}`;
            
            rowStr += `${escapeCsv(original, bulkSeparator)}${bulkSeparator}="${code}"${bulkSeparator}${escapeCsv(desc, bulkSeparator)}`;
            return rowStr;
        }).filter(r => r !== null);

        bulkProcessed = "\uFEFF" + csvContent + processed.join("\n");
        
        if (processed.length > 0) {
            bulkProgress.hidden = true;
            if(actionGroupResults) actionGroupResults.hidden = false;
            if(actionGroupProcess) actionGroupProcess.hidden = true;
            showBulkStatus(`Obrada završena. Generirano ${processed.length} zapisa.`, "success");
        } else {
            bulkProgress.hidden = true;
            bulkProcessBtn.disabled = false;
            bulkProcessBtn.textContent = "Obradi podatke";
            showBulkStatus("Obrada završena, ali nije pronađen niti jedan rezultat.", "error");
        }
    }

    function escapeCsv(text, separator) {
        if (!text) return "";
        if (text.includes(separator) || text.includes('"') || text.includes('\n')) {
            return `"${text.replace(/"/g, '""')}"`;
        }
        return text;
    }

    function downloadCSV(content, filename) {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    function showBulkStatus(msg, type) {
        bulkStatus.textContent = msg;
        bulkStatus.className = `bulk-status ${type}`;
    }

    // Launch Init
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
