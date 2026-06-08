(function () {
  'use strict';

  function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

  function setReactValue(el, value) {
    if (!el) return false;
    const proto = el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value');
    if (setter) setter.set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }

  function simulateEnter(el) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
  }

  async function fillAdForm(adData) {
    await wait(2000); 

    const allInputs = Array.from(document.querySelectorAll('input:not([type="radio"]):not([type="checkbox"])'));
    const textarea = document.querySelector('textarea');

    if (allInputs.length === 0 && !textarea) {
      throw new Error("Form fields properly render nahi hue. Page reload karein.");
    }

    // --- Strict Data Validation Checks ---
    if (!adData.title) throw new Error("Required field missing: Ad Title text missing inside CSV");
    if (!adData.text) throw new Error("Required field missing: Ad Text body description missing inside CSV");
    if (adData.text.length > 160) throw new Error(`Word limit exceeded: Text length is ${adData.text.length} (Max 160 characters allowed)`);

    // 1. Fill Fields
    if (allInputs[0]) setReactValue(allInputs[0], adData.title);
    if (textarea) setReactValue(textarea, adData.text);
    
    let urlInput = allInputs.find(e => (e.placeholder || '').toLowerCase().includes('t.me')) || allInputs[1];
    if (!adData.url || !adData.url.includes('t.me')) throw new Error("Invalid format: Promote URL missing or not a valid t.me link");
    if (urlInput) setReactValue(urlInput, adData.url);

    const zeroInputs = allInputs.filter(e => e.placeholder === '0.00');
    if (adData.cpm && zeroInputs[0]) setReactValue(zeroInputs[0], adData.cpm);
    if (adData.budget && zeroInputs[1]) setReactValue(zeroInputs[1], adData.budget);

    await wait(800);

    // 2. Target Channels Input logic
    if (adData.channels) {
      const channelList = String(adData.channels).split(/[\s,]+/).filter(Boolean);
      const input = document.querySelector('.selected-items [contenteditable="true"]');
      if (!input && channelList.length > 0) throw new Error("Target Channels input box element not found on Telegram Page");
      
      if (input) {
        for (const ch of channelList) {
          input.focus();
          document.execCommand('selectAll', false, null);
          document.execCommand('insertText', false, ch);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await wait(600);
          simulateEnter(input);
          await wait(1200);
        }
      }
    } else {
        throw new Error("Required field missing: Target Channels empty");
    }

    await wait(1000); 

    // 3. Agree Checkbox Verification
    const allCheckboxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    const agreeCheckbox = allCheckboxes.find(el => {
      const parent = el.closest('label, div, span');
      return parent && parent.textContent.toLowerCase().includes('agree');
    });

    if (agreeCheckbox && !agreeCheckbox.checked) {
      agreeCheckbox.click();
      await wait(1000);
    } else {
        const labels = Array.from(document.querySelectorAll('label'));
        const agreeLabel = labels.find(l => l.textContent.toLowerCase().includes('agree'));
        if (agreeLabel) { agreeLabel.click(); await wait(1000); }
    }

    // --- Check if platform triggers any instant field errors before submitting ---
    const activeErrors = Array.from(document.querySelectorAll('.error-text, .has-error, .form-error'));
    if (activeErrors.length > 0) {
       throw new Error(`Invalid format / API issue: ${activeErrors[0].textContent.trim() || "Field criteria mismatch"}`);
    }

    await wait(500);

    // 4. Create Ad Execution
    const allBtns = Array.from(document.querySelectorAll('button'));
    const createBtn = allBtns.find(b => b.textContent.trim().toLowerCase().includes('create ad'));

    if (createBtn && !createBtn.disabled) {
      createBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await wait(500);
      
      ['mousedown', 'mouseup', 'click'].forEach(type => {
        createBtn.dispatchEvent(new MouseEvent(type, { view: window, bubbles: true, cancelable: true, buttons: 1 }));
      });

      await wait(4000); 
      
      // Submit karne ke baad check karein ki page par error popup to nahi aaya
      const postSubmitError = document.querySelector('.popup-error, .error-message, .tgme_error');
      if (postSubmitError) {
         throw new Error(`Telegram Rejection: ${postSubmitError.textContent.trim()}`);
      }

      return true;
    }
    
    throw new Error("Create Ad button disabled or missing from the view layout");
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'createAd') {
      fillAdForm(msg.adData)
        .then((res) => sendResponse({ success: res }))
        .catch(err => sendResponse({ success: false, error: err.message }));
      return true; 
    }
  });

})();