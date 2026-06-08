let parsedHeaders = [];
let parsedRows = [];

function log(msg, type = '') {
  const el = document.getElementById('log');
  if (!el) return;
  const p = document.createElement('p');
  p.className = type;
  p.textContent = '[' + new Date().toLocaleTimeString() + '] ' + msg;
  el.prepend(p);
  while (el.children.length > 30) el.removeChild(el.lastChild);
}

function parseCSV(text) {
  let p = '', c = '', r = [];
  let q = false;
  let row = [''];
  for (let i = 0; i < text.length; i++) {
    c = text[i]; p = text[i - 1];
    if (c === '"') { 
      if (q && text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else { q = !q; } 
    }
    else if (c === ',' && !q) { row.push(''); }
    else if ((c === '\r' || c === '\n') && !q) { 
      if (c === '\n' && p === '\r') { } else { r.push(row); row = ['']; } 
    }
    else { row[row.length - 1] += c; }
  }
  if (row.length > 1 || row[0] !== '') r.push(row);
  return r;
}

async function init() {
  chrome.storage.local.get(['teleads_stats', 'teleads_running', 'teleads_config', 'teleads_failed_report'], d => {
    const stats = d.teleads_stats || { pending: 0, created: 0, failed: 0 };
    document.getElementById('pending-count').textContent = stats.pending || 0;
    document.getElementById('created-count').textContent = stats.created || 0;
    document.getElementById('failed-count').textContent = stats.failed || 0;
    
    if (d.teleads_config && d.teleads_config.delay) {
      document.getElementById('delay').value = d.teleads_config.delay;
      document.getElementById('delay-show').textContent = d.teleads_config.delay + 's';
    }
    
    // Toggle Report Button based on failure status
    toggleReportButton(stats.failed || 0);
    setRunningUI(!!d.teleads_running);
  });

  chrome.tabs.query({}, tabs => {
    const found = tabs.some(t => t.url && t.url.includes('ads.telegram.org'));
    const tel = document.getElementById('tg-status');
    if (tel) {
      tel.textContent = found ? '✅ Tab Open' : '⚠️ Open ads.telegram.org';
      tel.className = 'badge ' + (found ? 'green' : 'yellow');
    }
  });
}

function setRunningUI(running) {
  document.getElementById('start-btn').style.display = running ? 'none' : 'block';
  document.getElementById('stop-btn').style.display = running ? 'block' : 'none';
  
  const ind = document.getElementById('running-indicator');
  const bst = document.getElementById('bot-status');
  if (running) { 
    if (ind) ind.className = ''; 
    if (bst) { bst.textContent = 'Running'; bst.className = 'badge green'; }
  } else { 
    if (ind) ind.className = 'stopped'; 
    if (bst) { bst.textContent = 'Stopped'; bst.className = 'badge red'; }
  }
}

function toggleReportButton(failedCount) {
  const reportBtn = document.getElementById('download-report-btn');
  if (failedCount > 0) {
    reportBtn.style.display = 'flex';
  } else {
    reportBtn.style.display = 'none';
  }
}

document.getElementById('csv-dropzone').addEventListener('click', () => {
  document.getElementById('csv-file').click();
});

document.getElementById('delay').addEventListener('input', (e) => {
  const val = e.target.value || 5;
  document.getElementById('delay-show').textContent = val + 's';
});

document.getElementById('csv-file').addEventListener('change', function (e) {
  const file = e.target.files[0];
  if (!file) return;
  document.getElementById('csv-file-name').textContent = file.name;

  const reader = new FileReader();
  reader.onload = function (evt) {
    const lines = parseCSV(evt.target.result);
    if (lines.length < 2) {
      log('❌ CSV file empty hai ya readable nahi hai.', 'err');
      return;
    }
    parsedHeaders = lines[0].map(h => h.trim());
    parsedRows = lines.slice(1).filter(r => r.length === lines[0].length || r.some(x => x));

    const mappingKeywords = {
      'map-title': ['title', 'ad title', 'heading'],
      'map-text': ['text', 'ad text', 'desc', 'description'],
      'map-url': ['url', 'link', 'promote'],
      'map-channels': ['channel', 'target', 'channels', 'specific channels'],
      'map-cpm': ['cpm', 'crm', 'cpm in ton'],
      'map-budget': ['budget', 'initial', 'initial budget']
    };

    const selectors = ['map-title', 'map-text', 'map-url', 'map-channels', 'map-cpm', 'map-budget'];
    selectors.forEach(id => {
      const select = document.getElementById(id);
      if (!select) return;
      select.innerHTML = '';
      
      parsedHeaders.forEach((h, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = h;
        select.appendChild(opt);
      });

      let matchedIdx = 0;
      const keywords = mappingKeywords[id];
      
      parsedHeaders.forEach((h, idx) => {
        const hLower = h.toLowerCase();
        if (keywords.some(kw => hLower.includes(kw))) { matchedIdx = idx; }
      });
      select.value = matchedIdx;
    });

    document.getElementById('mapping-panel').classList.add('show');
    document.getElementById('csv-status').textContent = '✅ CSV Parsed Successfully';
    document.getElementById('pending-count').textContent = parsedRows.length;
    log(`📂 Loaded ${parsedRows.length} rows from CSV. Map columns and click Start.`, 'info');
  };
  reader.readAsText(file);
});

document.getElementById('start-btn').addEventListener('click', () => {
  if (parsedRows.length === 0) {
    log('❌ Pehle koi CSV file select karke load karein!', 'err');
    return;
  }

  const mapping = {
    titleIdx: parseInt(document.getElementById('map-title').value),
    textIdx: parseInt(document.getElementById('map-text').value),
    urlIdx: parseInt(document.getElementById('map-url').value),
    channelsIdx: parseInt(document.getElementById('map-channels').value),
    cpmIdx: parseInt(document.getElementById('map-cpm').value),
    budgetIdx: parseInt(document.getElementById('map-budget').value),
    delay: parseInt(document.getElementById('delay').value) || 5
  };

  const finalAdsList = parsedRows.map((row, idx) => ({
    id: `Row-${idx + 2}`,
    title: row[mapping.titleIdx] || '',
    text: row[mapping.textIdx] || '',
    url: row[mapping.urlIdx] || '',
    channels: row[mapping.channelsIdx] || '',
    cpm: row[mapping.cpmIdx] || '5.0',
    budget: row[mapping.budgetIdx] || '0.10'
  }));

  // Fresh execution se pehle puraani failure logs clean kar dein
  chrome.storage.local.set({
    teleads_csv_data: finalAdsList,
    teleads_config: { delay: mapping.delay },
    teleads_stats: { pending: finalAdsList.length, created: 0, failed: 0 },
    teleads_failed_report: [], 
    teleads_running: true
  }, () => {
    chrome.runtime.sendMessage({ action: 'start' });
    setRunningUI(true);
    toggleReportButton(0);
    log('Bot started with CSV data ▶️', 'ok');
  });
});

document.getElementById('stop-btn').addEventListener('click', () => {
  chrome.storage.local.set({ teleads_running: false }, () => {
    chrome.runtime.sendMessage({ action: 'stop' });
    setRunningUI(false);
    log('Bot stopped ⏹', 'err');
  });
});

// --- Download Report Logic ---
document.getElementById('download-report-btn').addEventListener('click', () => {
  chrome.storage.local.get(['teleads_failed_report'], d => {
    const list = d.teleads_failed_report || [];
    if (list.length === 0) {
      log('Sab clear hai! Koi failed ad record nahi mila.', 'ok');
      return;
    }

    // Creating Standard CSV format strings securely
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Ad Name / ID,Ad Title,Status,Exact Error Reason,Time\n";

    list.forEach(item => {
      // String parsing safety escape commas/quotes rules applying
      let cleanTitle = item.title.replace(/"/g, '""');
      let cleanReason = item.reason.replace(/"/g, '""');
      csvContent += `"${item.adId}","${cleanTitle}","${item.status}","${cleanReason}","${item.timestamp}"\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Failed_Ads_Report_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    log('📥 Failed Ads Report safely triggered to download folder.', 'ok');
  });
});

chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === 'log') log(msg.text, msg.cls || '');
  if (msg.type === 'stats') {
    document.getElementById('pending-count').textContent = msg.stats.pending || 0;
    document.getElementById('created-count').textContent = msg.stats.created || 0;
    document.getElementById('failed-count').textContent = msg.stats.failed || 0;
    toggleReportButton(msg.stats.failed || 0);
  }
});

document.addEventListener('DOMContentLoaded', init);