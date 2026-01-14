/**
 *  KPD Asistent - Chrome Ekstenzija
 * ---------------------------------------------------
 * Ovaj kod je dio besplatnog alata za hrvatske poduzetnike i računovođe.
 * Projekt razvijen za: Aning Usluge d.o.o. (aning.hr)
 * Razvoj i strategija: Matija Radeljak
 * 
 * Svrha datoteke: Skripta sadržaja (Content Script).
 * Ovo je "agent" koji se izvršava na web stranicama. Njegova zadaća je:
 * 1. Detektirati polja unosa (input) koja služe za KPD šifre ili opise.
 * 2. Ubaciti diskretnu ikonu ("Ghost Icon") za pretragu.
 * 3. Otvoriti modalni prozor s pretragom unutar same stranice.
 * 4. Inteligentno popuniti polja (Auto-Fill) na temelju odabrane šifre.
 */

    // --- KONFIGURACIJA ---
    // Ključne riječi za prepoznavanje polja "Opisa" usluge/proizvoda
    const DESC_KEYWORDS = ['naziv', 'opis', 'usluga', 'proizvod', 'artikl', 'stavka', 'name', 'desc', 'item', 'product', 'service', 'rob'];
    // Ključne riječi za prepoznavanje polja "Šifre" (KPD oznake)
    const CODE_KEYWORDS = ['sifra', 'šifra', 'kpd', 'oznaka', 'code', 'id', 'klasifikacija'];
    // Tipovi input polja koje ignoriramo (lozinke, datumi, itd.)
    const EXCLUDED_TYPES = ['password', 'email', 'search', 'hidden', 'submit', 'button', 'checkbox', 'radio', 'date', 'color', 'range'];
    // Selektori koji definiraju "redak" u tablicama ili formama (za grupiranje polja)
    const ROW_SELECTORS = ['tr', '[class*="row"]', '[class*="item"]', '[class*="line"]', 'form > div'];

    // --- STANJE ---
    let activeInput = null;       // Polje koje je trenutno u fokusu
    let ghostIcon = null;         // HTML element ikone
    let updatePositionFrame = null; // Za optimizaciju animacije (requestAnimationFrame)
    let isEnabled = false;        // Status funkcionalnosti na trenutnoj stranici

    // --- INICIJALIZACIJA ---
    function init() {
        if (typeof chrome !== 'undefined' && chrome.storage) {
            // Provjera postavki korisnika prije aktivacije (Whitelist/Blacklist)
            chrome.storage.local.get(['mode', 'blacklist', 'whitelist'], (settings) => {
                const mode = settings.mode || 'blacklist';
                const blacklist = settings.blacklist || [];
                const whitelist = settings.whitelist || [];
                
                if (shouldEnable(mode, blacklist, whitelist)) {
                    enable();
                }

                // Slušanje promjena postavki u stvarnom vremenu
                chrome.storage.onChanged.addListener((changes, area) => {
                    if (area === 'local') {
                        // Ponovno dohvaćanje postavki za sigurnost
                        chrome.storage.local.get(['mode', 'blacklist', 'whitelist'], (newSettings) => {
                            const newMode = newSettings.mode || 'blacklist';
                            const newBlacklist = newSettings.blacklist || [];
                            const newWhitelist = newSettings.whitelist || [];
                            
                            const shouldBeEnabled = shouldEnable(newMode, newBlacklist, newWhitelist);
                            
                            if (shouldBeEnabled && !isEnabled) {
                                enable();
                            } else if (!shouldBeEnabled && isEnabled) {
                                disable();
                            }
                        });
                    }
                });
            });
        } else {
            // Fallback za razvojno okruženje bez ekstenzije
            enable();
        }

        // Slušanje poruka iz pozadinske skripte (npr. Context Menu)
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
             chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
                if (request.type === 'OPEN_KPD_MODAL_WITH_TERM') {
                    openModal(null, request.term);
                }
            });
        }
    }

    // Provjera treba li aktivirati ekstenziju na trenutnoj domeni
    function shouldEnable(mode, blacklist, whitelist) {
        const hostname = window.location.hostname;
        if (mode === 'whitelist') {
            return whitelist.includes(hostname);
        } else {
            // Standardni način rada: Blacklist (Blokiraj odabrane)
            return !blacklist.includes(hostname);
        }
    }

    function enable() {
        if (isEnabled) return;
        isEnabled = true;
        createGhostIcon();
        // Dodavanje slušača događaja za interakciju s poljima
        document.addEventListener('focusin', handleFocus, true);
        document.addEventListener('focusout', handleBlur, true);
        window.addEventListener('scroll', updateIconPosition, { capture: true, passive: true });
        window.addEventListener('resize', updateIconPosition, { passive: true });
        
        // Ako je korisnik već u nekom polju, odmah reagiraj
        if (document.activeElement) {
            handleFocus({ target: document.activeElement });
        }
    }

    function disable() {
        if (!isEnabled) return;
        isEnabled = false;
        
        // Uklanjanje slušača i čišćenje UI elemenata
        document.removeEventListener('focusin', handleFocus, true);
        document.removeEventListener('focusout', handleBlur, true);
        window.removeEventListener('scroll', updateIconPosition, { capture: true, passive: true });
        window.removeEventListener('resize', updateIconPosition, { passive: true });

        hideIcon();
        if (ghostIcon) {
            ghostIcon.remove();
            ghostIcon = null;
        }
        activeInput = null;
    }

    // --- KREIRANJE "GHOST ICON" ---
    // Stvara diskretnu ikonu koja lebdi uz aktivno polje
    function createGhostIcon() {
        if (ghostIcon) return; // Spriječi duplikate

        ghostIcon = document.createElement('div');
        ghostIcon.id = 'kpd-ghost-icon';
        ghostIcon.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
        `;
        
        // Stilovi se primjenjuju direktno u JS-u kako bi se izbjegli sukobi s CSS-om stranice
        Object.assign(ghostIcon.style, {
            position: 'absolute',
            display: 'flex', 
            alignItems: 'center',
            justifyContent: 'center',
            width: '28px',
            height: '28px',
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '50%',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
            zIndex: '2147483647', // Maksimalni Z-index da bude iznad svega
            cursor: 'pointer',
            color: '#2563eb', // Aning brand plava
            opacity: '0',
            transform: 'scale(0.8)',
            pointerEvents: 'none', 
            transition: 'opacity 0.2s cubic-bezier(0.2, 0, 0, 1), transform 0.2s cubic-bezier(0.2, 0, 0, 1)'
        });

        // Sprječavanje gubitka fokusa s input polja prilikom klika
        ghostIcon.addEventListener('mousedown', (e) => e.preventDefault());
        ghostIcon.addEventListener('click', (e) => {
            e.stopPropagation();
            if (activeInput) openModal(activeInput);
        });
    }

    // --- LOGIKA DETEKCIJE ---
    
    // Određuje tip polja (KPD Šifra ili Opis) na temelju atributa
    function getInputType(input) {
        const text = [
            input.id, 
            input.name, 
            input.placeholder, 
            input.getAttribute('aria-label') || '',
            findLabelText(input)
        ].join(' ').toLowerCase();

        if (CODE_KEYWORDS.some(kw => text.includes(kw))) return 'CODE';
        if (DESC_KEYWORDS.some(kw => text.includes(kw))) return 'DESC';
        
        return null;
    }

    function isRelevantInput(input) {
        if (!input || input.tagName === 'BODY' || input.tagName === 'HTML') return false;
        
        const tagName = input.tagName.toLowerCase();
        if (tagName !== 'input' && tagName !== 'textarea') return false;
        
        if (tagName === 'input' && EXCLUDED_TYPES.includes(input.type)) return false;
        if (input.readOnly || input.disabled) return false;

        return getInputType(input) !== null;
    }

    function findLabelText(input) {
        let labelText = '';
        if (input.id) {
            const label = document.querySelector(`label[for="${input.id}"]`);
            if (label) labelText += label.textContent;
        }
        const parentLabel = input.closest('label');
        if (parentLabel) labelText += parentLabel.textContent;
        return labelText;
    }

    /**
     * Pronalazi povezana polja (Šifra i Opis) unutar istog logičkog retka.
     * Ovo je ključno za ispravan rad na složenim formama poput računa s više stavki.
     * Koristi indeksno uparivanje unutar zajedničkog roditelja.
     */
    function findRelatedFields(startInput) {
        const startType = getInputType(startInput);
        if (!startType) return { codeField: null, descField: null };

        const row = startInput.closest(ROW_SELECTORS.join(', '));
        const searchScope = row || document.body;

        const allCodeFields = [];
        const allDescFields = [];
        const inputs = searchScope.querySelectorAll('input, textarea');

        for (const input of inputs) {
            if (!isRelevantInput(input)) continue;
            
            const inputType = getInputType(input);
            if (inputType === 'CODE') {
                allCodeFields.push(input);
            } else if (inputType === 'DESC') {
                allDescFields.push(input);
            }
        }

        let codeField = null;
        let descField = null;

        if (startType === 'DESC') {
            descField = startInput;
            const descIndex = allDescFields.indexOf(startInput);
            if (descIndex > -1 && allCodeFields.length > descIndex) {
                codeField = allCodeFields[descIndex];
            }
        } else if (startType === 'CODE') {
            codeField = startInput;
            const codeIndex = allCodeFields.indexOf(startInput);
            if (codeIndex > -1 && allDescFields.length > codeIndex) {
                descField = allDescFields[codeIndex];
            }
        }

        if (!row && allCodeFields.length === 1 && allDescFields.length === 1) {
            return { codeField: allCodeFields[0], descField: allDescFields[0] };
        }

        return { codeField, descField };
    }

    function handleFocus(e) {
        const target = e.target;
        if (isRelevantInput(target)) {
            activeInput = target;
            showIcon();
        } else if (target !== ghostIcon) {
            hideIcon();
        }
    }

    function handleBlur(e) {
        setTimeout(() => {
            if (document.activeElement !== activeInput && document.activeElement !== ghostIcon) {
                 hideIcon();
            }
        }, 200);
    }
    
    function showIcon() {
        if (!activeInput || !ghostIcon) return;
        document.body.appendChild(ghostIcon);
        updateIconPosition();
        ghostIcon.style.opacity = '1';
        ghostIcon.style.transform = 'scale(1)';
        ghostIcon.style.pointerEvents = 'auto';
    }

    function hideIcon() {
        if (ghostIcon) {
            ghostIcon.style.opacity = '0';
            ghostIcon.style.transform = 'scale(0.8)';
            ghostIcon.style.pointerEvents = 'none';
        }
    }

    function updateIconPosition() {
        if (!activeInput || !ghostIcon || ghostIcon.style.opacity === '0') return;
        
        if (updatePositionFrame) cancelAnimationFrame(updatePositionFrame);

        updatePositionFrame = requestAnimationFrame(() => {
            const rect = activeInput.getBoundingClientRect();
            
            // Sakrij ako je polje izvan ekrana
            if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
                hideIcon();
                return;
            }

            const scrollX = window.scrollX;
            const scrollY = window.scrollY;

            // Pozicioniranje desno unutar polja
            const iconLeft = rect.right + scrollX - 28;
            const iconTop = rect.top + scrollY + (rect.height / 2) - 14;

            ghostIcon.style.left = `${iconLeft}px`;
            ghostIcon.style.top = `${iconTop}px`;
        });
    }

    // --- MODALNI PROZOR ---
    // Ubacuje Iframe s popup.html u Shadow DOM stranice kako bi se izbjegli CSS konflikti
    function openModal(targetInput = null, searchTerm = null) {
        const existing = document.getElementById('kpd-modal');
        if (existing) existing.remove();

        // Čitanje osnovnih stilova host stranice za prilagodbu teme
        const hostStyles = window.getComputedStyle(document.body);
        const hostFont = hostStyles.getPropertyValue('font-family') || "'Inter', sans-serif";
        const hostBg = hostStyles.getPropertyValue('background-color') || '#ffffff';
        const hostColor = hostStyles.getPropertyValue('color') || '#0f172a';

        const modal = document.createElement('div');
        modal.id = 'kpd-modal';
        
        Object.assign(modal.style, {
            '--host-font': hostFont,
            '--host-bg': hostBg,
            '--host-text': hostColor,
            position: 'fixed',
            top: '50%',
            left: '50%',
            width: '400px',
            maxWidth: '90vw',
            height: '600px',
            maxHeight: '80vh',
            zIndex: '2147483647',
            border: '1px solid rgba(0, 0, 0, 0.1)',
            background: 'var(--host-bg, #fff)',
            color: 'var(--host-text, #0f172a)',
            fontFamily: 'var(--host-font)',
            borderRadius: '12px',
            boxShadow: '0 10px 40px rgba(0,0,0,0.15), 0 0 0 1px rgba(0,0,0,0.05)',
            overflow: 'hidden',
            transition: 'opacity 0.2s ease-out, transform 0.2s ease-out',
            opacity: '0',
            transform: 'translate(-50%, -45%) scale(0.95)'
        });

        document.body.appendChild(modal);
        
        requestAnimationFrame(() => {
            modal.style.opacity = '1';
            modal.style.transform = 'translate(-50%, -50%) scale(1)';
        });

        const shadow = modal.attachShadow({ mode: 'open' });
        const iframe = document.createElement('iframe');
        
        // --- SIGURNA KONSTRUKCIJA URL-a ---
        const popupUrl = chrome.runtime.getURL('/popup/popup.html');
        const url = new URL(popupUrl);
        
        let query = searchTerm;
        if (!query && targetInput) {
             query = targetInput.value.trim().substring(0, 100);
        }

        if (query) {
            url.searchParams.set('q', query);
        }
        // Parametar 'modal=true' govori popupu da sakrije elemente koji nisu potrebni (npr. postavke)
        url.searchParams.set('modal', 'true');
        
        iframe.src = url.toString();
        // -----------------------------
        
        Object.assign(iframe.style, {
            width: '100%',
            height: '100%',
            border: 'none',
            display: 'block'
        });
        shadow.appendChild(iframe);

        function closeModal() {
            modal.style.opacity = '0';
            modal.style.transform = 'translate(-50%, -45%) scale(0.95)';
            setTimeout(() => {
                modal.remove();
                window.removeEventListener('message', messageListener);
                document.removeEventListener('click', outsideClickListener);
                document.removeEventListener('keydown', escapeListener);
            }, 200);
        }

        const outsideClickListener = (e) => {
            if (!modal.contains(e.target) && e.target !== ghostIcon) closeModal();
        };

        const escapeListener = (e) => {
            if (e.key === 'Escape') closeModal();
        };

        setTimeout(() => {
            document.addEventListener('click', outsideClickListener, { once: true });
            document.addEventListener('keydown', escapeListener, { once: true });
        }, 100);

        // Slušanje poruka iz iframe-a (kada korisnik odabere šifru)
        const messageListener = (event) => {
            if (event.source !== iframe.contentWindow) {
                return;
            }

            if (event.data.type === 'KPD_CODE_SELECTED') {
                const { code, description } = event.data;
                
                if (!activeInput) {
                    copyToClipboard(code);
                    closeModal();
                    return;
                }

                const startType = getInputType(activeInput);
                const { codeField, descField } = findRelatedFields(activeInput);

                // Logika pametnog popunjavanja
                if (startType === 'DESC') {
                    if (descField) {
                        descField.value = description;
                        descField.dispatchEvent(new Event('input', { bubbles: true }));
                        descField.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    
                    if (codeField) {
                        codeField.value = code;
                        codeField.dispatchEvent(new Event('input', { bubbles: true })); 
                        codeField.dispatchEvent(new Event('change', { bubbles: true }));
                        // Vizualna potvrda (zeleni bljesak)
                        codeField.style.transition = 'background-color 0.5s';
                        codeField.style.backgroundColor = '#dcfce7';
                        setTimeout(() => codeField.style.backgroundColor = '', 1500);
                    } else {
                        copyToClipboard(code);
                    }
                } 
                else if (startType === 'CODE') {
                    if (codeField) {
                        codeField.value = code;
                        codeField.dispatchEvent(new Event('input', { bubbles: true })); 
                        codeField.dispatchEvent(new Event('change', { bubbles: true }));
                        codeField.style.transition = 'background-color 0.5s';
                        codeField.style.backgroundColor = '#dcfce7';
                        setTimeout(() => codeField.style.backgroundColor = '', 1500);
                    }

                    // Popuni opis samo ako je prazan, da ne pregazimo postojeći unos
                    if (descField && (descField.value === '' || descField.value === null)) {
                        descField.value = description;
                        descField.dispatchEvent(new Event('input', { bubbles: true }));
                        descField.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                }

                closeModal();
            }
        };
        window.addEventListener('message', messageListener);
    }
    
    const copyToClipboard = async (text) => {
        try {
            await navigator.clipboard.writeText(text);
            showToast(`Šifra ${text} kopirana!`);
        } catch (err) {
            console.warn("Clipboard API failed, fallback...", err);
            try {
                const ta = document.createElement("textarea");
                ta.value = text;
                ta.style.position = "fixed"; ta.style.left = "-9999px";
                document.body.appendChild(ta);
                ta.focus(); ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                showToast(`Šifra ${text} kopirana!`);
            } catch (fallbackErr) {
                console.error("All copy methods failed", fallbackErr);
                showToast("Greška pri kopiranju.");
            }
        }
    };
    
    function showToast(message) {
        const toast = document.createElement('div');
        toast.textContent = message;
        Object.assign(toast.style, {
            position: 'fixed',
            bottom: '20px',
            left: '50%',
            background: '#0f172a',
            color: 'white',
            padding: '12px 24px',
            borderRadius: '8px',
            zIndex: '2147483647',
            fontFamily: "'Inter', sans-serif",
            fontSize: '14px',
            fontWeight: '500',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            opacity: '0',
            transition: 'opacity 0.3s, transform 0.3s',
            transform: 'translate(-50%, 10px)'
        });
        document.body.appendChild(toast);
        
        requestAnimationFrame(() => {
            toast.style.opacity = '1';
            toast.style.transform = 'translateX(-50%)';
        });

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translate(-50%, 10px)';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }