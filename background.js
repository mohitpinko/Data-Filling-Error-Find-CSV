let isRunning = false;
let loopTimer = null;

function broadcastLog(text, cls = '') {
    chrome.runtime.sendMessage({ type: 'log', text, cls }).catch(() => { });
}

function broadcastStats(stats) {
    chrome.runtime.sendMessage({ type: 'stats', stats }).catch(() => { });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function ensureTelegramTab() {
    return new Promise((resolve) => {
        chrome.tabs.query({ url: "*://ads.telegram.org/*" }, async (tabs) => {
            if (tabs.length > 0) {
                const targetTab = tabs[0];
                chrome.tabs.update(targetTab.id, { active: true });
                
                if (!targetTab.url.includes('/account/ad/new')) {
                    broadcastLog("🔄 Redirecting directly to New Ad Form...", "info");
                    chrome.tabs.update(targetTab.id, { url: 'https://ads.telegram.org/account/ad/new' });
                    await sleep(3000); 
                }
                resolve(targetTab);
            } else {
                chrome.tabs.create({ url: 'https://ads.telegram.org/account/ad/new', active: true }, (tab) => resolve(tab));
            }
        });
    });
}

async function processAd(tabId, adData, cfg) {
    await sleep(2000); 
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Filling Timeout - Page Response Slow')), 45000);
        chrome.tabs.sendMessage(tabId, { action: 'createAd', adData, cfg }, response => {
            clearTimeout(timeout);
            if (chrome.runtime.lastError) {
                reject(new Error("Tab injection disconnected. Page refresh karein."));
            } else if (response?.success) {
                resolve(response);
            } else {
                reject(new Error(response?.error || 'Filling layout error'));
            }
        });
    });
}

async function runLoop() {
    if (!isRunning) return;

    chrome.storage.local.get(['teleads_csv_data', 'teleads_config', 'teleads_stats', 'teleads_failed_report'], async d => {
        let adsList = d.teleads_csv_data || [];
        const cfg = d.teleads_config || { delay: 5 };
        let currentStats = d.teleads_stats || { pending: 0, created: 0, failed: 0 };
        let failedReport = d.teleads_failed_report || [];

        if (adsList.length === 0) {
            broadcastLog('✅ All ads processed from CSV list!', 'ok');
            isRunning = false;
            chrome.storage.local.set({ teleads_running: false });
            return;
        }

        let tgTab = await ensureTelegramTab();
        broadcastLog(`🚀 Processing next ad... (${adsList.length} remaining)`, 'info');

        const currentAd = adsList[0];

        try {
            broadcastLog(`⚙️ Filling: ${currentAd.id} - ${currentAd.title}`, 'info');
            await processAd(tgTab.id, currentAd, cfg);
            
            broadcastLog(`✅ Created Successfully: ${currentAd.id}`, 'ok');
            currentStats.created += 1;
        } catch (e) {
            broadcastLog(`❌ Error on ${currentAd.id}: ${e.message}`, 'err');
            currentStats.failed += 1;
            
            // Push item inside failed report stack with exact logs
            failedReport.push({
                adId: currentAd.id,
                title: currentAd.title,
                status: 'Failed',
                reason: e.message,
                timestamp: new Date().toLocaleString()
            });
        }

        adsList.shift();
        currentStats.pending = adsList.length;

        chrome.storage.local.set({ 
            teleads_csv_data: adsList, 
            teleads_stats: currentStats,
            teleads_failed_report: failedReport 
        }, () => {
            broadcastStats(currentStats);
            
            if (isRunning && adsList.length > 0) {
                broadcastLog(`⏳ Waiting for ${cfg.delay}s delay before next ad form...`, 'info');
                loopTimer = setTimeout(runLoop, cfg.delay * 1000);
            } else if (adsList.length === 0) {
                broadcastLog('✅ CSV loop completed fully.', 'ok');
                isRunning = false;
                chrome.storage.local.set({ teleads_running: false });
            }
        });
    });
}

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'start') { 
        isRunning = true; 
        runLoop(); 
    }
    if (msg.action === 'stop') { 
        isRunning = false; 
        if (loopTimer) clearTimeout(loopTimer); 
    }
    return true;
});